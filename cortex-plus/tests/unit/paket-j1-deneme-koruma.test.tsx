// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/*
  Paket J1 (31 Ekim 2026, ürün sahibinin kararı) — deneme ve konu testinde geri tuşu / yenileme koruması,
  telefonda klavye ve uygulamanın tarayıcısı şeridi.

  A) Yazılı deneme cevapları yalnız sunucuya 800 ms bekleyip gidiyordu; kaldığı soru hiç yazılmıyordu
     (`cursorIndex` gönderiliyor, saklanmıyordu), yenilenen deneme 1. sorudan açılıyordu. Artık her
     düzenleme tarayıcı taslağına hemen, sunucuya kısa beklemeyle; açılışta hangisi yeniyse o. Süre sunucunun
     bitiş anından. Sınav sürerken sayfadan çıkış sorulur, bitince sorulmaz. Konu testinde de aynı.
  B) Sohbet, sözlü ve deneme ekranları 100dvh (vh önce, eski tarayıcı için).
  C) Instagram / Facebook / TikTok / WhatsApp tarayıcısında "Tarayıcıda aç" şeridi.

  Örnekler farklı derslerden: Fizik (akım), Kimya (mol), Tarih (Cumhuriyet).
*/

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  guard: vi.fn(),
  grade: vi.fn(),
}));

vi.mock("@/lib/upload/compress-image", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/upload/compress-image")>(),
  localImageCanvas: async () => ({}), jpegPayload: () => "QQ==",
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), refresh: mocks.refresh }),
}));
vi.mock("@/lib/learning/mock-exam/grade-exam", () => ({ gradeMockExam: mocks.grade }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/student/student-shell-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/student/student-shell-context")>()),
  useIsFounder: () => false,
}));
vi.mock("@/lib/api/guards", () => ({
  withUser: mocks.guard,
  errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));

import { ParityExamRunner, type RunnerQuestion } from "@/components/parity/exam-runner";
import { ExamNodeSession } from "@/components/parity/exam-node-session";
import { InAppBrowserBanner, IN_APP_BANNER_DISMISS_KEY } from "@/components/layout/in-app-browser-banner";
import { googleBlockedWebViewApp, inAppBrowserApp } from "@/lib/auth/in-app-browser";
import { attemptDraftKey, readAttemptDraft } from "@/lib/learning/attempt-draft";
import {
  examDraftKey,
  pickNewerExamDraft,
  readExamDraft,
  resolveExamResume,
  splitExamDraftMeta,
  withExamDraftMeta,
  type ExamDraft,
} from "@/lib/learning/mock-exam/exam-draft";
import { POST as sessionPOST } from "@/app/api/learning/exam/session/route";
import { POST as gradePOST } from "@/app/api/learning/exam/grade/route";
import { toast } from "sonner";

type Body = Record<string, unknown>;

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

/** Uygulamanın tarayıcısında çıkış uyarısı: dinleyici `preventDefault` çağırdı mı. */
function leaveWarned(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

async function tick(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function useFakeClock() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(new Date("2026-10-31T09:00:00.000Z"));
}

/** `fetch` yerine: adrese ve gövdeye bakıp yanıt verir; gövdeler sırayla kayıtlı. */
function fakeFetch(route: (url: string, body: Body) => { status?: number; data?: Body }) {
  const calls: { url: string; body: Body }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? "{}")) as Body;
    calls.push({ url, body });
    const reply = route(url, body);
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => reply.data ?? {},
    } as unknown as Response;
  });
  vi.stubGlobal("fetch", fn);
  return {
    calls,
    saves: () => calls.filter((call) => call.url.includes("action=save")).map((call) => call.body),
    grades: () => calls.filter((call) => call.url.includes("/exam/grade")).map((call) => call.body),
  };
}

beforeEach(() => {
  mocks.push.mockClear();
  mocks.refresh.mockClear();
  try {
    window.localStorage.clear();
    window.sessionStorage.clear();
  } catch {
    // jsdom deposu her zaman var.
  }
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/* ───────────── A · Yazılı deneme: taslak ───────────── */

const EXAM = "8b0e1c52-6f43-4b8a-9a55-1f0c2a7d3e01";
const Q = [
  "1f2e3d4c-0000-4000-8000-000000000001",
  "1f2e3d4c-0000-4000-8000-000000000002",
  "1f2e3d4c-0000-4000-8000-000000000003",
  "1f2e3d4c-0000-4000-8000-000000000004",
];

const PHYSICS: RunnerQuestion[] = [
  { id: Q[0], text: "Basıncın SI birimi hangisidir?", options: ["Pascal", "Newton", "Joule", "Watt"], question_type: "mcq", points: 5 },
  { id: Q[1], text: "Sıvı basıncı nelere bağlıdır? (birden çok)", options: ["Derinlik", "Yoğunluk", "Kabın şekli"], question_type: "multi_mcq", points: 5 },
  { id: Q[2], text: "Sürtünme kuvvetini açıkla.", options: [], question_type: "open", points: 10 },
  { id: Q[3], text: "Atmosfer basıncı yükseldikçe azalır.", options: [], question_type: "true_false", points: 5 },
];

function localDraft(input: Partial<ExamDraft>): ExamDraft {
  return {
    v: 1,
    answers: {},
    flaggedIds: [],
    cursor: 0,
    deadlineAt: null,
    updatedAt: Date.now(),
    savedAt: null,
    ...input,
  };
}

describe("exam-draft: hangisi yeniyse o", () => {
  it("kaydedilmemiş yerel düzenleme sunucudan yeniyse yerel; değilse sunucu (başka cihaz)", () => {
    const at = Date.parse("2026-10-31T09:00:00Z");
    const local = localDraft({ answers: { a: "Pascal" }, updatedAt: at, savedAt: at - 60_000 });
    expect(pickNewerExamDraft(local, { answers: {}, flaggedIds: [], cursor: 0, updatedAt: "2026-10-31T08:58:00Z" })).toBe("local");
    expect(pickNewerExamDraft(local, { answers: {}, flaggedIds: [], cursor: 0, updatedAt: "2026-10-31T09:10:00Z" })).toBe("server");
    // Eski kayıt (saat yok): kaydedilmemiş yerel düzenleme üstün.
    expect(pickNewerExamDraft(local, { answers: {}, flaggedIds: [], cursor: null, updatedAt: null })).toBe("local");
    // Yerelde kaydedilmemiş bir şey yok: sunucu bildiğimiz her şeyi aldı, üstüne başka cihaz yazmış olabilir.
    const clean = localDraft({ answers: { a: "Pascal" }, updatedAt: at, savedAt: at });
    expect(pickNewerExamDraft(clean, { answers: { a: "Newton" }, flaggedIds: [], cursor: 2, updatedAt: null })).toBe("server");
    expect(pickNewerExamDraft(null, null)).toBeNull();
  });

  it("kazananın açıkça sildiği yanıt geri gelmez, hiç olmayan anahtarlar korunur", () => {
    const at = Date.parse("2026-10-31T09:00:00Z");
    const local = localDraft({
      answers: { a: "0,5 mol", b: "" },
      cursor: 3,
      updatedAt: at,
      savedAt: null,
    });
    const resume = resolveExamResume(local, {
      answers: { a: "2 mol", b: "Avogadro sayısı", c: ["H2O"] },
      flaggedIds: ["c"],
      cursor: 1,
      updatedAt: "2026-10-31T08:50:00Z",
    });
    expect(resume.from).toBe("local");
    expect(resume.answers).toEqual({ a: "0,5 mol", b: "", c: ["H2O"] });
    expect(resume.cursor).toBe(3);
    expect(resume.push).toBe(true);
  });

  it("sunucudaki açık silme eski tarayıcı yanıtıyla dolmaz ve yeniden kaydedilmez", () => {
    const at = Date.parse("2026-10-31T09:00:00Z");
    const local = localDraft({ answers: { a: "42", b: ["B"] }, updatedAt: at, savedAt: at });
    const resume = resolveExamResume(local, {
      answers: { a: "", b: [] }, flaggedIds: [], cursor: 1, updatedAt: "2026-10-31T09:01:00Z",
    });
    expect(resume).toMatchObject({ from: "server", answers: { a: "", b: [] }, push: false });
  });

  it("sunucu taslağı göçsüz: soru ve kayıt anı `__meta`'da; okurken cevaplardan ayrılır", () => {
    const stored = withExamDraftMeta({ [Q[0]]: "Pascal" }, { cursor: 2, savedAt: "2026-10-31T09:00:00.000Z" });
    expect(stored).toEqual({ [Q[0]]: "Pascal", __meta: { cursor: 2, savedAt: "2026-10-31T09:00:00.000Z" } });
    expect(splitExamDraftMeta(stored)).toEqual({
      answers: { [Q[0]]: "Pascal" },
      cursor: 2,
      updatedAt: "2026-10-31T09:00:00.000Z",
    });
    // Eski kayıt: meta yok.
    expect(splitExamDraftMeta({ [Q[0]]: "Pascal" })).toEqual({ answers: { [Q[0]]: "Pascal" }, cursor: null, updatedAt: null });
    expect(splitExamDraftMeta(null)).toEqual({ answers: {}, cursor: null, updatedAt: null });
  });
});

/* Oturum rotası: kayıt `__meta` yazar, açılış soruyu ve kayıt anını döndürür. */
function sessionPlan(exam: Body) {
  return (table: string) => {
    expect(table).toBe("practice_exams");
    const query = { select: () => query, eq: () => query, maybeSingle: () => ({ data: exam }) };
    return query;
  };
}

function fakeService(state: { exam: Body; draft: Body | null; updates: Body[]; inserts: Body[] }) {
  return {
    from: sessionPlan(state.exam),
    async rpc(name: string, input: { p_action: string; p_data: Body }) {
      expect(name).toBe("exam_session_transition");
      if (input.p_action === "save") state.updates.push(input.p_data);
      return { error: null, data: {
        code: "ok", lease: Q[3], startedAt: state.exam.started_at, deadlineAt: state.exam.deadline_at,
        duration_minutes: state.exam.duration_minutes, answers: state.draft?.answers,
        flaggedIds: state.draft?.flagged_ids,
      } };
    },
  };
}

describe("oturum rotası: kaldığı soru sunucuda", () => {
  it("kayıt cevapları, soruyu ve kayıt anını yazar; açılış ikisini cevaplardan ayırıp döndürür", async () => {
    const deadline = new Date(Date.now() + 754_000).toISOString();
    const state = {
      exam: { id: EXAM, user_id: "u1", deadline_at: deadline, duration_minutes: 40, started_at: new Date().toISOString() },
      draft: { id: "draft-1" } as Body | null,
      updates: [] as Body[],
      inserts: [] as Body[],
    };
    mocks.guard.mockResolvedValue({ ok: true, ctx: { userId: "u1", service: fakeService(state) } });

    const save = await sessionPOST(
      new Request("http://localhost/api/learning/exam/session?action=save", {
        method: "POST",
        body: JSON.stringify({ examId: EXAM, runnerId: Q[2], lease: Q[3], sequence: 1, answers: { [Q[0]]: "Pascal" }, choiceHistory: { [Q[0]]: [1, 0] }, flaggedIds: [Q[1]], cursorIndex: 2 }),
      }),
    );
    const saved = (await save.json()) as Body;
    expect(save.status).toBe(200);
    expect(typeof saved.savedAt).toBe("string");
    const written = state.updates[0]!.answers as Record<string, unknown>;
    expect(written[Q[0]]).toBe("Pascal");
    expect(written.__meta).toEqual({ cursor: 2, savedAt: saved.savedAt, choiceHistory: { [Q[0]]: [1, 0] } });

    state.draft = { id: "draft-1", answers: written, flagged_ids: [Q[1]] };
    const start = await sessionPOST(
      new Request("http://localhost/api/learning/exam/session?action=start", {
        method: "POST",
        body: JSON.stringify({ examId: EXAM, runnerId: Q[2] }),
      }),
    );
    const opened = (await start.json()) as Body;
    expect(opened.answers).toEqual({ [Q[0]]: "Pascal" });
    expect(opened.choiceHistory).toEqual({ [Q[0]]: [1, 0] });
    expect(opened.cursorIndex).toBe(2);
    expect(opened.updatedAt).toBe(saved.savedAt);
    expect(opened.flaggedIds).toEqual([Q[1]]);
    expect(opened.timeLeftSec).toBeGreaterThan(740);
  });
});

function startReply(extra: Body = {}) {
  return {
    data: {
      ok: true,
      startedAt: new Date(Date.now() - 600_000).toISOString(),
      deadlineAt: new Date(Date.now() + 754_000).toISOString(),
      untimed: false,
      timeLeftSec: 754,
      answers: {},
      flaggedIds: [],
      cursorIndex: null,
      updatedAt: null,
      ...extra,
    },
  };
}

describe("yazılı deneme · Fizik: yenilenince aynı soru, aynı cevaplar, aynı süre", () => {
  it("devralmadan yazmaz, devraldığında eski cihazın taslağını tekrar göndermez", async () => {
    useFakeClock();
    window.localStorage.setItem(examDraftKey(EXAM), JSON.stringify(localDraft({
      answers: { [Q[0]]: "Newton", [Q[2]]: "Eski" }, updatedAt: Date.now(),
    })));
    const net = fakeFetch((url, body) => {
      if (!url.includes("action=start")) return { data: { ok: true } };
      if (!body.challenge) return { status: 409, data: { code: "conflict", challenge: Q[1] } };
      return startReply({ answers: { [Q[0]]: "Pascal" }, cursorIndex: 2, lease: Q[3], adoptServer: true });
    });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    expect(screen.getByRole("button", { name: "Diğer cihazda kal" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "a" });
    await tick(1500);
    expect(net.saves()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Bu cihazda devam et" }));
    await tick();
    expect((screen.getByPlaceholderText("Cevabını yaz") as HTMLTextAreaElement).value).toBe("");
    expect(net.saves()).toHaveLength(0);
    fireEvent.change(screen.getByPlaceholderText("Cevabını yaz"), { target: { value: "Yeni" } });
    await tick(1000);
    expect(net.saves()[0]).toMatchObject({ lease: Q[3], sequence: 1, answers: { [Q[0]]: "Pascal", [Q[2]]: "Yeni" } });
  });

  it("bu cihazın taslağı sunucudan yeniyse cevaplar ve soru taslaktan, süre sunucudan; fark hemen kaydedilir", async () => {
    useFakeClock();
    window.localStorage.setItem(
      examDraftKey(EXAM),
      JSON.stringify(
        localDraft({
          answers: {
            [Q[0]]: "Pascal",
            [Q[1]]: ["Derinlik", "Yoğunluk"],
            [Q[2]]: "Cismin batan hacmi kadar sıvının ağırlığına eşittir.",
          },
          flaggedIds: [Q[1]],
          cursor: 2,
          deadlineAt: new Date(Date.now() + 760_000).toISOString(),
          updatedAt: Date.now() - 5_000,
          savedAt: Date.now() - 40_000,
        }),
      ),
    );
    const net = fakeFetch((url) =>
      url.includes("action=start")
        ? startReply({ answers: { [Q[0]]: "Pascal" }, cursorIndex: 0, updatedAt: new Date(Date.now() - 60_000).toISOString() })
        : { data: { ok: true, savedAt: new Date().toISOString(), timeLeftSec: 754 } },
    );
    render(<ParityExamRunner examId={EXAM} prepId="prep-fizik" title="Fizik denemesi" questions={PHYSICS} />);
    await tick();

    // Eski çok cevaplı soru çıkarılır. Öğrenci aynı yazılı soruda kalır.
    expect(screen.getByRole("button", { name: "Soru haritasını aç" }).textContent).toContain("2 / 3");
    expect((screen.getByPlaceholderText("Cevabını yaz") as HTMLTextAreaElement).value).toBe(
      "Cismin batan hacmi kadar sıvının ağırlığına eşittir.",
    );
    // Süre sunucunun bitiş anından.
    expect(screen.getByLabelText("Kalan süre 12:34")).toBeTruthy();
    expect(screen.getByText("2 / 3 yanıtlandı")).toBeTruthy();

    // Taslak sunucudan yeni: cevaplar ve soru hemen kaydedilir.
    await tick(0);
    expect(net.saves()).toHaveLength(1);
    expect(net.saves()[0]).toMatchObject({
      examId: EXAM,
      cursorIndex: 2,
      flaggedIds: [],
      answers: {
        [Q[0]]: "Pascal",
        [Q[2]]: "Cismin batan hacmi kadar sıvının ağırlığına eşittir.",
      },
    });

    expect(net.saves()[0].answers).not.toHaveProperty(Q[1]);

    // Önceki soruya dönüş taslağa hemen yazılır.
    fireEvent.click(screen.getByRole("button", { name: "Önceki" }));
    expect(readExamDraft(window.localStorage, EXAM)?.cursor).toBe(0);
    expect(screen.getByRole("button", { name: "Soru haritasını aç" }).textContent).toContain("1 / 3");
  });

  it("başka cihazın kaydı yeniyse sunucu kazanır: o cihazın cevapları ve sorusu", async () => {
    useFakeClock();
    window.localStorage.setItem(
      examDraftKey(EXAM),
      JSON.stringify(localDraft({ answers: { [Q[0]]: "Newton" }, cursor: 0, updatedAt: Date.now() - 600_000, savedAt: Date.now() - 600_000 })),
    );
    const net = fakeFetch((url) =>
      url.includes("action=start")
        ? startReply({
            answers: { [Q[0]]: "Pascal", [Q[3]]: "Yanlış" },
            cursorIndex: 3,
            updatedAt: new Date(Date.now() - 30_000).toISOString(),
          })
        : { data: { ok: true } },
    );
    render(<ParityExamRunner examId={EXAM} prepId="prep-fizik" title="Fizik denemesi" questions={PHYSICS} />);
    await tick();
    expect(screen.getByRole("button", { name: "Soru haritasını aç" }).textContent).toContain("3 / 3");
    expect(screen.getByRole("button", { name: "Yanlış" }).className).toContain("bg-action");
    await tick(1_000);
    // Sunucuyla aynı: yeniden gönderilecek bir şey yok.
    expect(net.saves()).toHaveLength(0);
    expect(readExamDraft(window.localStorage, EXAM)?.answers).toEqual({ [Q[0]]: "Pascal", [Q[3]]: "Yanlış" });
  });

  it("K032 · aynı seçeneğe tekrar dokunmak değişim sayılmaz, sıra cihaz değişiminde korunur", async () => {
    useFakeClock();
    const net = fakeFetch(url => url.includes("action=start") ? startReply() : { data: { ok: true } });
    const props = { examId: EXAM, prepId: "p", title: "Fizik", questions: PHYSICS };
    const first = render(<ParityExamRunner {...props} />);
    await tick();
    for (const choice of [/Newton/, /Newton/, /Pascal/]) fireEvent.click(screen.getByRole("button", { name: choice }));
    await tick(800);
    const path = { [Q[0]]: [1, 0] };
    expect(net.saves()[0]).toMatchObject({ choiceHistory: path, uncertainIds: [] });
    expect(readExamDraft(window.localStorage, EXAM)?.choiceHistory).toEqual(path);
    const saved = withExamDraftMeta({ [Q[0]]: "Pascal" }, { cursor: 0, savedAt: "2026-12-28", choiceHistory: path });
    expect(splitExamDraftMeta(saved).choiceHistory).toEqual(path);
    first.unmount();
    window.localStorage.clear();
    fakeFetch(() => startReply(net.saves()[0]));
    render(<ParityExamRunner {...props} />);
    await tick();
    fireEvent.click(screen.getByRole("button", { name: /Watt/ }));
    expect(readExamDraft(window.localStorage, EXAM)?.choiceHistory).toEqual({ [Q[0]]: [1, 0, 3] });
  });

  it("iki işaretin nedenini ayrı kaydeder, diğer cihazda aynı soruda geri yükler", async () => {
    useFakeClock();
    const net = fakeFetch(url => url.includes("action=start") ? startReply() : { data: { ok: true } });
    const props = { examId: EXAM, prepId: "prep-fizik", title: "Fizik", questions: PHYSICS };
    const mounted = render(<ParityExamRunner {...props} />);
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "İşaretle" }));
    fireEvent.click(screen.getByRole("button", { name: "Tekrar bak" }));
    fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
    fireEvent.click(screen.getByRole("button", { name: "İşaretle" }));
    fireEvent.click(screen.getByRole("button", { name: "Emin değilim" }));
    await tick(800);
    expect(net.saves()[0]).toMatchObject({ flaggedIds: [Q[0], Q[2]], uncertainIds: [Q[2]] });
    expect(readExamDraft(window.localStorage, EXAM)?.uncertainIds).toEqual([Q[2]]);
    mounted.unmount();
    window.localStorage.clear();
    fakeFetch(() => startReply(net.saves()[0]));
    render(<ParityExamRunner {...props} />);
    await tick();
    expect(screen.getByRole("button", { name: "Emin değilim" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Soru haritasını aç" }));
    expect(screen.getByRole("button", { name: "Soru 1 · Tekrar bak" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Soru 2 · Emin değilim" })).toBeTruthy();
  });

  it("süreli provada ipucu yok, son iki dakikada uyarı yalnız boş sorulara götürür", async () => {
    useFakeClock();
    fakeFetch(() => startReply({ timeLeftSec: 121, answers: { [Q[0]]: "Pascal" } }));
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    expect(screen.queryByText("İpucu")).toBeNull();
    expect(screen.queryByRole("button", { name: /boş soruyu göster/ })).toBeNull();
    await tick(1000);
    fireEvent.click(screen.getByRole("button", { name: "2 boş soruyu göster" }));
    const cells = screen.getByRole("dialog").querySelectorAll(".mock-exam-cell");
    expect(Array.from(cells, cell => cell.textContent)).toEqual(["2", "3"]);
  });

  it("5.4 · üç boşla son iki dakikaya girince bir kez duyurur ve yalnız boşları açar", async () => {
    useFakeClock();
    const questions = [...PHYSICS, {
      ...PHYSICS[0], id: "1f2e3d4c-0000-4000-8000-000000000005",
      text: "Akımın SI birimi hangisidir?", options: ["Amper", "Ohm"],
    }];
    const updates: Body[] = [];
    const service = fakeService({
      exam: { started_at: new Date(Date.now() - 600_000).toISOString(), duration_minutes: 12,
        deadline_at: new Date(Date.now() + 121_000).toISOString() },
      draft: { answers: { [Q[0]]: "Pascal" } }, updates, inserts: [],
    });
    mocks.guard.mockResolvedValue({ ok: true, ctx: { userId: "u1", service } });
    vi.stubGlobal("fetch", (path: string, init: RequestInit) =>
      sessionPOST(new Request(new URL(path, "http://localhost"), init)));
    const { container } = render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={questions} />);
    await tick();
    expect(screen.getByLabelText("Kalan süre 2:01")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /boş soruyu göster/ })).toBeNull();
    const live = container.querySelector('[aria-live="assertive"]')!;
    const announcements: string[] = [];
    const monitor = new MutationObserver(() => {
      if (live.textContent?.startsWith("Son iki dakika")) announcements.push(live.textContent);
    });
    monitor.observe(live, { childList: true, characterData: true, subtree: true });
    try {
      await tick(1000);
      expect(screen.getByLabelText("Kalan süre 2:00")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "3 boş soruyu göster" }));
      const cells = screen.getByRole("dialog").querySelectorAll(".mock-exam-cell");
      expect(Array.from(cells, cell => cell.textContent)).toEqual(["2", "3", "4"]);
      fireEvent.click(cells[0]);
      fireEvent.change(screen.getByPlaceholderText("Cevabını yaz"), { target: { value: "Sürtünme" } });
      await tick(1000);
      fireEvent(document, new Event("visibilitychange"));
      await tick(1000);
      expect(updates.at(-1)?.answers).toMatchObject({ [Q[0]]: "Pascal", [Q[2]]: "Sürtünme" });
      fireEvent.click(screen.getByRole("button", { name: "2 boş soruyu göster" }));
      const remaining = screen.getByRole("dialog").querySelectorAll(".mock-exam-cell");
      expect(Array.from(remaining, cell => cell.textContent)).toEqual(["3", "4"]);
      expect(announcements).toEqual(["Son iki dakika. 3 boş soru var."]);
    } finally {
      monitor.disconnect();
    }
  });

  it("K025 · teslim özetinden yalnız boş ve işaretli sorulara tek turda döner", async () => {
    useFakeClock();
    const questions = Array.from({ length: 8 }, (_, i) => ({ ...PHYSICS[0], id: String(i + 1) }));
    fakeFetch(() => startReply({
      answers: { 1: "Pascal", 3: "Pascal", 4: "Pascal", 6: "Pascal", 7: "Pascal", 8: "Pascal" },
      flaggedIds: ["5", "8"], cursorIndex: 7,
    }));
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={questions} />);
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "Sınavı bitir" }));
    expect(screen.getByRole("dialog").textContent).toContain("Kalan süre 12:34");
    const targets = screen.getAllByRole("button", { name: /için geri dön/ });
    expect(targets.map(b => b.textContent)).toEqual(["2", "5", "8"]);
    fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
    expect(screen.getByText("Soru 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Newton/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
    expect(screen.getByText("Soru 5")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("Soru 8")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Önceki" }));
    expect(screen.getByText("Soru 5")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Soru haritasını aç" }));
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
    expect(screen.getByText("Soru 4")).toBeTruthy();
  });

  it("K025 · çevrimdışıyken süre bitince düzenlemeyi kapatır, ağ dönüşünde bir kez teslim eder", async () => {
    useFakeClock();
    const online = vi.spyOn(window.navigator, "onLine", "get");
    const net = fakeFetch(url => url.includes("action=start")
      ? startReply({ timeLeftSec: 1, lease: Q[2], answers: { [Q[0]]: "Pascal" } })
      : { data: { ok: true } });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    online.mockReturnValue(false);
    await tick(1000);
    expect(screen.getByText(/Bağlantı geri geldiğinde/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Newton/ })).toBeNull();
    expect(net.grades()).toHaveLength(0);
    online.mockReturnValue(true);
    fireEvent(window, new Event("online"));
    fireEvent(window, new Event("online"));
    await tick();
    expect(net.grades()).toMatchObject([{ lease: Q[2], answers: { [Q[0]]: "Pascal" } }]);
    expect(mocks.push).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("K024 · açık uçlu dikte yalnız öğretici çalışmada görünür (öğretici=%s)", async untimed => {
    useFakeClock();
    fakeFetch(() => startReply({ untimed, cursorIndex: 2 }));
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    expect(Boolean(screen.queryByText("Sesle yaz · cihazda"))).toBe(untimed);
    expect(Boolean(screen.queryByText("Fotoğraftan yaz"))).toBe(untimed);
    fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
    expect(screen.queryByText("Sesle yaz · cihazda")).toBeNull();
  });

  it("K024 · çevrimdışı seçilen fotoğrafın yalnız onaylı metni doğru sorunun taslağına eklenir", async () => {
    useFakeClock();
    const online = vi.spyOn(window.navigator, "onLine", "get");
    const net = fakeFetch(url => url.includes("action=start")
      ? startReply({ cursorIndex: 2, lease: Q[0], timeLeftSec: null, deadlineAt: null, untimed: true })
      : { data: { questionId: Q[2], text: "Harekete zıttır." } });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    online.mockReturnValue(false);
    const answer = screen.getByPlaceholderText("Cevabını yaz") as HTMLTextAreaElement;
    fireEvent.change(answer, { target: { value: "Önceki satır" } });
    fireEvent.change(screen.getByLabelText("Yanıt fotoğrafı"), { target: { files: [new File(["a"], "yanit.jpg")] } });
    const reads = () => net.calls.filter(call => call.url.includes("/paper-read"));
    expect(reads()).toHaveLength(0);
    online.mockReturnValue(true);
    fireEvent.click(screen.getByText("Fotoğrafı okut"));
    await tick();
    expect(reads()).toMatchObject([{ body: { singleOpenId: Q[2], questionIds: [Q[0], Q[2], Q[3]] } }]);
    expect(answer.value).toBe("Önceki satır");
    fireEvent.change(answer, { target: { value: "Güncel satır" } });
    fireEvent.click(screen.getByText("Yanıta ekle"));
    expect(answer.value).toBe("Güncel satır\nHarekete zıttır.");
    expect(readExamDraft(window.localStorage, EXAM)?.answers).toEqual({ [Q[2]]: answer.value });
    expect(JSON.stringify(readExamDraft(window.localStorage, EXAM))).not.toContain("data:image");
    expect(net.grades()).toHaveLength(0);
  });

  it.each([true, false])("K023 · yazılı dönüt isteğe bağlıdır ve düzenlemede temizlenir · %s", async untimed => {
    useFakeClock();
    const net = fakeFetch(url => url.includes("action=start")
      ? startReply({ untimed, lease: Q[0] }) : { data: { feedback: "matches" } });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={[PHYSICS[2]]} />);
    await tick();
    const field = screen.getByRole("textbox", { name: "Soru 1 için cevabın" });
    fireEvent.change(field, { target: { value: "Bağıl hareketi engeller." } });
    const button = screen.queryByRole("button", { name: "Yanıtımı kontrol et" });
    expect(Boolean(button)).toBe(untimed);
    expect(net.calls.some(call => call.url.endsWith("/practice-check"))).toBe(false);
    if (untimed) {
      fireEvent.click(button!);
      await tick();
      expect(screen.queryByText(/örnek cevapla uyumlu/)).not.toBeNull();
      fireEvent.change(field, { target: { value: "Emin değilim." } });
      expect(screen.queryByText(/örnek cevapla uyumlu/)).toBeNull();
    }
    expect(net.calls.filter(call => call.url.endsWith("/practice-check"))).toHaveLength(untimed ? 1 : 0);
    expect(net.grades()).toHaveLength(0);
  });

  it.each([true, false])("K023 · seçim dönütü yalnız öğretici çalışmada gelir · %s", async untimed => {
    useFakeClock();
    const net = fakeFetch((url, body) => url.includes("action=start")
      ? startReply({ untimed, lease: Q[0] }) : { data: { correct: body.choice === "Pascal" } });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    fireEvent.click(screen.getByRole("button", { name: /Newton/ }));
    await tick();
    expect(Boolean(screen.queryByText(/Bu seçim doğru değil/))).toBe(untimed);
    fireEvent.click(screen.getByRole("button", { name: /Pascal/ }));
    await tick();
    expect(screen.queryByText(/Bu seçim doğru değil/)).toBeNull();
    expect(Boolean(screen.queryByText("Doğru yanıt."))).toBe(untimed);
    expect(net.calls.filter(call => call.url.endsWith("/practice-check"))).toHaveLength(untimed ? 2 : 0);
    expect(net.grades()).toHaveLength(0);
  });

  it("öğretici çalışmada yalnız görünen sorunun yöntem ipucunu açar", async () => {
    useFakeClock();
    fakeFetch(() => startReply({ timeLeftSec: null, deadlineAt: null, untimed: true }));
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    fireEvent.click(screen.getByText("İpucu"));
    expect(screen.getByText("İpucu").closest("details")?.textContent).not.toContain("Pascal");
    expect(screen.getByText("Süresiz")).toBeTruthy();
  });

  it("seçim tarayıcıya hemen yazılır; sunucu kaydı kısa beklemeden sonra kaldığı soruyla gider", async () => {
    useFakeClock();
    const net = fakeFetch((url) => (url.includes("action=start") ? startReply() : { data: { ok: true } }));
    render(<ParityExamRunner examId={EXAM} prepId="prep-fizik" title="Fizik denemesi" questions={PHYSICS} />);
    await tick();
    fireEvent.click(screen.getByRole("button", { name: /Pascal/ }));
    expect(readExamDraft(window.localStorage, EXAM)?.answers).toEqual({ [Q[0]]: "Pascal" });
    expect(net.saves()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
    expect(readExamDraft(window.localStorage, EXAM)?.cursor).toBe(2);
    await tick(800);
    expect(net.saves()).toHaveLength(1);
    expect(net.saves()[0]).toMatchObject({ answers: { [Q[0]]: "Pascal" }, cursorIndex: 2 });
  });

  it("son saniyelerde her seçim gecikmesiz ve artan sıra numarasıyla sunucuya gider", async () => {
    useFakeClock();
    const net = fakeFetch(url => url.includes("action=start")
      ? startReply({ lease: Q[3], timeLeftSec: 1, deadlineAt: new Date(Date.now() + 1000).toISOString() })
      : { data: { ok: true } });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    await tick(650);
    fireEvent.click(screen.getByRole("button", { name: /Newton/ }));
    fireEvent.click(screen.getByRole("button", { name: /Pascal/ }));
    expect(net.saves()).toMatchObject([
      { sequence: 1, answers: { [Q[0]]: "Newton" } },
      { sequence: 2, answers: { [Q[0]]: "Pascal" } },
    ]);
    await tick(350);
    expect(net.grades()).toMatchObject([{ sequence: 3, answers: { [Q[0]]: "Pascal" } }]);
  });

  it("durmadan yazarken ilk sunucu kaydı sürekli ertelenmez", async () => {
    useFakeClock();
    const net = fakeFetch(url => url.includes("action=start")
      ? startReply({ lease: Q[3], cursorIndex: 2 }) : { data: { ok: true } });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    const field = screen.getByPlaceholderText("Cevabını yaz");
    for (let i = 0; i < 6; i++) {
      fireEvent.change(field, { target: { value: "Sürtünme".slice(0, i + 1) } });
      await tick(250);
    }
    expect(net.saves()).toMatchObject([{ answers: { [Q[2]]: "Sürtün" } }]);
  });

  it("teslimden sonra hata durumunda düzenlemeyi açmadan sunucudaki kilitli cevapla tekrar dener", async () => {
    useFakeClock();
    let starts = 0;
    let grades = 0;
    const net = fakeFetch(url => {
      if (url.includes("action=start")) return ++starts === 1 ? startReply({ lease: Q[2] })
        : startReply({ frozen: true, lease: Q[3], answers: { [Q[0]]: "Pascal" } });
      if (url.includes("/exam/grade") && ++grades === 1) return { status: 503, data: { code: "grade_failed" } };
      return { data: { ok: true } };
    });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={[PHYSICS[0]]} />);
    await tick();
    fireEvent.click(screen.getByRole("button", { name: /Pascal/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sınavı bitir" }));
    fireEvent.click(screen.getByRole("button", { name: "Evet, sınavı bitir" }));
    expect(screen.queryByRole("button", { name: /Newton/ })).toBeNull();
    await tick();
    fireEvent.keyDown(window, { key: "b" });
    await tick(1000);
    expect(net.saves()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Newton/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tekrar kontrol et" }));
    await tick();
    expect(net.grades()).toMatchObject([
      { lease: Q[2], answers: { [Q[0]]: "Pascal" } },
      { lease: Q[3], answers: { [Q[0]]: "Pascal" } },
    ]);
    expect(mocks.push).toHaveBeenCalledTimes(1);
  });

  it("açılış isteği düşerse taslakla devam: cevaplar ve süre taslaktaki bitiş anından", async () => {
    useFakeClock();
    window.localStorage.setItem(
      examDraftKey(EXAM),
      JSON.stringify(
        localDraft({ answers: { [Q[0]]: "Pascal" }, cursor: 1, deadlineAt: new Date(Date.now() + 300_000).toISOString() }),
      ),
    );
    fakeFetch(() => ({ status: 400, data: { error: "invalid_input" } }));
    render(<ParityExamRunner examId={EXAM} prepId="prep-fizik" title="Fizik denemesi" questions={PHYSICS} />);
    await tick();
    expect(screen.getByRole("button", { name: "Soru haritasını aç" }).textContent).toContain("2 / 3");
    expect(screen.getByLabelText("Kalan süre 5:00")).toBeTruthy();
  });
});

describe("yazılı deneme: sayfadan çıkış uyarısı", () => {
  it("cevap yokken sorulmaz, sınav sürerken sorulur, notlanınca sorulmaz ve taslak silinir", async () => {
    useFakeClock();
    const net = fakeFetch((url) =>
      url.includes("action=start")
        ? startReply()
        : url.includes("/exam/grade")
          ? { data: { ok: true, score: 100 } }
          : { data: { ok: true } },
    );
    render(<ParityExamRunner examId={EXAM} prepId="prep-fizik" title="Fizik denemesi" questions={[PHYSICS[0]]} />);
    await tick();
    expect(leaveWarned()).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Pascal/ }));
    expect(leaveWarned()).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Sınavı bitir" }));
    fireEvent.click(screen.getByRole("button", { name: "Evet, sınavı bitir" }));
    await tick();
    expect(net.grades()[0]).toMatchObject({ examId: EXAM, answers: { [Q[0]]: "Pascal" } });
    expect(mocks.push).toHaveBeenCalledWith(`/deneme-sinavlari/prep-fizik/sonuc?examId=${EXAM}`);
    expect(leaveWarned()).toBe(false);
    expect(window.localStorage.getItem(examDraftKey(EXAM))).toBeNull();
  });
});

/* ───────────── A · Konu testi (yol düğümü) ───────────── */

const CHEMISTRY_QUIZ = {
  type: "quiz",
  questions: [
    { text: "1 mol karbon atomu kaç gramdır?", options: ["12 g", "6 g"], correct: ["12 g"], multi: false },
    { text: "Avogadro sayısı yaklaşık kaçtır?", options: ["6,02 × 10²³", "3,01 × 10²³"], correct: ["6,02 × 10²³"], multi: false },
  ],
};

const NODE_PROPS = {
  prepId: "prep-k",
  nodeId: "node-k",
  kind: "quiz" as const,
  prepTitle: "YKS Kimya",
  topicLabel: "Mol Kavramı",
  todayMood: "ready" as const,
  initialFamiliarity: "basics" as const,
};

function nodeFetch(extra: Body = {}) {
  return fakeFetch((url, body) => {
    if (body.action === "resume") {
      return {
        data: {
          ok: true,
          resumed: true,
          attemptId: "kimya-1",
          generationId: "kimya-1-gen",
          contentVersion: 1,
          payload: CHEMISTRY_QUIZ,
          answers: {},
          ...extra,
        },
      };
    }
    if (body.action === "complete") return { data: { ok: true, score: 2, total: 2 } };
    return { data: { ok: true, contentVersion: 2 } };
  });
}

describe("konu testi · Kimya: test sürerken çıkış sorulur, kaldığı soru kaydedilir", () => {
  it("cevap kaydedilmiş olsa da test bitmeden çıkış sorulur; bitince sorulmaz", async () => {
    useFakeClock();
    const net = nodeFetch();
    render(<ExamNodeSession {...NODE_PROPS} resumeEnabled />);
    await tick();
    expect(screen.getByText("1 mol karbon atomu kaç gramdır?")).toBeTruthy();
    expect(leaveWarned()).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /12 g/ }));
    await tick(400);
    expect(net.calls.filter((call) => call.body.action === "save")).toHaveLength(1);
    // Sunucu onayladı (kaydedilmemiş cevap yok) ama test sürüyor: yine sorulur.
    expect(window.localStorage.getItem(attemptDraftKey("kimya-1"))).toBeNull();
    expect(leaveWarned()).toBe(true);

    // "Sonraki soru": aynı cevaplar ve yeni soruyla kaydedilir.
    fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    expect(readAttemptDraft(window.localStorage, "kimya-1")?.cursor).toBe(1);
    await tick(400);
    const saves = net.calls.filter((call) => call.body.action === "save").map((call) => call.body);
    expect(saves).toHaveLength(2);
    expect(saves[1]).toMatchObject({ answers: { "0": "12 g" }, cursorIndex: 1 });

    fireEvent.click(screen.getByRole("button", { name: /6,02/ }));
    fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
    fireEvent.click(screen.getByRole("button", { name: "Testi bitir" }));
    await tick(0);
    expect(screen.getByLabelText("2 sorudan 2 doğru")).toBeTruthy();
    expect(leaveWarned()).toBe(false);
  });

  it("yenilenen test kaldığı soruda açılır: sunucu kaydı yetişmediyse soru taslaktan", async () => {
    useFakeClock();
    window.localStorage.setItem(
      attemptDraftKey("kimya-1"),
      JSON.stringify({ v: 1, answers: { "0": "12 g" }, cursor: 1, updatedAt: Date.now(), savedAt: null }),
    );
    nodeFetch({ answers: { "0": "12 g" }, cursorIndex: 0, updatedAt: new Date(Date.now() - 30_000).toISOString() });
    render(<ExamNodeSession {...NODE_PROPS} resumeEnabled />);
    await tick();
    expect(screen.getByText("Avogadro sayısı yaklaşık kaçtır?")).toBeTruthy();
    expect(screen.getByText("Soru 2 / 2")).toBeTruthy();
  });
});

/* ───────────── B · Telefonda klavye: 100dvh ───────────── */

describe("sohbet, sözlü ve deneme ekranları dinamik görünüm yüksekliğinde", () => {
  it("deneme ekranı 100dvh; 100vh yalnız dvh desteklemeyen tarayıcıya yedek", () => {
    const runner = read("src/components/parity/exam-runner.tsx");
    expect(runner).toContain("min-h-[calc(100dvh-120px)]");
    expect(runner).toContain("min-h-[calc(100vh-120px)] supports-[height:100dvh]:");
    expect(runner.replace("min-h-[calc(100vh-120px)] supports-", "")).not.toMatch(/calc\(100vh|\bh-screen\b|\bmin-h-screen\b/);
  });

  it("sohbet ve sınav sohbeti kabuğu: önce vh (eski tarayıcı), sonra dvh", () => {
    const shell = read("src/styles/parity-shell.css");
    expect(shell).toMatch(/\.cp-sor-root \{\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*min-height: 100vh;\n\s*min-height: 100dvh;/);
    expect(shell).toMatch(/\.cp-sor-root\.cp-sor-root--exam \{[^}]*height: 100vh;\n\s*height: 100dvh;/);
  });

  it("sözlü deneme: önce vh, sonra dvh; sohbet, sözlü ve deneme bileşenlerinde h-screen yok", () => {
    const oral = read("src/styles/oral-exam-chrome.css");
    expect(oral).toContain("min-height: calc(100vh - 7.5rem);\n  min-height: calc(100dvh - 7.5rem);");
    for (const file of [
      "src/components/chat/chat-panel.tsx",
      "src/components/parity/oral-exam-flow.tsx",
      "src/components/parity/oral-answer-desk.tsx",
      "src/components/parity/exam-node/oral.tsx",
      "src/components/parity/exam-node/quiz.tsx",
    ]) {
      expect(read(file), file).not.toMatch(/\b100vh\b|\bh-screen\b|\bmin-h-screen\b/);
    }
  });
});

/* ───────────── C · Uygulamanın tarayıcısı şeridi ───────────── */

const UA = {
  instagramIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 337.0.3.23.54 (iPhone14,5; iOS 17_5; tr_TR; tr; scale=3.00; 1170x2532; 615215290)",
  whatsappIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/2.24.20.79 iOS/17.5",
  whatsappAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-A546B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0.6668.100 Mobile Safari/537.36 WhatsApp/2.24.21.80",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.71 Mobile Safari/537.36",
  safariIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
};

describe("uygulamanın tarayıcısı: 'Tarayıcıda aç' şeridi", () => {
  it("WhatsApp şeridi açar ama Google kuralını değiştirmez", () => {
    expect(inAppBrowserApp(UA.instagramIos)).toBe("Instagram");
    expect(inAppBrowserApp(UA.whatsappIos)).toBe("WhatsApp");
    expect(inAppBrowserApp(UA.whatsappAndroid)).toBe("WhatsApp");
    expect(inAppBrowserApp(UA.chromeAndroid)).toBeNull();
    expect(inAppBrowserApp(UA.safariIos)).toBeNull();
    expect(inAppBrowserApp(undefined)).toBeNull();
    expect(googleBlockedWebViewApp(UA.whatsappIos)).toBeNull();
  });

  it("Instagram'da görünür; kapatılınca bu oturumda yeniden çıkmaz", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(UA.instagramIos);
    const { unmount } = render(<InAppBrowserBanner />);
    const banner = screen.getByRole("complementary", { name: "Instagram tarayıcısı önerisi" });
    expect(banner.textContent).toContain("🌐 En iyi ses ve yükleme deneyimi için sağ üstten 'Tarayıcıda (Safari/Chrome) Aç'a dokun");
    fireEvent.click(screen.getByRole("button", { name: "Öneriyi kapat" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(window.sessionStorage.getItem(IN_APP_BANNER_DISMISS_KEY)).toBe("1");
    unmount();
    render(<InAppBrowserBanner />);
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("WhatsApp'ta görünür; normal Chrome ve Safari'de görünmez", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(UA.whatsappAndroid);
    const first = render(<InAppBrowserBanner />);
    expect(screen.getByRole("complementary", { name: "WhatsApp tarayıcısı önerisi" })).toBeTruthy();
    first.unmount();

    for (const agent of [UA.chromeAndroid, UA.safariIos]) {
      vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(agent);
      const view = render(<InAppBrowserBanner />);
      expect(screen.queryByRole("complementary")).toBeNull();
      view.unmount();
    }
  });

  it("depo kapalıysa (gizli pencere) şerit yine çıkar, kapatma sayfayı düşürmez", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(UA.instagramIos);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    render(<InAppBrowserBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Öneriyi kapat" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("kök yerleşimde bir kez; sunucuda çizilmez (karar etkide), 375 px'te taşmaz", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout.match(/<InAppBrowserBanner \/>/g)).toHaveLength(1);
    const banner = read("src/components/layout/in-app-browser-banner.tsx");
    expect(banner).toContain('"use client"');
    expect(banner).toContain("useEffect(() => {");
    expect(banner).toContain("if (!app) return null;");
    const css = read("src/styles/in-app-browser-banner.css");
    expect(css).toContain("max-width: 100%;");
    expect(css).toContain("min-width: 0;");
    expect(css).toContain("overflow-wrap: anywhere;");
    expect(css).toContain("background: var(--c-surface-2);");
    expect(css).not.toMatch(/position:\s*fixed/);
  });
});

/* Sunucuda çizim: şerit hiçbir şey basmaz (hidrasyon aynı kalsın). */
describe("uygulamanın tarayıcısı şeridi: sunucu çizimi", () => {
  it("renderToString boş döner", async () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(UA.instagramIos);
    const { renderToString } = await import("react-dom/server");
    expect(renderToString(<InAppBrowserBanner />)).toBe("");
  });
});

/* Taslak açılışta istek düşerse saat taslaktan sürer ama geçmiş bitiş anı sınavı göndermez. */
describe("yazılı deneme: geçmiş bitiş anı", () => {
  it("taslaktaki bitiş geçmişse ve sunucu yanıt vermediyse sınav kendiliğinden gönderilmez", async () => {
    useFakeClock();
    window.localStorage.setItem(
      examDraftKey(EXAM),
      JSON.stringify(localDraft({ answers: { [Q[0]]: "Pascal" }, deadlineAt: new Date(Date.now() - 10_000).toISOString() })),
    );
    const net = fakeFetch(() => ({ status: 503, data: { error: "unavailable" } }));
    render(<ParityExamRunner examId={EXAM} prepId="prep-fizik" title="Fizik denemesi" questions={PHYSICS} />);
    await tick(13_000);
    expect(net.grades()).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Soru haritasını aç" })).toBeTruthy();
    expect(screen.queryByText("Süre doldu")).toBeNull();
  });
});

describe("K025 · süre sonunda sunucudaki kayıt ile cihazın farkı", () => {
  beforeEach(() => {
    useFakeClock();
    vi.mocked(toast.message).mockClear();
    mocks.grade.mockReset().mockResolvedValue({ ok: true, attemptId: "a1", score: 45 });
  });

  it("ağ dönünce bir kez teslim eder, yalnız kilitli yanıtları puanlar ve görünen soru numaralarını bildirir", async () => {
    const online = vi.spyOn(window.navigator, "onLine", "get");
    const deadlineAt = new Date(Date.now() + 1000).toISOString();
    const answers = { [Q[0]]: "Pascal", [Q[3]]: "Doğru" };
    const rpc = vi.fn(async (_name: string, { p_action }: { p_action: string }) => ({
      data: {
        code: "ok", lease: Q[2], deadlineAt, duration_minutes: 10,
        answers: { ...answers, __meta: { cursor: 0 } },
        ...(p_action === "claim" ? { token: "locked", submittedAt: deadlineAt } : {}),
      },
    }));
    mocks.guard.mockResolvedValue({ ok: true, ctx: { userId: "u1", service: {
      rpc, from: sessionPlan({ started_at: new Date().toISOString() }),
    } } });
    vi.stubGlobal("fetch", (path: string, init: RequestInit) => {
      if (!navigator.onLine) return Promise.reject(new TypeError("offline"));
      const req = new Request(new URL(path, "http://localhost"), init);
      return path.endsWith("/grade") ? gradePOST(req) : sessionPOST(req);
    });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    online.mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: /Newton/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
    fireEvent.change(screen.getByPlaceholderText("Cevabını yaz"), { target: { value: "Son yanıt" } });
    await tick(1000);
    expect(screen.getByText(/Bağlantı geri geldiğinde/)).toBeTruthy();
    expect(mocks.grade).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    fireEvent(window, new Event("online"));
    fireEvent(window, new Event("online"));
    await tick(5000);
    expect(mocks.grade).toHaveBeenCalledOnce();
    expect(mocks.grade.mock.calls[0][0].answers).toEqual(answers);
    expect(mocks.grade.mock.calls[0][0].submission).toEqual({ token: "locked", submittedAt: Date.parse(deadlineAt) });
    expect(mocks.push).toHaveBeenCalledOnce();
    expect(toast.message).toHaveBeenCalledWith(expect.stringMatching(/^1, 2 numaralı sorularda /), expect.anything());
    expect(window.localStorage.getItem(examDraftKey(EXAM))).toBeNull();
  });

  it("aynı cihazda süresi geçmiş taslağı yeniden açınca silinen cevabı da bildirir, taslağı notlandırmaya katmaz", async () => {
    window.localStorage.setItem(examDraftKey(EXAM), JSON.stringify(localDraft({
      answers: { [Q[0]]: "Pascal", [Q[1]]: ["Derinlik"], [Q[2]]: "" },
    })));
    const answers = { [Q[0]]: ["Pascal"], [Q[2]]: "Önceki yanıt" };
    const net = fakeFetch(path => path.includes("action=start")
      ? startReply({ lease: Q[3], timeLeftSec: 0, answers }) : { data: { score: 45 } });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    expect(net.grades()).toMatchObject([{ answers: { [Q[0]]: "Pascal", [Q[2]]: "Önceki yanıt" } }]);
    expect(mocks.push).toHaveBeenCalledOnce();
    expect(toast.message).toHaveBeenCalledWith(expect.stringMatching(/^2 numaralı soruda /), expect.anything());
  });

  it("K044 · son sorunun iptalinde API kilidi bırakır, öğrenci tekrar döngüsüne girmeden döner", async () => {
    const rpc = vi.fn(async () => ({ data: {
      code:"ok", answers:{ [Q[0]]:"Pascal" }, token:"t", submittedAt:new Date().toISOString(),
    } }));
    mocks.guard.mockResolvedValue({ ok:true, ctx:{ userId:"u1", service:{ rpc } } });
    mocks.grade.mockResolvedValueOnce({ ok:false, status:409, error:"exam_voided" });
    const result = await gradePOST(new Request("http://localhost/api/learning/exam/grade", {
      method:"POST", body:JSON.stringify({examId:EXAM, runnerId:Q[2], lease:Q[3], sequence:1, answers:{} }),
    }));
    expect(result.status).toBe(409);
    expect(rpc).toHaveBeenLastCalledWith("exam_session_transition", expect.objectContaining({p_action:"release", p_data:expect.objectContaining({token:"t"})}));
    const payload = await result.json();
    expect(payload).toMatchObject({code:"exam_voided"});
    const net = fakeFetch(path => path.includes("action=start") ? startReply({lease:Q[3],timeLeftSec:0,answers:{[Q[0]]:"Pascal"}})
      : { status: result.status, data: payload });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS.slice(0,1)} />);
    await tick();
    expect(screen.getByRole("alert").textContent).toContain("Yeni bir puan hesaplanmadı");
    expect(screen.queryByText("Tekrar kontrol et")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Denemelerime dön"}));
    expect(mocks.push).toHaveBeenCalledWith("/deneme-sinavlari/prep");
    expect(net.grades()).toHaveLength(1);
  });

  it("değerlendirme başarısızsa farkı saklar, yalnız başarıdan sonra tek kez bildirir", async () => {
    window.localStorage.setItem(examDraftKey(EXAM), JSON.stringify(localDraft({ answers: { [Q[0]]: "Newton" } })));
    let attempts = 0;
    const net = fakeFetch(path => {
      if (path.includes("action=start")) return startReply({
        lease: Q[3], timeLeftSec: 0, frozen: attempts > 0, answers: { [Q[0]]: "Pascal" },
      });
      return ++attempts === 1 ? { status: 503, data: { error: "grade_failed" } } : { data: { score: 45 } };
    });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    expect(toast.message).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(readExamDraft(window.localStorage, EXAM)?.answers).toEqual({ [Q[0]]: "Newton" });
    fireEvent.click(screen.getByRole("button", { name: "Tekrar kontrol et" }));
    await tick();
    expect(net.grades().map(request => request.answers)).toEqual([{ [Q[0]]: "Pascal" }, { [Q[0]]: "Pascal" }]);
    expect(toast.message).toHaveBeenCalledOnce();
    expect(toast.message).toHaveBeenCalledWith(expect.stringMatching(/^1 numaralı soruda /), expect.anything());
    expect(mocks.push).toHaveBeenCalledOnce();
    expect(readExamDraft(window.localStorage, EXAM)).toBeNull();
  });

  it.each([false, true])("ilk teslim hatasından sonra cihaz devri varsa eski taslağı kayıp saymaz · %s", async transfer => {
    const online = vi.spyOn(window.navigator, "onLine", "get");
    let starts = 0;
    let grades = 0;
    const net = fakeFetch(path => {
      if (path.includes("action=start")) {
        if (++starts === 1) return startReply({ timeLeftSec: 1, lease: Q[2], answers: { [Q[0]]: "Pascal" } });
        if (transfer && starts === 2) return { status: 409, data: { code: "conflict", challenge: Q[1] } };
        return startReply({ lease: Q[3], timeLeftSec: 0, frozen: true, adoptServer: transfer, answers: { [Q[0]]: "Pascal" } });
      }
      if (path.includes("action=save")) return { status: 409, data: { code: "stale" } };
      return ++grades === 1 ? { status: 503, data: { error: "grade_failed" } } : { data: { score: 45 } };
    });
    render(<ParityExamRunner examId={EXAM} prepId="prep" title="Fizik" questions={PHYSICS} />);
    await tick();
    online.mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: /Newton/ }));
    await tick(1000);
    online.mockReturnValue(true);
    fireEvent(window, new Event("online"));
    await tick();
    expect(toast.message).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tekrar kontrol et" }));
    await tick();
    if (transfer) {
      fireEvent.click(screen.getByRole("button", { name: "Bu cihazda devam et" }));
      await tick();
    }
    expect(net.grades().map(request => request.answers)).toEqual([{ [Q[0]]: "Newton" }, { [Q[0]]: "Pascal" }]);
    expect(toast.message).toHaveBeenCalledTimes(transfer ? 0 : 1);
    expect(mocks.push).toHaveBeenCalledOnce();
  });

  it.each(["ok", "completed"])("eşdeğer yanıtta veya önceden tamamlanan kayıtta yanlış kayıp bildirmez · %s", async code => {
    const rpc = vi.fn(async () => ({ data: code === "completed" ? { code } : {
      code, answers: { [Q[0]]: ["Pascal"], [Q[3]]: "Doğru" }, token: "t", submittedAt: new Date().toISOString(),
    } }));
    mocks.guard.mockResolvedValue({ ok: true, ctx: { userId: "u1", service: { rpc } } });
    const result = await gradePOST(new Request("http://localhost/api/learning/exam/grade", {
      method: "POST", body: JSON.stringify({ examId: EXAM, runnerId: Q[2], lease: Q[3], sequence: 1,
        answers: { [Q[0]]: "Pascal", [Q[2]]: "  " } }),
    }));
    expect(result.status).toBe(200);
    expect(await result.json()).not.toHaveProperty("unsyncedAnswerIds");
  });
});
