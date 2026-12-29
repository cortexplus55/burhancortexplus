// @vitest-environment jsdom
import { DEFAULT_VOICE_PREFS, writeVoicePrefs } from "@/lib/tutor/realtime/voice-prefs";
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeVoiceBar, STATUS_TEXT, CREDIT_INVITE_TITLE } from "@/components/chat/realtime/realtime-voice-bar";
import { LOW_CREDIT_WARNING, REFUSAL_MESSAGE } from "@/lib/tutor/realtime/config";
import { MIC_DENIED_MESSAGE, MIC_MISSING_MESSAGE } from "@/lib/tutor/realtime/use-realtime-tutor";
import { makeVoiceClient, speechReply } from "./helpers/voice-client";
import * as device from "@/lib/platform/native-device";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/*
  İstemci tarafı: kanca ve ses çubuğu (4 Aralık 2026'dan beri yazı tabanlı ses motoru). Uçlar ve çalıcı sahte
  (`helpers/voice-client.ts`); söz yakalayıcıya söz elle bildirilir. Motorun parça testleri
  `sesli-ogretmen-yazi-motoru-istemci.test.ts`'te; gerçek tarayıcıda e2e `canli-ses.spec.ts`.
*/

/* ---------------------------------------------------------------- kanca ve çubuk (yazı tabanlı ses motoru; sahte uçlar) */

async function flush(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("ses çubuğu", () => {
  beforeEach(() => {
    writeVoicePrefs({ ...DEFAULT_VOICE_PREFS, pushToTalk: false });
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("Konuş tek başına oturum açmaz, hediye onayı iki tıklamada bile tek istektir", async () => {
    const view = makeVoiceClient();
    const ended = vi.fn();
    const { rerender } = render(<RealtimeVoiceBar confirmStart gift onEnded={ended} onTranscript={vi.fn()} deps={view.deps} />);
    await flush(50);
    expect(screen.getByText("İlk 2 dakika hediye")).toBeTruthy();
    rerender(<RealtimeVoiceBar confirmStart gift fullscreen onEnded={ended} onTranscript={vi.fn()} deps={view.deps} />);
    expect(view.deps.getUserMedia).not.toHaveBeenCalled();
    expect(view.calls).toHaveLength(0);
    const start = screen.getByRole("button", { name: "Konuşmaya başla" });
    expect(start.hasAttribute("disabled")).toBe(false);
    fireEvent.click(start);
    fireEvent.click(start);
    await flush(100);
    expect(view.deps.getUserMedia).toHaveBeenCalledOnce();
    expect(view.calls.filter((entry) => entry.body?.gift === true)).toHaveLength(1);
    expect(view.calls.some((entry) => entry.body?.gift === false)).toBe(false);
  });

  it("zayıf ağda aynı sözü yeniler, arka plandan dönünce ikinci bağlantı başlatmaz", async () => {
    const view = makeVoiceClient({ turn: (_req, i) => i === 1 ? "network" : undefined });
    const ended = vi.fn();
    render(<RealtimeVoiceBar onEnded={ended} onTranscript={vi.fn()} deps={view.deps} />);
    await waitFor(() => expect(screen.getByText(STATUS_TEXT.speaking)).toBeTruthy());
    act(() => view.sink.end());
    await flush(80);
    act(() => view.say());
    await flush(900);
    expect(view.turns().map((t) => t.kind)).toEqual(["greeting", "speech", "speech"]);
    act(() => view.sink.end());
    await flush(50);
    act(() => window.dispatchEvent(new Event("pagehide")));
    await flush(10);
    act(() => window.dispatchEvent(new Event("pageshow")));
    await flush(10);
    expect(view.track.stop).toHaveBeenCalled();
    expect(ended).toHaveBeenCalledTimes(1);
    expect(view.calls.filter((c) => c.url.endsWith("/connected"))).toHaveLength(1);
    const end = view.calls.filter((c) => c.url.endsWith("/end"));
    expect(end).toHaveLength(1);
    expect((end[0].body?.turns as { role: string }[]).filter((t) => t.role === "user")).toHaveLength(1);
  });

  it("sayfa kapanırken bekleyen mikrofon izni sonra gelse bile oturum başlatmaz", async () => {
    const view = makeVoiceClient();
    let grant!: (mic: MediaStream) => void;
    const mic = new Promise<MediaStream>((resolve) => { grant = resolve; });
    render(<RealtimeVoiceBar onEnded={vi.fn()} onTranscript={vi.fn()} deps={{ ...view.deps, getUserMedia: () => mic }} />);
    act(() => window.dispatchEvent(new Event("pagehide")));
    grant({ getTracks: () => [view.track] } as unknown as MediaStream);
    await flush(10);
    expect(view.track.stop).toHaveBeenCalled();
    expect(view.calls).toHaveLength(0);
  });

  it("bağlanır, selam sesle gelir, sözü cevaplar, dökümü ve kartı iletir, sustur/aç, Durdur konuşmayı gönderir", async () => {
    const view = makeVoiceClient({
      turn: (request) =>
        request.kind === "greeting"
          ? undefined
          : [
              ...speechReply("Pay nedir?", "Pay kesrin üstündeki sayıdır.").slice(0, 3),
              { t: "card", card: { kind: "concept", title: "Pay", body: "Kesrin üstündeki sayı." } },
              ...speechReply("Pay nedir?", "Pay kesrin üstündeki sayıdır.").slice(3),
            ],
    });
    const onTranscript = vi.fn();
    const onBoardCard = vi.fn();
    const onEnded = vi.fn();
    render(
      <RealtimeVoiceBar
        conversationId="c-1"
        prepId="p-1"
        onTranscript={onTranscript}
        onBoardCard={onBoardCard}
        onEnded={onEnded}
        deps={view.deps}
      />,
    );
    expect(await screen.findByText(STATUS_TEXT.connecting)).toBeTruthy();
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(true));
    // Açılış SDP'siz; ilk dakika oturum hazır olunca (/connected) düşer.
    expect(view.calls[0]).toMatchObject({ url: "/api/tutor/realtime-session", body: { conversationId: "c-1", prepId: "p-1" } });
    expect(view.calls[0]!.body).not.toHaveProperty("sdp");
    expect(view.calls.find((call) => call.url.endsWith("/connected"))!.body).toEqual({ sessionId: "s-1" });
    // Öğretmen selamlar (tur ucu, kind=greeting); ses çalınca söz kelime kelime açılır.
    await waitFor(() => expect(view.turns()[0]).toMatchObject({ kind: "greeting" }));
    await waitFor(() => expect(screen.getByText(STATUS_TEXT.speaking)).toBeTruthy());
    act(() => view.sink.end());
    await flush(50);
    expect(onTranscript).toHaveBeenCalledWith(expect.objectContaining({ role: "assistant", text: "Merhaba! Ne sormak istersin?", final: true }));
    await waitFor(() => expect(screen.getByText(STATUS_TEXT.listening)).toBeTruthy());

    act(() => view.say());
    await waitFor(() => expect(view.turns()[1]).toMatchObject({ kind: "speech", audio: 1 }));
    await waitFor(() => expect(onTranscript).toHaveBeenCalledWith(expect.objectContaining({ role: "user", text: "Pay nedir?", final: true })));
    await waitFor(() => expect(onBoardCard).toHaveBeenCalledWith({ id: "card_1", kind: "concept", title: "Pay", body: "Kesrin üstündeki sayı." }));
    await waitFor(() => expect(screen.getByText(STATUS_TEXT.speaking)).toBeTruthy());
    act(() => view.sink.end());
    await flush(50);
    expect(onTranscript).toHaveBeenCalledWith(expect.objectContaining({ role: "assistant", text: "Pay kesrin üstündeki sayıdır.", final: true }));
    await waitFor(() => expect(screen.getByText(STATUS_TEXT.listening)).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Mikrofonu kapat" }));
    expect(view.track.enabled).toBe(false);
    expect(screen.getByRole("button", { name: "Mikrofonu aç" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Mikrofonu aç" }));
    expect(view.track.enabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Dersi bitir" }));
    await waitFor(() => expect(onEnded).toHaveBeenCalledWith({ conversationId: "conv-9", seconds: expect.any(Number), reason: "user" }));
    const end = view.calls.find((call) => call.url.endsWith("/end"))!;
    expect(end.body).toMatchObject({
      sessionId: "s-1",
      reason: "user",
      connected: true,
      turns: [
        { role: "assistant", text: "Merhaba! Ne sormak istersin?" },
        { role: "user", text: "Pay nedir?" },
        { role: "assistant", text: "Pay kesrin üstündeki sayıdır." },
      ],
      cards: [{ kind: "concept", title: "Pay", afterTurn: 2 }],
    });
    expect(view.capture().closed).toBe(true);
    expect(view.track.stop).toHaveBeenCalled();
    expect(screen.getByText(STATUS_TEXT.ended)).toBeTruthy();
  });

  it("bağlantı bildirimi ulaşmazsa (4 deneme) görüşme temizce biter: söz işlenmez, /end bağlantısız, /tick yok (0 Kredi)", async () => {
    const view = makeVoiceClient({ connected: { ok: false, code: "busy", message: "x" }, connectedStatus: 503 });
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    await waitFor(() => expect(view.captures.length).toBe(1));
    // Bildirim kabul edilmeden gelen söz tur ucuna gitmez.
    act(() => view.say());
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/end"))).toBe(true));
    expect(view.calls.filter((call) => call.url.endsWith("/connected"))).toHaveLength(4);
    expect(view.turns()).toHaveLength(0);
    expect(view.calls.find((call) => call.url.endsWith("/end"))!.body).toMatchObject({ connected: false, reason: "error" });
    expect(view.calls.some((call) => call.url.endsWith("/tick"))).toBe(false);
  });

  it("dakika bağlantıdan sayılır: 60. saniyede /tick ile sonraki dakika", async () => {
    // Gerçek zamanla ilerleme, yoğun çalışanlarda bekleme süresini dakikaya ekler.
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const view = makeVoiceClient();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    await flush();
    expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(true);
    // Öğrenci konuşurken dakikalar geçer (sessizlik sayacı işlemez).
    act(() => view.capture().callbacks.onSpeechStart(view.clock.now));
    view.clock.now = 59_999;
    await flush(59_999);
    expect(view.calls.some((call) => call.url.endsWith("/tick"))).toBe(false);
    view.clock.now = 60_000;
    await flush(1);
    expect(view.calls.filter((call) => call.url.endsWith("/tick"))).toHaveLength(1);
    expect(view.calls.find((call) => call.url.endsWith("/tick"))!.body).toMatchObject({ sessionId: "s-1", minute: 2 });
  });

  it("bakiye sonraki dakikaya yetmiyor: son 15 sn'de nazik uyarı; dakika bitince temiz kapanış ve kredi daveti", async () => {
    const view = makeVoiceClient({
      connected: { ok: true, minute: 1, paidSeconds: 60, balance: 10, nextAffordable: false },
      tick: { ok: false, code: "INSUFFICIENT_CREDITS", message: "x", required: 15, available: 10, deficit: 5 },
      tickStatus: 402,
    });
    const onEnded = vi.fn();
    const onUpgrade = vi.fn();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={onEnded} onUpgrade={onUpgrade} deps={view.deps} />);
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(true));
    act(() => view.capture().callbacks.onSpeechStart(view.clock.now));
    view.clock.now = 44_000;
    await flush(44_000);
    expect(screen.queryByText(LOW_CREDIT_WARNING)).toBeNull();
    view.clock.now = 45_500;
    await flush(1_500);
    expect(await screen.findByText(LOW_CREDIT_WARNING)).toBeTruthy();
    view.clock.now = 60_000;
    await flush(14_500);
    expect(await screen.findByText(CREDIT_INVITE_TITLE)).toBeTruthy();
    expect(screen.getByText(REFUSAL_MESSAGE.quota)).toBeTruthy();
    await waitFor(() => expect(view.calls.find((call) => call.url.endsWith("/end"))?.body).toMatchObject({ reason: "quota" }));
    fireEvent.click(screen.getByRole("button", { name: "Kredi al" }));
    expect(onUpgrade).toHaveBeenCalled();
    expect(onEnded).toHaveBeenCalledWith(expect.objectContaining({ reason: "quota" }));
  });

  it("açılışta bakiye bir dakikaya yetmiyor (402 INSUFFICIENT_CREDITS): kredi daveti, mikrofon kapanır", async () => {
    const view = makeVoiceClient({
      create: { ok: false, code: "INSUFFICIENT_CREDITS", message: "Canlı sesli öğretmenin bir dakikası 15 Kredi; şu an 9 Kredin var.", required: 15, available: 9, deficit: 6 },
      createStatus: 402,
    });
    const onEnded = vi.fn();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={onEnded} deps={view.deps} />);
    expect(await screen.findByText(CREDIT_INVITE_TITLE)).toBeTruthy();
    expect(screen.getByText(/şu an 9 Kredin var/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kredi al" }).getAttribute("href")).toBe("/pay");
    expect(view.track.stop).toHaveBeenCalled();
    expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(false);
    expect(document.body.textContent).not.toMatch(/Plus'a geç|Plus'ta/);
    fireEvent.click(screen.getByRole("button", { name: "Kapat" }));
    expect(onEnded).toHaveBeenCalledWith(expect.objectContaining({ reason: "credits" }));
  });

  it("K083 · mikrofonu reddedip yazıya dönünce yeniden açılış tekrar izin istemez", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ character: "bilge" })));
    const view = makeVoiceClient({ micError: "NotAllowedError" });
    const write = vi.fn();
    const open = () => render(<RealtimeVoiceBar confirmStart conversationId="ders"
      onContinueWriting={write} onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    const first = open();
    await flush(50);
    expect(view.deps.getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Konuşmaya başla" }));
    await screen.findByText(MIC_DENIED_MESSAGE);
    fireEvent.click(screen.getByRole("button", { name: "Yazıyla devam et" }));
    expect(write).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ conversationId: "ders", seconds: 0 }));
    first.unmount();
    open();
    await flush(300);
    expect(screen.getByRole("button", { name: "Konuşmaya başla" })).toBeTruthy();
    expect(view.deps.getUserMedia).toHaveBeenCalledTimes(1);
    expect(view.calls).toHaveLength(0);
  });

  it("mikrofon izni reddedilirse dostça yol gösterir; oturum açılmaz; yeniden denenebilir", async () => {
    const view = makeVoiceClient({ micError: "NotAllowedError" });
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    expect(await screen.findByText(MIC_DENIED_MESSAGE)).toBeTruthy();
    expect(MIC_DENIED_MESSAGE).toContain("site izinlerinden");
    expect(screen.getByRole("button", { name: /Yeniden dene/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Yazıyla devam et" })).toBeNull();
    expect(view.calls).toHaveLength(0);
  });

  it.each([
    ["android", "Ayarlar > Uygulamalar > Cortex Plus > İzinler"],
    ["ios", "Ayarlar > Gizlilik ve Güvenlik > Mikrofon"],
  ])("%s uygulamasında mikrofon izni için telefon ayarlarını gösterir", async (platform, path) => {
    vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });
    const view = makeVoiceClient({ micError: "NotAllowedError" });
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    const message = await screen.findByText(/^Mikrofon izni verilmedi/);
    expect(message.textContent).toContain(path);
    expect(message.textContent).toContain("Cortex Plus");
    expect(message.textContent).not.toMatch(/adres çubuğu|tarayıcı/i);
    expect(screen.queryByRole("button", { name: "Uygulama ayarlarını aç" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Yeniden dene" }));
    await screen.findByText(/^Mikrofon izni verilmedi/);
    expect(view.deps.getUserMedia).toHaveBeenCalledTimes(2);
    expect(view.calls).toHaveLength(0);
  });

  it.each(["android", "ios"])("%s izin reddinde ayarları yalnız dokunuşla açar, görüşme başlatmaz", async platform => {
    const openAppSettings = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("blocked"));
    const bridge = vi.spyOn(device, "cortexDevice").mockResolvedValue({ openAppSettings } as unknown as device.CortexDevicePlugin);
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => true, getPlatform: () => platform,
      PluginHeaders: [{ name: "CortexDevice", methods: [{ name: "openAppSettings" }] }],
    });
    try {
      const view = makeVoiceClient({ micError: "NotAllowedError" });
      render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} onContinueWriting={vi.fn()} deps={view.deps} />);
      const settings = await screen.findByRole("button", { name: "Uygulama ayarlarını aç" });
      expect(openAppSettings).not.toHaveBeenCalled();
      await act(async () => { fireEvent.click(settings); });
      expect(openAppSettings).toHaveBeenCalledOnce();
      await act(async () => { fireEvent.click(settings); });
      expect(await screen.findByText(/Ayarlar açılamadı/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Yazıyla devam et" })).toBeTruthy();
      expect(view.deps.getUserMedia).toHaveBeenCalledOnce();
      expect(view.calls).toHaveLength(0);
    } finally {
      bridge.mockRestore();
    }
  });

  it("ayar köprüsü yalnız Cortex Plus için kayıtlıdır", () => {
    const java = readFileSync("android/app/src/main/java/app/cortexplus/mobile/CortexDevicePlugin.java", "utf8");
    const swift = readFileSync("ios/App/App/CortexDevicePlugin.swift", "utf8");
    expect(java).toContain("public void openAppSettings(PluginCall call)");
    expect(java).toContain('Uri.fromParts("package", activity.getPackageName(), null)');
    expect(java).toContain("Settings.ACTION_APPLICATION_DETAILS_SETTINGS");
    expect(swift).toContain('CAPPluginMethod(name: "openAppSettings"');
    expect(swift).toContain("UIApplication.openSettingsURLString");
  });

  it.each([
    ["permissionsPolicy", "web"],
    ["featurePolicy", "web"],
    ["permissionsPolicy", "android"],
    ["featurePolicy", "ios"],
  ])("%s mikrofonu engelliyorsa %s izinlerini değiştirmeyi önermez", async (key, platform) => {
    if (platform !== "web") vi.stubGlobal("Capacitor", {
      isNativePlatform: () => true, getPlatform: () => platform,
      PluginHeaders: [{ name: "CortexDevice", methods: [{ name: "openAppSettings" }] }],
    });
    const allowsFeature = vi.fn(() => false);
    Object.defineProperty(document, key, { configurable: true, value: { allowsFeature } });
    try {
      const view = makeVoiceClient({ micError: "NotAllowedError" });
      render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
      const message = await screen.findByText(/Bu sayfanın mikrofon erişimi kapalı/);
      expect(message.textContent).not.toMatch(/Ayarlar|site izinleri/i);
      expect(screen.queryByRole("button", { name: "Uygulama ayarlarını aç" })).toBeNull();
      expect(allowsFeature).toHaveBeenCalledWith("microphone");
      expect(view.calls).toHaveLength(0);
    } finally {
      Reflect.deleteProperty(document, key);
    }
  });

  it("mikrofon kuralını tanımayan tarayıcının false yanıtını sayfa engeli saymaz", async () => {
    const policy = { features: () => ["camera"], allowsFeature: () => false };
    Object.defineProperty(document, "featurePolicy", { configurable: true, value: policy });
    try {
      const view = makeVoiceClient({ micError: "NotAllowedError" });
      render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
      expect(await screen.findByText(MIC_DENIED_MESSAGE)).toBeTruthy();
      expect(view.calls).toHaveLength(0);
    } finally {
      Reflect.deleteProperty(document, "featurePolicy");
    }
  });

  it.each([
    ["NotFoundError", "mic_missing", MIC_MISSING_MESSAGE],
    ["NotSupportedError", "mic_missing", "Bu tarayıcıda mikrofon açılamadı. Başka bir tarayıcıda deneyebilirsin."],
    ["NotAllowedError", "mic_denied", MIC_DENIED_MESSAGE],
  ])("mikrofon hatasından yazıya tek geçişte sesli oturum veya ücret yok · %s", async (micError, reason, message) => {
    const view = makeVoiceClient({ micError });
    const write = vi.fn(), ended = vi.fn(), transcript = vi.fn();
    render(<RealtimeVoiceBar fullscreen gift conversationId="sohbet" onTranscript={transcript}
      onContinueWriting={write} onEnded={ended} deps={view.deps} />);
    const button = await screen.findByRole("button", { name: "Yazıyla devam et" });
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kapat" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Yeniden dene" })).toBeTruthy();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(write).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledWith({ conversationId: "sohbet", seconds: 0, reason });
    expect(ended).not.toHaveBeenCalled();
    expect(transcript).not.toHaveBeenCalled();
    expect(view.deps.getUserMedia).toHaveBeenCalledOnce();
    expect(view.calls).toHaveLength(0);
  });

  it("mikrofon hatasında Kapat, yazıya geçmeyi tetiklemez", async () => {
    const view = makeVoiceClient({ micError: "NotFoundError" });
    const write = vi.fn(), ended = vi.fn();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onContinueWriting={write} onEnded={ended} deps={view.deps} />);
    fireEvent.click(await screen.findByRole("button", { name: "Kapat" }));
    expect(ended).toHaveBeenCalledWith({ conversationId: null, seconds: 0, reason: "mic_missing" });
    expect(write).not.toHaveBeenCalled();
    expect(view.calls).toHaveLength(0);
  });

  it("sesli oturum açılamadığında aynı sohbetten yazıyla devam edilebilir", async () => {
    const view = makeVoiceClient({ create: { ok: false, code: "failed", message: "Bağlantı kurulamadı." }, createStatus: 503 });
    const write = vi.fn(), ended = vi.fn();
    render(<RealtimeVoiceBar fullscreen conversationId="sohbet" onTranscript={vi.fn()}
      onContinueWriting={write} onEnded={ended} deps={view.deps} />);
    const button = await screen.findByRole("button", { name: "Yazıyla devam et" });
    expect(screen.getByRole("button", { name: "Yeniden dene" })).toBeTruthy();
    fireEvent.click(button);
    expect(write).toHaveBeenCalledWith({ conversationId: "sohbet", seconds: 0, reason: "failed" });
    expect(ended).not.toHaveBeenCalled();
    expect(view.track.stop).toHaveBeenCalledOnce();
    expect(view.calls).toHaveLength(1);
  });

  it("tam ekranda Yazı dokunuşuyla aynı anda yazma alanına geçer, yeni oturum açmaz", async () => {
    const view = makeVoiceClient();
    render(<RealtimeVoiceBar fullscreen onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    await waitFor(() => expect(view.turns()).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Yazarak sor" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Yazarak sor" }));
    expect(view.calls.filter(c => c.url.endsWith("/connected"))).toHaveLength(1);
    expect(view.calls.some(c => c.url.endsWith("/end"))).toBe(false);
  });

  it("oturum sunucuda bittiyse (söz 409 session_gone) görüşme kapanır, kaydedilen sohbetten yazıyla devam edilir", async () => {
    const view = makeVoiceClient({
      turn: (request) => (request.kind === "greeting" ? undefined : { status: 409, body: { ok: false, code: "session_gone", message: "x" } }),
    });
    const onEnded = vi.fn(), write = vi.fn();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={onEnded} onContinueWriting={write} deps={view.deps} />);
    await waitFor(() => expect(view.turns()).toHaveLength(1));
    act(() => view.say());
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/end"))).toBe(true));
    expect(view.calls.find((call) => call.url.endsWith("/end"))!.body).toMatchObject({ reason: "watchdog" });
    expect(await screen.findByText(/Bağlantı koptu/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yazıyla devam et" }));
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "conv-9", reason: "watchdog" }));
    expect(view.calls.filter(c => c.url.endsWith("/end"))).toHaveLength(1);
    expect(onEnded).not.toHaveBeenCalled();
  });

  it("dokunma hedefleri ≥ 44 px, Durdur 52 px; hareket azaltmada küre sabit", () => {
    const css = readFileSync("src/styles/realtime-voice.css", "utf8");
    expect(css).toMatch(/\.cx-rv-icon \{[^}]*width: 44px;[^}]*height: 44px;/);
    expect(css).toMatch(/\.cx-rv-stop \{[^}]*width: 52px;[^}]*height: 52px;/);
    expect(css).toMatch(/\.cx-rv-cta \{[^}]*min-height: 44px;/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.cx-rv-orb-core[\s\S]*animation: none !important;/);
    expect(css).toContain("env(safe-area-inset-bottom)");
    expect(css).toContain("dvh");
    expect(css).not.toMatch(/backdrop-filter/);
    const bar = readFileSync("src/components/chat/realtime/realtime-voice-bar.tsx", "utf8");
    expect(bar).toContain("prefers-reduced-motion: reduce");
    expect(bar).toContain('aria-live="polite"');
  });
});
