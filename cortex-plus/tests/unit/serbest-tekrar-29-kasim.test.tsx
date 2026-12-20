// @vitest-environment jsdom
/**
 * 29 Kasım 2026 canlı denetim, serbest tekrar (incele=1) ve profil paneli:
 * 1. Cevaplanıp "Kontrol et"e basılan soruda F5'ten sonra ekran "Kontrol ediliyor…" ile "Devam et" arasında kalıyordu:
 *    tarayıcı taslağı kilidi getiriyor, sunucuda kilit yok, sunucu yalnız kendi kilitlediği sorunun anahtarını veriyordu.
 * 2. Serbest tekrarın yanlış cevabı konu hâkimiyetini ve adımın puanını düşürüyordu; sonuç kartı ise "Bu oturum skoru
 *    tamamlamadan ve hazırlık tahmininden ayrıdır" diyordu (doğru değildi).
 * 3. Profil panelinde "MEVCUT SERİ: —" ve "YILDIZLAR: —": tek deneme düşünce sayılar hiç gelmiyordu; seri de üst
 *    çubuktan ayrı (dondurmasız) hesaplanıyordu.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { ExamNodeSession } from "@/components/parity/exam-node-session";
import { publicNodePayload } from "@/lib/learning/node/payload";
import { stripAnswerKeyForActiveExam } from "@/lib/learning/active-exam-seal";
import { studentSafePayload } from "@/lib/learning/student-safe-text";
import { answerFeedback } from "@/lib/learning/node/actions/answer-check";
import { bestAttemptPct } from "@/lib/learning/best-attempt";
import { RESTUDY_RESULT_NOTE } from "@/lib/learning/free-restudy";
import { recordLearningTrackingAfterComplete } from "@/lib/learning/learning-tracking-persist";
import { ProfileSidePanel, PROFILE_PANEL_RETRY_MS } from "@/components/parity/profile-identity";
import type { SupabaseClient } from "@supabase/supabase-js";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), refresh: nav.refresh }),
  usePathname: () => "/ogretmen",
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/student/student-shell-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/student/student-shell-context")>()),
  useIsFounder: () => false,
}));

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const RIGHT = "Sürtünme katsayısı yüzeylerin cinsine bağlıdır";
const stored = {
  type: "quiz",
  questions: [
    {
      text: "Sürtünme kuvveti hangisine bağlıdır?",
      options: ["Cismin hızına", RIGHT, "Temas alanının büyüklüğüne", "Cismin rengine", "Ortamın ışığına"],
      correct: [RIGHT],
      multi: false,
    },
    { text: "İkinci soru?", options: ["y1", "y2", "y3", "y4", "y5"], correct: ["y1"], multi: false },
  ],
};

beforeEach(() => {
  try {
    window.sessionStorage.clear();
    window.localStorage.clear();
  } catch {
    // jsdom
  }
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function openAfterReload(lockOk: boolean) {
  const calls: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      calls.push(body);
      if (body.action === "answer-check" && Array.isArray(body.revealIndexes)) {
        // Sunucuda kilit yok: anahtar verilmez (kontrol isteği F5'ten önce sunucuya ulaşmamıştı).
        return new Response(JSON.stringify({ ok: true, revealed: {} }));
      }
      if (body.action === "answer-check" && typeof body.questionIndex === "number") {
        if (!lockOk) return new Response(JSON.stringify({ ok: false, error: "attempt_not_active" }), { status: 409 });
        const feedback = answerFeedback(stored, body.questionIndex);
        return new Response(
          JSON.stringify({ ok: true, index: body.questionIndex, answer: body.answer, question: feedback?.kind === "quiz" ? feedback.question : {} }),
        );
      }
      return new Response(JSON.stringify({ ok: true, contentVersion: 2, generationId: "g1" }));
    }),
  );
  const sealed = studentSafePayload(stripAnswerKeyForActiveExam(publicNodePayload(stored, [], "quiz")));
  render(
    <ExamNodeSession
      prepId="p"
      nodeId="n"
      kind="quiz"
      prepTitle="Fizik"
      topicLabel="Kuvvet"
      todayMood={null}
      initialFamiliarity="basics"
      resumeEnabled
      initialResume={{
        ok: true,
        resumed: true,
        attemptId: "a1",
        generationId: "g1",
        contentVersion: 1,
        payload: sealed,
        // Taslaktan gelen kilit: sunucunun haberi yok.
        answers: { "0": RIGHT, __locked: ["0"] },
        cursorIndex: 0,
      }}
    />,
  );
  return calls;
}

async function settle() {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}

describe("F5 sonrası kilitli soru takılmaz", () => {
  it("taslakta kilitli cevap sunucuda aynı cevapla kilitlenir; anahtar gelir, 'Kontrol ediliyor…' kalmaz", async () => {
    const calls = openAfterReload(true);
    await screen.findByText(/Sürtünme kuvveti/);
    await settle();
    expect(calls.some((call) => call.questionIndex === 0 && call.answer === RIGHT)).toBe(true);
    expect(screen.queryByText("Kontrol ediliyor…")).toBeNull();
    const states = [...document.querySelectorAll("[data-cx-option]")].map((button) => button.getAttribute("data-cx-option"));
    expect(states[1]).toBe("right");
  });

  it("sunucu kilitleyemezse cevap korunur ve kontrol yeniden denenebilir", async () => {
    openAfterReload(false);
    await screen.findByText(/Sürtünme kuvveti/);
    await settle();
    expect(screen.queryByText("Kontrol ediliyor…")).toBeNull();
    const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-cx-option]")];
    expect(buttons.every((button) => button.disabled)).toBe(true);
    expect(screen.getByRole("button", { name: "Kontrolü yeniden dene" })).toBeTruthy();
  });
});

/** Her sorguyu kabul eden, yazımları kaydeden sahte veritabanı. */
function fakeService() {
  const inserts: { table: string; rows: unknown }[] = [];
  const chain = (table: string): Record<string, unknown> => {
    const result = { data: table === "exam_prep_topics" ? [{ id: "t1", label: "Kuvvet" }] : [], error: null, count: 0 };
    const node: Record<string, unknown> = {};
    for (const method of ["select", "eq", "neq", "in", "is", "gte", "lte", "order", "limit", "update", "upsert", "delete"]) {
      node[method] = () => node;
    }
    node.insert = (rows: unknown) => {
      inserts.push({ table, rows });
      return node;
    };
    node.maybeSingle = async () => ({ data: null, error: null });
    node.single = async () => ({ data: null, error: null });
    node.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return node;
  };
  const service = { from: (table: string) => chain(table), rpc: async () => ({ data: null, error: null }) } as unknown as SupabaseClient;
  return { service, inserts };
}

describe("serbest tekrar başarıyı yalnız yükseltir", () => {
  const payload = { type: "quiz", questions: stored.questions.map((q) => ({ ...q, topic: "Kuvvet" })) };
  const answers = { "0": RIGHT, "1": "y3" }; // biri doğru, biri yanlış

  async function evidenceRows(restudy: boolean) {
    const { service, inserts } = fakeService();
    await recordLearningTrackingAfterComplete(service, {
      userId: "u",
      prepId: "p",
      nodeId: "n",
      attemptId: "a2",
      kind: "quiz",
      payload,
      answers,
      topicLabel: "Kuvvet",
      sessionObjective: null,
      targetScore: 75,
      restudy,
    }).catch(() => undefined);
    const rows = inserts.find((row) => row.table === "exam_prep_answer_evidence")?.rows as { correct: boolean }[] | undefined;
    return rows ?? [];
  }

  it("normal bitişte doğru ve yanlış kanıt olur; serbest tekrarda yalnız doğru", async () => {
    const normal = await evidenceRows(false);
    expect(normal.map((row) => row.correct).sort()).toEqual([false, true]);
    const restudy = await evidenceRows(true);
    expect(restudy.length).toBeGreaterThan(0);
    expect(restudy.every((row) => row.correct)).toBe(true);
  });

  it("adımın ve denemenin puanı en yüksek bitişten okunur", () => {
    expect(bestAttemptPct([{ score: 3, total: 10 }, { score: 9, total: 10 }])).toBe(90);
    expect(bestAttemptPct([{ score: 1, total: 1 }], 2)).toBeNull();
    expect(bestAttemptPct([])).toBeNull();
  });

  it("bitirme: tekrarda yol değişmez, yanılgı açılmaz, kazanım kanıtına yalnız doğrular", () => {
    const complete = read("src/lib/learning/node/complete.ts");
    expect(complete).toMatch(/const restudy = \(attempt\.payload as \{ reviewed\?: unknown \} \| null\)\?\.reviewed === true;/);
    expect(complete).toMatch(/!spansTopics && !restudy/);
    expect(complete).toMatch(/drafts\.length && !restudy/);
    expect(complete).toMatch(/restudy \? \[\] : await unseenLessonReviews/);
    expect(complete.match(/\.filter\(\(answer\) => !restudy \|\| answer\.correct\)/g)?.length).toBe(2);
    expect(read("src/app/deneme-sinavlari/[prepId]/page.tsx")).toMatch(/bestAttemptPct\(rows, 2\)/);
  });

  it("sonuç kartının notu yalnız tekrarda ve doğru olanı söyler", () => {
    const result = read("src/components/parity/exam-node/result.tsx");
    expect(result).not.toContain("tamamlamadan ve hazırlık tahmininden ayrıdır");
    expect(result).toMatch(/reviewed !== true \? null/);
    expect(RESTUDY_RESULT_NOTE).toMatch(/yalnız yükseltebilir/);
  });
});

describe("profil paneli seri ve yıldızı gösterir", () => {
  const identity = { kind: "free", look: "free", label: "Ücretsiz" } as never;

  it("ilk istek düşse de yeniden dener; seri üst çubuktaki sayıdır", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) return new Response("{}", { status: 503 });
        return new Response(
          JSON.stringify({ dashboard: { fullName: "Deniz Yılmaz", schoolName: null, gradeLevel: null, currentStreak: 0, longestStreak: 6, week: [], upcomingEvents: 0, avatarEmoji: null }, stars: 12547 }),
        );
      }),
    );
    render(<ProfileSidePanel open onClose={() => undefined} name="Deniz" initial="D" identity={identity} streak={3} />);
    // Veri gelmeden de seri görünür (üst çubuğun sayısı).
    expect(screen.getAllByText("3").length).toBeGreaterThan(0);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, PROFILE_PANEL_RETRY_MS[0] + 60));
    });
    expect(calls).toBe(2);
    expect(screen.getByText("12547")).toBeTruthy();
    expect(screen.getByText("En uzun 6")).toBeTruthy();
    // Panelin kendi (dondurmasız) sayısı üst çubuktakini ezmez.
    expect(screen.queryByText("0")).toBeNull();
  });

  it("uç, profil okuması düşse de yıldızları döndürür; kabuk seriyi panele verir", () => {
    expect(read("src/app/api/student/profile-panel/route.ts")).toMatch(/loadProfileDashboard\(supabase, userId\)\.catch/);
    expect(read("src/components/parity/sor-shell.tsx")).toMatch(/streak=\{streakCount\}/);
    expect(read("src/app/profil/page.tsx")).toMatch(/streak=\{shell\.streak \?\? null\}/);
  });
});
