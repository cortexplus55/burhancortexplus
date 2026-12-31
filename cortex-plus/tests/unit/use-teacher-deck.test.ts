// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useTeacherDeck } from "@/lib/tutor/use-teacher-deck";

const input = {
  message: "Doğru yanlış olarak bu konudan bana 5 tane kart oluştur",
  operationId: "13216ce2-f08b-434f-ade8-bf66e6283b75",
  history: [{ role: "user" as const, text: "Fotosentez nedir?" }],
};
const resultDeck = {
  kind: "true_false", setId: "s", topic: "Fotosentez", credits: 3,
  cards: Array.from({ length: 5 }, (_, i) => ({ front: "Soru " + i, back: "Yanıt " + i, correct: i % 2 === 0 })),
};
const ok = (body = resultDeck) => ({ ok: true, json: async () => body });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("bekleyen ilk isteği korur, ikinciyi bildirir, kapalı seti tekrar çağrı yapmadan açar", async () => {
  let finish!: (value: ReturnType<typeof ok>) => void;
  const fetch = vi.fn(() => new Promise<ReturnType<typeof ok>>((done) => { finish = done; }));
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useTeacherDeck());
  let first!: Promise<unknown>;
  act(() => { first = result.current.start(input); });
  expect(result.current.state?.status).toBe("loading");
  await act(async () => { await result.current.start({ ...input, operationId: "another" }); });
  expect(result.current.busyNotice).toBe(true);
  await act(async () => { finish(ok()); await first; });
  expect(result.current.state).toEqual({ status: "ready", deck: resultDeck });
  act(() => { result.current.dismiss?.(); });
  expect(result.current.state).toBeNull();
  await act(async () => { await result.current.start(input); });
  expect(result.current.state?.status).toBe("ready");
  expect(fetch).toHaveBeenCalledOnce();
});

it("konu yoksa üretmez, kısa seti reddeder, ağ kopunca aynı kimlik ve içerik ile dener", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(ok({ ...resultDeck, cards: resultDeck.cards.slice(0, 4) }))
    .mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(ok());
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useTeacherDeck());
  await act(async () => { await result.current.start({ ...input, history: [] }); });
  expect(fetch).not.toHaveBeenCalled();
  await act(async () => { await result.current.start(input); });
  expect(result.current.state?.status).toBe("error");
  await act(async () => { result.current.retry?.(); });
  expect(result.current.state?.status).toBe("error");
  await act(async () => { result.current.retry?.(); });
  expect(result.current.state?.status).toBe("ready");
  expect(fetch.mock.calls.map((args) => JSON.parse(args[1].body))).toEqual([input, input, input]);
});

it("yeni sohbet açıldığında önceki sonucun gelmesi ekranı değiştirmez", async () => {
  let finish!: (value: ReturnType<typeof ok>) => void;
  vi.stubGlobal("fetch", () => new Promise<ReturnType<typeof ok>>((resolve) => { finish = resolve; }));
  const { result } = renderHook(() => useTeacherDeck());
  let first!: Promise<unknown>;
  act(() => { first = result.current.start(input); });
  act(() => { result.current.reset(); });
  await act(async () => { finish(ok()); await first; });
  expect(result.current.state).toBeNull();
  expect(result.current.retry).toBeUndefined();
});

it("PDF komutu belge kimliği olmadan geçmişe düşmez, belgeyle tek set teslim eder", async () => {
  const fetch = vi.fn().mockResolvedValue(ok({ ...resultDeck, kind: "flashcards" }));
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useTeacherDeck());
  const command = { ...input, message: "Bu PDF’den 5 kart hazırla" };
  await act(async () => { await result.current.start(command); });
  expect(fetch).not.toHaveBeenCalled();
  const fromPdf = { ...command, history: [], documentId: "535a5261-5476-4cf7-8493-7049deea3bb3" };
  await act(async () => { await result.current.start(fromPdf); });
  expect(result.current.state?.status).toBe("ready");
  await act(async () => { await result.current.start(fromPdf); });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual(fromPdf);
});

it("fiyat değiştiğinde eski onayla yeniden denetmez ve yeni onay ister", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ code: "price_changed" }, { status: 409 }));
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useTeacherDeck());
  await act(async () => { await result.current.start({ ...input, approvedCredits: 2 }); });
  expect(result.current.state).toMatchObject({ status: "error", message: expect.stringContaining("ücreti değişti") });
  expect(result.current.retry).toBeUndefined();
  expect(fetch).toHaveBeenCalledOnce();
});
