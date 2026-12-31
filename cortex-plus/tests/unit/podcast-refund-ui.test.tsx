// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrepPodcastSession } from "@/components/parity/prep-podcast-session";

const router = { push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/platform/native-push", () => ({ askPushInContext: vi.fn() }));
vi.mock("@/lib/student/student-shell-context", () => ({ useIsFounder: () => false, useStudentShellAccount: () => ({ draftScope: "podcast" }) }));
vi.mock("@/components/parity/node-generation-progress", () => ({ NodeGenerationProgress: () => null }));
vi.mock("@/components/parity/exam-podcast-player", () => ({ ExamPodcastPlayer: () => null }));
vi.mock("@/components/paywall/credit-gate", () => ({ CreditGate: () => null }));
vi.mock("@/components/parity/podcast-status-steps", () => ({
  PodcastStatusSteps: () => null, usePodcastServerStatus: () => null,
}));
vi.mock("@/lib/learning/running-jobs", () => ({ trackRunningJob: vi.fn(), settleRunningJob: vi.fn(), dropRunningJob: vi.fn() }));
vi.mock("@/lib/learning/path-step-access", () => ({ stepEstimateLabel: () => "" }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("podcast iadesini aynı işte otomatik ve elle sorgular, açık istek olmadan yeni ücretli üretim başlatmaz", async () => {
  vi.useFakeTimers();
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ pending: true }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ job: { status: "failed", settlement: "pending" } }))
    .mockResolvedValueOnce(Response.json({ job: { status: "failed", settlement: "pending" } }))
    .mockResolvedValueOnce(Response.json({ job: { status: "failed", settlement: "refunded" } }));
  vi.stubGlobal("fetch", request);
  await act(async () => {
    render(<PrepPodcastSession prepId="p" topicId="t" topicLabel="Ses" length="ozet" />);
  });
  const id = JSON.parse(request.mock.calls[0][1].body).statusId;
  await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
  const check = () => screen.getByRole("button", { name: "İade durumunu kontrol et" });
  expect(check()).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(request).toHaveBeenCalledTimes(3);
  await act(async () => { fireEvent.click(check()); });
  expect(screen.getByRole("alert").textContent).toContain("Kredin iade edildi");
  expect(screen.getByRole("button", { name: "Yeniden dene" })).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(request).toHaveBeenCalledTimes(4);
  for (const [url, options] of request.mock.calls.slice(1)) {
    expect(url).toBe(`/api/learning/exam-prep/podcast?job=${id}`);
    expect(options.method ?? "GET").toBe("GET");
  }
});

it("başlatma yanıtı kaybolduğunda aynı kimliği sorgular ve tamamlanan bölümü yalnız önbellekten açar", async () => {
  vi.useFakeTimers();
  const request = vi.fn()
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce(Response.json({ job: { status: "done" } }))
    .mockResolvedValueOnce(Response.json({ job: { status: "done" } }))
    .mockResolvedValueOnce(Response.json({ title: "Ses", chapters: [] }));
  vi.stubGlobal("fetch", request);
  await act(async () => {
    render(<PrepPodcastSession prepId="p" topicId="t" topicLabel="Ses" length="ozet" />);
  });
  const id = JSON.parse(request.mock.calls[0][1].body).statusId;
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "İade durumunu kontrol et" })); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
  expect(request).toHaveBeenCalledTimes(4);
  for (const [url, options] of request.mock.calls.slice(1, 3)) {
    expect(url).toBe(`/api/learning/exam-prep/podcast?job=${id}`);
    expect(options.method ?? "GET").toBe("GET");
  }
  expect(JSON.parse(request.mock.calls[3][1].body)).toMatchObject({ cacheOnly: true });
});

it.each(["kayıt eksik", "iş belirsiz"] as const)("%s iken elle tekrar yalnız kayıtlı bölümü arar", async (durum) => {
  vi.useFakeTimers();
  const missing = () => Response.json({ code: "podcast_cache_unavailable" }, { status: 409 });
  const request = vi.fn();
  if (durum === "kayıt eksik") {
    request.mockResolvedValueOnce(Response.json({ pending: true }, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ job: { status: "done" } }))
      .mockResolvedValueOnce(missing());
  } else {
    request.mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(Response.json({ job: null }));
  }
  request.mockImplementation(async () => missing());
  vi.stubGlobal("fetch", request);
  await act(async () => { render(<PrepPodcastSession prepId="p" topicId="t" topicLabel="Ses" length="ozet" />); });
  if (durum === "kayıt eksik") {
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
  } else {
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "İade durumunu kontrol et" })); });
  }
  const previous = request.mock.calls.length;
  for (let i = 1; i <= 2; i++) {
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Yeniden dene" })); });
    expect(request).toHaveBeenCalledTimes(previous + i);
    const sent = JSON.parse(request.mock.calls.at(-1)![1].body);
    expect(sent).toMatchObject({ cacheOnly: true, prepId: "p", topicId: "t", length: "ozet" });
    expect(sent.background).toBeUndefined();
    expect(screen.getByRole("alert").textContent).toContain("Kayıtlı bölüm");
  }
});

it("doğrulanamayan hazırlık teslimi yeni ücretli iş yerine yalnız kayıt kontrolüne döner", async () => {
  const request = vi.fn().mockImplementation(async () =>
    Response.json({ code: "podcast_delivery_unconfirmed", settlement: "pending" }, { status: 409 }));
  vi.stubGlobal("fetch", request);
  await act(async () => { render(<PrepPodcastSession prepId="p" topicId="t" topicLabel="Ses" length="ozet" />); });
  expect(screen.getByRole("alert").textContent).toContain("teslimi doğrulanamadı");
  expect(screen.getByRole("link", { name: "Kredi hareketleri" }).getAttribute("href")).toBe("/krediler");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Yeniden dene" })); });
  expect(request).toHaveBeenCalledTimes(2);
  expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({ cacheOnly: true });
  expect(JSON.parse(request.mock.calls[1][1].body)).not.toHaveProperty("background");
});
