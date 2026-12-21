import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
  Uygulamanın widget eşitlemesi (L-6, 11 Aralık 2026): yalnız uygulamada ve eklenti yöntemi varsa; 401'de yerel veri
  silinir; dakikada bir (zorlanan istek hariç); etkinlik sürerken gelen zorlama bir kez daha okutur. Hiç atmaz.
*/

const state = {
  native: true,
  hasMethod: true,
  device: null as null | { setWidgetData: ReturnType<typeof vi.fn>; clearWidgetData: ReturnType<typeof vi.fn> },
};

vi.mock("@/lib/platform/native", () => ({ isNativeApp: () => state.native }));
vi.mock("@/lib/platform/native-device", () => ({
  nativePluginHasMethod: () => state.hasMethod,
  cortexDevice: async () => state.device,
}));

const PAYLOAD = {
  v: 1,
  prepId: "11111111-1111-4111-8111-111111111111",
  prepTitle: "Fizik",
  examDate: "2026-12-20",
  streak: 2,
  lastActiveDay: "2026-12-11",
  nextStepTitle: "Kuvvet",
  nextStepMeta: "Ders · 20 dk",
  weekDots: [false, false, false, false, true, false, false],
  weekStart: "2026-12-07",
};

function respond(status: number, body: unknown = PAYLOAD) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("widget eşitlemesi", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    state.native = true;
    state.hasMethod = true;
    state.device = { setWidgetData: vi.fn(async () => ({ saved: true })), clearWidgetData: vi.fn(async () => undefined) };
    fetchMock = vi.fn(async () => respond(200));
    vi.stubGlobal("fetch", fetchMock);
    const { resetWidgetSyncForTests } = await import("@/lib/platform/native-widget");
    resetWidgetSyncForTests();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("web'de ve eklentiyi taşımayan sürümde hiçbir şey yapmaz", async () => {
    const { syncWidget, clearWidget } = await import("@/lib/platform/native-widget");
    state.native = false;
    await syncWidget({ force: true });
    state.native = true;
    state.hasMethod = false;
    await syncWidget({ force: true });
    await clearWidget();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.device?.clearWidgetData).not.toHaveBeenCalled();
  });

  it("veriyi okur ve şekle sokarak yazar", async () => {
    const { syncWidget } = await import("@/lib/platform/native-widget");
    await syncWidget({ force: true, now: 1_000 });
    expect(fetchMock).toHaveBeenCalledWith("/api/app/widget", { cache: "no-store", credentials: "same-origin" });
    expect(state.device?.setWidgetData).toHaveBeenCalledWith(expect.objectContaining({ prepTitle: "Fizik", streak: 2 }));
  });

  it("çıkıştan sonra biten istek eski öğrenci bilgisini geri yazamaz", async () => {
    const { syncWidget, clearWidget } = await import("@/lib/platform/native-widget");
    let finish!: (response: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
    const started = syncWidget({ force: true });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await clearWidget();
    finish(respond(200, PAYLOAD));
    await started;
    expect(state.device?.setWidgetData).not.toHaveBeenCalled();
  });

  it("oturum düştüyse (401) yerel veri silinir", async () => {
    fetchMock.mockResolvedValueOnce(respond(401, { error: "unauthorized" }));
    const { syncWidget } = await import("@/lib/platform/native-widget");
    await syncWidget({ force: true });
    expect(state.device?.clearWidgetData).toHaveBeenCalledTimes(1);
    expect(state.device?.setWidgetData).not.toHaveBeenCalled();
  });

  it("dakikada bir; zorlanan istek beklemez; sunucu hatası ve ağ kopması atmaz", async () => {
    const { syncWidget } = await import("@/lib/platform/native-widget");
    await syncWidget({ now: 1_000_000 });
    await syncWidget({ now: 1_030_000 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await syncWidget({ now: 1_070_000 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await syncWidget({ force: true, now: 1_071_000 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    fetchMock.mockResolvedValueOnce(respond(500, {}));
    await expect(syncWidget({ force: true, now: 1_072_000 })).resolves.toBeUndefined();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await expect(syncWidget({ force: true, now: 1_073_000 })).resolves.toBeUndefined();
  });

  it("eşitleme sürerken etkinlik biterse bir kez daha okunur", async () => {
    let release: (value: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (release = resolve)));
    const { syncWidget } = await import("@/lib/platform/native-widget");
    const first = syncWidget({ force: true, now: 1 });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    void syncWidget({ force: true, now: 2 });
    void syncWidget({ force: true, now: 3 });
    release(respond(200));
    await first;
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(state.device?.setWidgetData).toHaveBeenCalledTimes(2));
  });

  it("çıkış yerel veriyi siler", async () => {
    const { clearWidget } = await import("@/lib/platform/native-widget");
    await clearWidget();
    expect(state.device?.clearWidgetData).toHaveBeenCalledTimes(1);
  });
});
