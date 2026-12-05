// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("server-only", () => ({}));

import { WAIT_REVIEW_COUNT, WAIT_REVIEW_DELAY_MS, WaitReviewGame } from "@/components/learning/wait-review-game";
import { GenerationWaitCard } from "@/components/learning/generation-wait-card";
import { NodeGenerationProgress } from "@/components/parity/node-generation-progress";
import { WAIT_REVIEW_COPY } from "@/components/parity/prep-review-session";
import { WAIT_REVIEW_MAX, loadWaitReviewItems } from "@/lib/learning/review-items-store";
import type { ServedReviewItem } from "@/lib/learning/review-items";

/**
 * Bekleme oyunu (5 Aralık 2026, ürün sahibinin kararı: "beklemeyi kısalt + oyuna çevir"): içerik yazılırken bekleme
 * kartında hazırlığın kayıtlı tekrar soruları oynar. Model yok, kredi yok; not sunucuda, takvim yalnız günü gelen
 * soruda ilerler. Bekleme kısaysa hiçbir istek atılmaz; kayıtlı soru yoksa kart ısıtma kartlarıyla kalır.
 */

const PREP = "22222222-2222-4222-8222-222222222222";
const USER = "11111111-1111-4111-8111-111111111111";

const served = (id: string, prompt: string): ServedReviewItem => ({
  id,
  mode: "choice",
  prompt,
  options: ["Argon", "Karbondioksit", "Azot"],
  multi: false,
  topicLabel: "Atmosfer",
  sourceLabel: "Test sorusu",
  reasonLabel: null,
});

const outcome = (correct: boolean) => ({
  ok: true,
  correct,
  mode: "choice",
  correctAnswers: ["Karbondioksit"],
  explanation: "CO₂ ısıyı tutar.",
  step: 0,
  dueOn: "2026-12-06",
  status: "active",
  line: correct ? "Doğru." : "Yanlış.",
  remaining: 2,
});

type Call = { url: string; method: string; body: Record<string, unknown> | null };
function stubFetch(handler: (call: Call) => { status: number; body: unknown } | "throw") {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const call: Call = { url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null };
      calls.push(call);
      const result = handler(call);
      if (result === "throw") throw new Error("offline");
      return new Response(JSON.stringify(result.body), { status: result.status });
    }),
  );
  return calls;
}

const flush = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("bekleme oyunu: ekran", () => {
  it("bekleme kısaysa hiçbir istek atılmaz ve hiçbir şey çizilmez", async () => {
    const calls = stubFetch(() => ({ status: 200, body: { items: [served("a", "Hangisi sera gazı?")] } }));
    const { container, unmount } = render(<WaitReviewGame prepId={PREP} />);
    await flush(WAIT_REVIEW_DELAY_MS - 1);
    expect(calls).toHaveLength(0);
    expect(container.textContent).toBe("");
    unmount();
    await flush(WAIT_REVIEW_DELAY_MS * 2);
    expect(calls).toHaveLength(0);
  });

  it("3 sn sonra bu hazırlığın sorularını ister, en çok üçünü çizer ve cevabı practice ile gönderir", async () => {
    const items = [served("a", "Hangisi sera gazı?"), served("b", "İkinci soru"), served("c", "Üçüncü soru"), served("d", "Dördüncü soru")];
    const calls = stubFetch((call) =>
      call.method === "GET" ? { status: 200, body: { items } } : { status: 200, body: outcome(true) },
    );
    const shown = vi.fn();
    render(<WaitReviewGame prepId={PREP} onShown={shown} />);
    await flush(WAIT_REVIEW_DELAY_MS);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(`/api/learning/exam-prep/review?prepId=${PREP}&limit=${WAIT_REVIEW_COUNT}`);

    expect(screen.getByText(WAIT_REVIEW_COPY.title)).toBeTruthy();
    expect(screen.getByText("Hangisi sera gazı?")).toBeTruthy();
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect(shown).toHaveBeenLastCalledWith(true);
    // Sayfa başlıkları (h1) kartın başlığına bırakıldı; oyunun kendi başlığı alt düzeyde.
    expect(document.querySelectorAll("h1")).toHaveLength(0);

    fireEvent.click(screen.getByRole("radio", { name: /Karbondioksit/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
      await vi.advanceTimersByTimeAsync(0);
    });
    const post = calls.find((call) => call.method === "POST")!;
    expect(post.url).toBe("/api/learning/exam-prep/review");
    expect(post.body).toMatchObject({ prepId: PREP, itemId: "a", pick: "Karbondioksit", practice: true });
    expect(screen.getByText("Doğru.")).toBeTruthy();
  });

  it("üç soru bitince tek satırlık özet kalır; kapatma bağlantısı ve sayfa yenilemesi yok", async () => {
    const items = [served("a", "Bir"), served("b", "İki")];
    stubFetch((call) => (call.method === "GET" ? { status: 200, body: { items } } : { status: 200, body: outcome(true) }));
    const { container } = render(<WaitReviewGame prepId={PREP} />);
    await flush(WAIT_REVIEW_DELAY_MS);
    expect(container.querySelector(".cp-review-close")).toBeNull();
    for (let i = 0; i < 2; i += 1) {
      fireEvent.click(screen.getAllByRole("radio")[1]!);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Kontrol et" }));
        await vi.advanceTimersByTimeAsync(0);
      });
      fireEvent.click(screen.getByRole("button", { name: i === 1 ? "Bitir" : "Sıradaki" }));
    }
    expect(screen.getByText(`${WAIT_REVIEW_COPY.done} · 2 sorudan 2 doğru`)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("kayıtlı soru yoksa, istek düşerse ya da sunucu hata verirse hiçbir şey çizilmez", async () => {
    for (const reply of [{ status: 200, body: { items: [] } }, { status: 503, body: {} }, "throw"] as const) {
      const calls = stubFetch(() => reply);
      const shown = vi.fn();
      const { container, unmount } = render(<WaitReviewGame prepId={PREP} onShown={shown} />);
      await flush(WAIT_REVIEW_DELAY_MS);
      expect(calls).toHaveLength(1);
      expect(container.textContent).toBe("");
      expect(shown).not.toHaveBeenCalledWith(true);
      unmount();
    }
  });
});

describe("bekleme oyunu: bekleme kartına bağlanışı", () => {
  it("hazırlık verilmeyen bekleme (Stüdyo) hiçbir istek atmaz", async () => {
    const calls = stubFetch(() => ({ status: 200, body: { items: [served("a", "Soru")] } }));
    render(<GenerationWaitCard title="Hazırlanıyor" />);
    await flush(WAIT_REVIEW_DELAY_MS * 3);
    expect(calls).toHaveLength(0);
  });

  it("oyun görününce ısıtma kartları kapanır; öğrenci yeniden açabilir", async () => {
    stubFetch(() => ({ status: 200, body: { items: [served("a", "Hangisi sera gazı?")] } }));
    render(<NodeGenerationProgress title="Dersin hazırlanıyor…" kind="lesson" reviewPrepId={PREP} />);
    const toggle = () => screen.getByRole("button", { name: /Hızlı Zihin Isıtma/ });
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    await flush(WAIT_REVIEW_DELAY_MS);
    expect(screen.getByText("Hangisi sera gazı?")).toBeTruthy();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
  });

  it("hata ekranında oyun yok", async () => {
    const calls = stubFetch(() => ({ status: 200, body: { items: [served("a", "Soru")] } }));
    render(<NodeGenerationProgress title="Dersin hazırlanıyor…" kind="lesson" reviewPrepId={PREP} failed="Hazırlanamadı" />);
    await flush(WAIT_REVIEW_DELAY_MS * 2);
    expect(calls).toHaveLength(0);
  });
});

/* ---------- Sunucu: kayıtlı soruların seçimi ---------- */

type Row = Record<string, unknown>;

function fakeService(tables: Record<string, Row[]>, options: { throwOnRead?: boolean } = {}) {
  const from = (name: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let max = Infinity;
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, value: unknown) => {
        filters.push((row) => row[col] === value);
        return builder;
      },
      lte: (col: string, value: string) => {
        filters.push((row) => String(row[col]) <= value);
        return builder;
      },
      order: () => builder,
      limit: (count: number) => {
        max = count;
        return builder;
      },
      then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
        Promise.resolve()
          .then(() => {
            if (options.throwOnRead) throw new Error("db down");
            const data = (tables[name] ?? []).filter((row) => filters.every((filter) => filter(row))).slice(0, max);
            return { data, error: null };
          })
          .then(resolve, reject),
    };
    return builder;
  };
  return { from } as unknown as SupabaseClient;
}

const choice = (prompt: string) => ({
  mode: "choice",
  prompt,
  options: ["Azot", "Karbondioksit", "Argon"],
  correct: ["Karbondioksit"],
  multi: false,
  explanation: "CO₂ ısıyı tutar.",
});

const row = (id: string, prompt: string, overrides: Row = {}): Row => ({
  id,
  user_id: USER,
  exam_prep_id: PREP,
  topic_label: "Atmosfer",
  source_kind: "quiz",
  source_ref: `a:quiz:${id}`,
  reason: "miss",
  item: choice(prompt),
  interval_step: 0,
  due_on: "2026-12-05",
  status: "active",
  ask_count: 0,
  lapse_count: 0,
  ...overrides,
});

// 5 Aralık 2026 öğlen, İstanbul.
const NOW = new Date("2026-12-05T09:00:00Z");
const ask = (service: SupabaseClient, extra: Partial<Parameters<typeof loadWaitReviewItems>[1]> = {}) =>
  loadWaitReviewItems(service, { userId: USER, prepId: PREP, examDate: "2027-03-01", limit: 3, now: NOW, ...extra });

describe("bekleme oyunu: sunucu seçimi", () => {
  it("önce günü gelenler, sonra günü gelmemiş kayıtlı sorular; başka hazırlık, başka öğrenci ve bitmiş kayıt yok", async () => {
    const service = fakeService({
      exam_prep_review_items: [
        row("future-1", "Gelecek", { due_on: "2026-12-09" }),
        row("due-1", "Günü gelen 1"),
        row("due-2", "Günü gelen 2", { due_on: "2026-12-04" }),
        row("other-prep", "Başka hazırlık", { exam_prep_id: "99999999-9999-4999-8999-999999999999" }),
        row("other-user", "Başka öğrenci", { user_id: "88888888-8888-4888-8888-888888888888" }),
        row("learned", "Öğrenilmiş", { status: "learned" }),
      ],
    });
    const items = await ask(service);
    const ids = items.map((item) => item.id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids)).toEqual(new Set(["due-1", "due-2", "future-1"]));
    expect(ids.indexOf("future-1")).toBe(2);
    // Doğru cevap tarayıcıya gitmez.
    expect(JSON.stringify(items)).not.toContain("correct");
  });

  it("günü gelen yoksa kayıtlı sorularla doldurur; sayıyı aşmaz ve tekrarlamaz", async () => {
    const rows = [1, 2, 3, 4, 5].map((n) => row(`f-${n}`, `Soru ${n}`, { due_on: `2026-12-1${n}` }));
    const items = await ask(fakeService({ exam_prep_review_items: rows }), { limit: 4 });
    expect(items).toHaveLength(4);
    expect(new Set(items.map((item) => item.id)).size).toBe(4);
  });

  it("sayı üst sınırı aşılmaz; sınav geçtiyse, kayıt yoksa ya da okuma düşerse boş", async () => {
    const rows = Array.from({ length: 9 }, (_, n) => row(`r-${n}`, `Soru ${n}`));
    expect(await ask(fakeService({ exam_prep_review_items: rows }), { limit: 50 })).toHaveLength(WAIT_REVIEW_MAX);
    expect(await ask(fakeService({ exam_prep_review_items: rows }), { examDate: "2026-12-01" })).toEqual([]);
    expect(await ask(fakeService({ exam_prep_review_items: [] }))).toEqual([]);
    expect(await ask(fakeService({ exam_prep_review_items: rows }, { throwOnRead: true }))).toEqual([]);
  });
});
