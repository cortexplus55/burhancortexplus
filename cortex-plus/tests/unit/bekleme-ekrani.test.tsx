// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

/*
  Yol adımının bekleme ekranı (10 Aralık 2026, T-2). Aşamalar zamanla ilerleyen tahmin değil, üretim hattının gerçek
  olayları: 0 istek geldi, 1 yazım başladı, 2 ilk ekran açılıyor. Ekran `/api/learning/exam-prep/wait-stage`'i yoklar;
  kayıt değişmedikçe aşama da değişmez.
*/

vi.mock("@/lib/api/guards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/guards")>()),
  withUser: async (request: Request) => ({
    ok: true,
    ctx: { userId: request.headers.get("x-user") ?? "u1", service: null },
  }),
}));

import { NodeGenerationProgress, NODE_STAGE_POLL_MS } from "@/components/parity/node-generation-progress";
import { waitHeading, waitKicker, waitRefundLine, waitStages, waitSubline, waitReviewCount, WAIT_REVIEW_KICKER } from "@/lib/learning/node-stage-copy";
import { readNodeStage, resetNodeStagesForTests, writeNodeStage } from "@/lib/learning/node-stage";
import { GET } from "@/app/api/learning/exam-prep/wait-stage/route";
import { CREDIT_COSTS } from "@/lib/credits/config";

const NODE = "33333333-3333-4333-8333-333333333333";

beforeEach(() => resetNodeStagesForTests());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("metinler (saf)", () => {
  it("başlık türe göre ve ikinci kelime vurgulu; üst satır türün bedelini tarifeden yazar", () => {
    expect(waitHeading("lesson")).toEqual({ lead: "Dersin", emphasis: "hazırlanıyor." });
    expect(waitHeading("quiz")).toEqual({ lead: "Testin", emphasis: "hazırlanıyor." });
    expect(waitHeading("flashcards").lead).toBe("Kartların");
    expect(waitHeading("podcast").lead).toBe("Podcast'in");
    expect(waitHeading(null).lead).toBe("İçeriğin");
    expect(waitKicker("lesson")).toBe(`DERS · ${CREDIT_COSTS.lesson} KREDİ`);
    expect(waitKicker("quiz")).toBe("KONU TESTİ · 4 KREDİ");
    expect(waitKicker("unknown")).toBeNull();
  });
  it("alt satır: notun sayfa sayısı, belgesizde hazır müfredat; bilinmiyorsa yalnız adım", () => {
    expect(waitSubline("Hücre bölünmesi", { pages: 12, documentFree: false })).toBe("Hücre bölünmesi · notunun 12 sayfasından");
    expect(waitSubline("Hücre bölünmesi", { pages: null, documentFree: true })).toBe("Hücre bölünmesi · hazır müfredattan");
    expect(waitSubline("Hücre bölünmesi", null)).toBe("Hücre bölünmesi");
    expect(waitSubline(null, { pages: 0, documentFree: false })).toBeNull();
  });
  it("üç aşama, iade satırı ve oyunun başlığı", () => {
    expect(waitStages("lesson", false)).toEqual(["Notun okunuyor", "Öğretmen dersi yazıyor", "İlk ekran açılıyor"]);
    expect(waitStages("lesson", true)[0]).toBe("Hazır müfredat açılıyor");
    expect(waitStages("quiz", false)).toEqual(["Notun okunuyor", "Sorular yazılıyor", "Son kontrol yapılıyor"]);
    expect(waitRefundLine("lesson")).toBe("Ders açılmazsa kredin kendiliğinden iade edilir.");
    expect(WAIT_REVIEW_KICKER).toBe("BEKLERKEN · DÜNKÜ TEKRARIN");
    expect(waitReviewCount(0, 3)).toBe("1 / 3");
    expect(waitReviewCount(5, 3)).toBe("3 / 3");
  });
});

describe("aşama kaydı", () => {
  it("yalnız ileri gider; yeni açılış (0) sıfırlar; kullanıcı + düğüm anahtarlı", async () => {
    await writeNodeStage("u1", NODE, { stage: 2, pages: 12, documentFree: false });
    await writeNodeStage("u1", NODE, { stage: 1, pages: null, documentFree: false });
    expect(await readNodeStage("u1", NODE)).toMatchObject({ stage: 2, pages: 12 });
    await writeNodeStage("u1", NODE, { stage: 0, pages: null, documentFree: false });
    expect(await readNodeStage("u1", NODE)).toMatchObject({ stage: 0 });
    expect(await readNodeStage("u2", NODE)).toBeNull();
  });

  it("uç yalnız kendi kaydını okur; geçersiz kimlik 400", async () => {
    await writeNodeStage("u1", NODE, { stage: 1, pages: 7, documentFree: false });
    const mine = await GET(new Request(`https://x.test/api/learning/exam-prep/wait-stage?nodeId=${NODE}`, { headers: { "x-user": "u1" } }));
    expect(await mine.json()).toEqual({ stage: 1, pages: 7, documentFree: false });
    expect(mine.headers.get("Cache-Control")).toBe("no-store");
    const other = await GET(new Request(`https://x.test/api/learning/exam-prep/wait-stage?nodeId=${NODE}`, { headers: { "x-user": "u2" } }));
    expect(await other.json()).toEqual({ stage: null });
    const bad = await GET(new Request("https://x.test/api/learning/exam-prep/wait-stage?nodeId=x"));
    expect(bad.status).toBe(400);
  });
});

describe("ekran", () => {
  function stubStage(stage: { current: number | null }) {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/wait-stage")) return new Response(JSON.stringify(stage.current == null ? { stage: null } : { stage: stage.current, pages: 12, documentFree: false }));
      return new Response(JSON.stringify({ items: [] }));
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }
  const states = () => [...document.querySelectorAll<HTMLElement>(".gw-node-stage")].map((item) => item.dataset.state);

  it("aşamalar kayıttan ilerler; kayıt değişmedikçe zaman geçse de aynı kalır", async () => {
    vi.useFakeTimers();
    const stage = { current: 1 as number | null };
    stubStage(stage);
    render(<NodeGenerationProgress kind="lesson" nodeId={NODE} stepName="Hücre bölünmesi" topic="Atmosfer" onClose={() => undefined} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByRole("heading", { level: 1, name: "Dersin hazırlanıyor." })).toBeTruthy();
    expect(screen.getByText(`DERS · ${CREDIT_COSTS.lesson} KREDİ`)).toBeTruthy();
    expect(screen.getByText("Hücre bölünmesi · notunun 12 sayfasından")).toBeTruthy();
    expect(screen.getByText("Ders açılmazsa kredin kendiliğinden iade edilir.")).toBeTruthy();
    expect(states()).toEqual(["done", "active", "pending"]);
    expect(screen.getByRole("button", { name: "Kapat" })).toBeTruthy();
    // 30 sn geçer, kayıt değişmez: aşama da değişmez (sahte ilerleme yok).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(states()).toEqual(["done", "active", "pending"]);
    stage.current = 2;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NODE_STAGE_POLL_MS + 10);
    });
    expect(states()).toEqual(["done", "done", "active"]);
  });

  it("kayıt yokken ilk aşamada; düğüm kimliği yoksa bugünkü (Stüdyo) kartı", async () => {
    vi.useFakeTimers();
    const fetch = stubStage({ current: null });
    render(<NodeGenerationProgress kind="lesson" nodeId={NODE} onClose={() => undefined} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(states()).toEqual(["active", "pending", "pending"]);
    cleanup();
    fetch.mockClear();
    const { container } = render(<NodeGenerationProgress kind="lesson" onClose={() => undefined} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NODE_STAGE_POLL_MS * 2);
    });
    expect(container.querySelector("[data-node-wait]")).toBeNull();
    expect(fetch.mock.calls.some(([input]) => String(input).includes("/wait-stage"))).toBe(false);
  });
});
