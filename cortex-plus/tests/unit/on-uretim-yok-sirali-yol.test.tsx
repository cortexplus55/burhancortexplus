// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { readSource } from "./helpers/node-sources";
import { CREDIT_COSTS, creditLabel, estimateLabel } from "@/lib/credits/config";
import {
  INSUFFICIENT_CREDITS_EVENT,
  PATH_STEP_COPY,
  activePathNode,
  announceInsufficientCredits,
  insufficientCreditsDetail,
  isInsufficientCreditsCode,
  mayOpenPathStep,
  openStepLabel,
  pathStepAccess,
  stepCreditChip,
  stepCreditCost,
  stepIsLong,
} from "@/lib/learning/path-step-access";
import {
  RUNNING_JOB_COPY,
  RUNNING_JOB_KEEP_MS,
  RUNNING_JOB_STALE_MS,
  dropRunningJob,
  pruneRunningJobs,
  readRunningJobs,
  settleRunningJob,
  trackRunningJob,
  type RunningJob,
} from "@/lib/learning/running-jobs";
import { GENERATION_SLOW_MS, GENERATION_WAIT_COPY, GenerationWaitCard, generationWaitStage } from "@/components/learning/generation-wait-card";

vi.mock("server-only", () => ({}));

/*
  Merkezi Kredi, A3 (3 Aralık 2026). Üç kural:
  (1) Hiçbir içerik önceden üretilmez: ders yolu kurulunca yalnız iskelet kaydedilir, ısınma ve "sıradaki adım" yazımı yok.
  (2) Talep anında tek bekleme kartı: gerçekçi süre, aşama satırı, 45 sn uyarısı; uzun işler köşede izlenir.
  (3) Yol sıralı: etkin adım "Aç ({X} Kredi)" ya da "Atla (0 Kredi)"; ilerideki adım kilitli ama kredisi şeffaf.
  Örnekler ders bağımsız; kredi sayıları `config.ts`'ten okunur, testte elle yazılmaz.
*/

const ROOT = process.cwd();
const read = (rel: string) => readSource(path.join(ROOT, rel)).replace(/\r\n/g, "\n");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.useRealTimers();
});

describe("0 içerik ön-üretilir", () => {
  const sources = walk(path.join(ROOT, "src")).map((file) => ({ file, text: readFileSync(file, "utf8") }));

  it("önceden yazım modülleri ve eylemleri silindi", () => {
    for (const rel of [
      "src/lib/learning/lesson-prefetch.ts",
      "src/lib/learning/topic-test-prefetch.ts",
      "src/lib/learning/path-podcast-ready.ts",
      "src/lib/learning/choose-study-node.ts",
      "src/lib/learning/node/prefetched.ts",
      "src/lib/learning/node/lesson-adopt.ts",
      "src/lib/learning/node/actions/warm.ts",
    ]) {
      expect(existsSync(path.join(ROOT, rel)), rel).toBe(false);
    }
  });

  it("kaynakta önceden yazım çağrısı, tablosuna yazım ve imzalı iç istek yok", () => {
    const banned = ["requestPrepPrefetch", "requestNextPrefetch", "requestNodePrefetch", "prefetchTargets", "x-cp-lesson-prefetch", "LESSON_LOOKAHEAD"];
    for (const { file, text } of sources) {
      for (const word of banned) expect(text.includes(word), `${path.relative(ROOT, file)}: ${word}`).toBe(false);
      // Önceden yazım tablosu yalnız eski kayıtların temizliğinde (silme) anılır; yeni satır yazılmaz.
      const writes = /from\("exam_prep_prefetch"\)\s*\.\s*(insert|upsert|update)\(/.test(text);
      expect(writes, path.relative(ROOT, file)).toBe(false);
    }
  });

  it("ders yolu kurulumu yalnız iskeleti kaydeder: içerik isteği ve yol ucuna iç istek yok (tek istisna: ilk hazırlığın ilk dersi)", () => {
    const create = read("src/app/api/learning/exam-prep/create/route.ts");
    // 10 Aralık 2026 (T-2): kurulumun tek önden yazımı `requestFirstLessonPrefetch` (uygunluk ve yazım ayrı modülde).
    const withoutException = create.replace(/\w*FirstLessonPrefetch\w*|prefetchOrigin|first-lesson-prefetch/g, "");
    expect(withoutException).not.toMatch(/prefetch/i);
    expect(create).not.toContain("/api/learning/exam-prep/node");
    expect(create).not.toContain("firstLesson:");
    const level = read("src/app/api/learning/exam-prep/level/route.ts");
    expect(level).not.toContain("exam_prep_prefetch");
    expect(level).not.toContain("Prefetch");
  });

  it("yol ucu yalnız POST + maxDuration; ısınma, seçim ve önceden yazım eylemi şemada yok", async () => {
    const routeFile = readFileSync(path.join(ROOT, "src/app/api/learning/exam-prep/node/route.ts"), "utf8");
    const exported = [...routeFile.matchAll(/export\s+(?:const|async function|function)\s+(\w+)/g)].map((m) => m[1]);
    expect(exported.sort()).toEqual(["POST", "maxDuration"]);
    // Tek imzalı iç istek: ilk hazırlığın ilk dersi (10 Aralık 2026, T-2). Başka önceden yazım kolu yok.
    expect(routeFile.replace(/\w*FIRST_LESSON_PREFETCH\w*|\w*FirstLessonPrefetch\w*|first-lesson-prefetch|first_lesson_prefetch_failed|prefetch: true|prefetchHeader/g, "")).not.toMatch(/prefetch/i);
    const { bodySchema } = await import("@/lib/learning/node/schema");
    const ids = { prepId: "00000000-0000-4000-8000-0000000000a1", nodeId: "00000000-0000-4000-8000-0000000000b1" };
    expect(bodySchema.safeParse({ ...ids, action: "warm" }).success).toBe(false);
    expect(bodySchema.safeParse({ ...ids, action: "choose" }).success).toBe(false);
    expect(bodySchema.safeParse({ ...ids, action: "skip" }).success).toBe(true);
    const parsed = bodySchema.parse({ ...ids, action: "start", prefetch: true, firstLesson: true });
    expect(parsed).not.toHaveProperty("prefetch");
    expect(parsed).not.toHaveProperty("firstLesson");
  });

  it("öğrenci ekranı ısınma isteği atmaz", () => {
    const lifecycle = read("src/components/parity/exam-node/use-node-lifecycle.ts");
    expect(lifecycle).not.toContain('action: "warm"');
    expect(lifecycle).not.toContain('action: "choose"');
  });
});

describe("sıralı yol: Aç / Atla (0 Kredi)", () => {
  const nodes = [
    { id: "a", status: "done", sortOrder: 0 },
    { id: "b", status: "skipped", sortOrder: 1 },
    { id: "c", status: "locked", sortOrder: 2 },
    { id: "d", status: "locked", sortOrder: 3 },
  ];

  it("etkin adım ilk geçilmemiş adımdır (bitmiş ve atlanmış geçilmiştir)", () => {
    expect(activePathNode(nodes)?.id).toBe("c");
    expect(activePathNode([...nodes].reverse())?.id).toBe("c");
    expect(activePathNode(nodes.map((node) => ({ ...node, status: "done" })))).toBeNull();
  });

  it("ilerideki adım kilitli; açılmış ve atlanmış adım açılır; gizli adım hiç", () => {
    const active = "c";
    expect(pathStepAccess(nodes[0]!, active)).toBe("opened");
    expect(pathStepAccess(nodes[1]!, active)).toBe("skipped");
    expect(pathStepAccess(nodes[2]!, active)).toBe("active");
    expect(pathStepAccess(nodes[3]!, active)).toBe("locked");
    expect(mayOpenPathStep(nodes[3]!, active)).toBe(false);
    expect(mayOpenPathStep(nodes[1]!, active)).toBe(true);
    expect(mayOpenPathStep({ id: "h", status: "hidden" }, "h")).toBe(false);
  });

  it("kredi etiketleri tarifeden: Aç ({X} Kredi), açılmış adım 0, kilitli adımda şeffaf çip", () => {
    expect(stepCreditCost("quiz")).toBe(CREDIT_COSTS.quiz);
    expect(stepCreditCost("lesson")).toBe(CREDIT_COSTS.lesson);
    expect(stepCreditCost("readiness")).toBe(0);
    expect(openStepLabel("quiz")).toBe(`Aç (${creditLabel(CREDIT_COSTS.quiz)})`);
    expect(openStepLabel("quiz", true)).toBe(`Aç (${creditLabel(0)})`);
    expect(stepCreditChip("Konu Testi", "quiz")).toBe(`Konu Testi · ${creditLabel(CREDIT_COSTS.quiz)}`);
    expect(PATH_STEP_COPY.skip).toBe(`Atla (${creditLabel(0)})`);
    expect(PATH_STEP_COPY.opened).toBe(`Açıldı · ${creditLabel(0)}`);
    expect(stepIsLong("podcast")).toBe(true);
    expect(stepIsLong("quiz")).toBe(false);
  });

  it("402: Yetersiz Kredi olayı ayrıntıyla yayınlanır; mevcut ekran kaybolmaz", () => {
    expect(isInsufficientCreditsCode("INSUFFICIENT_CREDITS")).toBe(true);
    expect(isInsufficientCreditsCode("insufficient_credits")).toBe(true);
    expect(isInsufficientCreditsCode("premium_required")).toBe(false);
    expect(insufficientCreditsDetail({ required: 5, available: 2 }, 9)).toEqual({ required: 5, available: 2, deficit: 3 });
    expect(insufficientCreditsDetail(null, 9)).toEqual({ required: 9, available: null, deficit: null });
    const seen: unknown[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent).detail);
    window.addEventListener(INSUFFICIENT_CREDITS_EVENT, listener);
    announceInsufficientCredits({ required: 5, available: 2, deficit: 3 });
    window.removeEventListener(INSUFFICIENT_CREDITS_EVENT, listener);
    expect(seen).toEqual([{ required: 5, available: 2, deficit: 3 }]);
  });

  it("yol ekranı Aç ve Atla'yı etkin adımda, kredi çipini kilitli adımda gösterir; ileri açan seçim yok", () => {
    const home = read("src/components/parity/exam-prep-home.tsx");
    expect(home).toContain('data-testid="path-open-step"');
    expect(home).toContain('data-testid="path-skip-step"');
    expect(home).toContain('data-testid="path-locked-credit"');
    expect(home).not.toContain("chooseStudyNode");
    expect(home).not.toContain('action: "choose"');
    const hub = read("src/components/parity/study-tools-hub.tsx");
    expect(hub).not.toContain("chooseStudyNode");
  });
});

describe("talep anında tek bekleme kartı ve uzun işler", () => {
  it("kart gerçekçi süreyi ve aşamaları gösterir; 45 sn'de uyarı ve Tekrar dene", () => {
    vi.useFakeTimers();
    const start = Date.now();
    const onRetry = vi.fn();
    render(<GenerationWaitCard title="Testin hazırlanıyor…" feature="quiz" startedAt={start} onRetry={onRetry} />);
    expect(screen.getByTestId("generation-estimate").textContent).toContain(estimateLabel("quiz") ?? "");
    expect(screen.getByText("Notların taranıyor")).toBeTruthy();
    expect(screen.getByText("Kavramlar düzenleniyor")).toBeTruthy();
    expect(screen.getByText("İçerik hazırlanıyor")).toBeTruthy();
    expect(screen.queryByText(GENERATION_WAIT_COPY.slowTitle)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(GENERATION_SLOW_MS + 1_000);
    });
    expect(screen.getByText(GENERATION_WAIT_COPY.slowTitle)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tekrar dene/ })).toBeTruthy();
  });

  it("aşama satırı süreyle ilerler, son aşama cevap gelene kadar etkin kalır", () => {
    expect(generationWaitStage(0, "quiz")).toBe(0);
    expect(generationWaitStage(10 * 60_000, "quiz")).toBe(2);
  });

  it("hata kredi iadesiyle bittiyse kart bunu söyler", () => {
    render(<GenerationWaitCard title="Podcast" feature="podcast" failed="Bu sefer hazırlanamadı." refunded onRetry={() => undefined} />);
    expect(screen.getByText(GENERATION_WAIT_COPY.refunded)).toBeTruthy();
  });

  it("uzun adımda sayfadan ayrılabilir notu", () => {
    render(<GenerationWaitCard title="Podcast" feature="podcast" />);
    expect(screen.getByText(GENERATION_WAIT_COPY.leaveOk)).toBeTruthy();
  });

  it("köşedeki iş listesi: ekle, bitti (Hazır · Aç (0 Kredi)), düştü (iade garantisi yok), kaldır", () => {
    const poll = { type: "podcast", jobId: "j1" } as const;
    trackRunningJob({ id: "podcast:j1", label: "Podcast", href: "/x", estimate: null, poll });
    expect(readRunningJobs().map((job) => job.state)).toEqual(["running"]);
    settleRunningJob("podcast:j1", "done", "/y");
    expect(readRunningJobs()[0]).toMatchObject({ state: "done", href: "/y" });
    expect(RUNNING_JOB_COPY.ready).toBe(`Hazır · Aç (${creditLabel(0)})`);
    expect(RUNNING_JOB_COPY.failed).not.toContain("Kredin iade edildi");
    expect(RUNNING_JOB_COPY.failed).toContain("İşlem geçmişini kontrol et");
    dropRunningJob("podcast:j1");
    expect(readRunningJobs()).toEqual([]);
  });

  it("ölü ve eski işler listeden kendiliğinden düşer", () => {
    const job = (state: RunningJob["state"], age: number): RunningJob => ({
      id: `${state}-${age}`,
      label: "İş",
      href: "/",
      estimate: null,
      poll: { type: "podcast", jobId: "j" },
      startedAt: 1_000_000 - age,
      state,
    });
    const kept = pruneRunningJobs(
      [job("running", 1_000), job("running", RUNNING_JOB_STALE_MS + 1), job("done", 1_000), job("done", RUNNING_JOB_KEEP_MS + 1)],
      1_000_000,
    );
    expect(kept.map((item) => item.id)).toEqual(["running-1000", "done-1000"]);
  });
});
