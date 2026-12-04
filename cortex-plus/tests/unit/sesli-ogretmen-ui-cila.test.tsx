// @vitest-environment jsdom
/**
 * Canlı Sesli Öğretmen ve arayüz cilası (3 Aralık 2026). Sahte WebRTC ve sahte saatle:
 *   1. sesle eşzamanlı söz (metin sesten önce gelir, ekrana ses çaldıkça kelime kelime çıkar);
 *   2. doğal araya girme (öğrenci konuşunca cevap iptal, ses temizlenir, söz o an görünen kelimede donar, okunmamış
 *      kısım ne ekrana ne sohbete gider);
 *   3. Türkçe konuşma tanıma ayarları (mikrofon bayrakları, dil "tr", ses algılama 450 / 1100 / 0,55, ipucu metni);
 *   4. üst bilgi şeridi (geçen süre, kalan süre, durum; kurucuda "Sınırsız") ve geçmişe "Sesli görüşme" etiketi;
 *   5. kapsül odağı, statik yazıda imleç, davet bandı metni.
 * Model, kredi ve canlı API yok. Akıllı otomatik kaydırma `ogretmen-faz11-arayuz.test.tsx` "akıllı otomatik kaydırma"da.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeEngine } from "@/lib/tutor/realtime/engine";
import { SpeechPacer, revealUpTo, NO_AUDIO_FALLBACK_MS } from "@/lib/tutor/realtime/speech-pacer";
import { RealtimeVoiceBar } from "@/components/chat/realtime/realtime-voice-bar";
import { MIC_CONSTRAINTS } from "@/lib/tutor/realtime/use-realtime-tutor";
import { makeVoiceClient, speechReply } from "./helpers/voice-client";
import {
  REALTIME_TRANSCRIBE_LANGUAGE,
  REALTIME_VAD_PREFIX_MS,
  REALTIME_VAD_SILENCE_MS,
  REALTIME_VAD_THRESHOLD,
  REALTIME_MINUTE_CREDITS,
} from "@/lib/tutor/realtime/config";
import { realtimeSessionConfig } from "@/lib/tutor/realtime/openai-call";
import { STT_NUMBER_GUIDE, STT_PROMPT_MAX_CHARS, buildTranscriptionPrompt } from "@/lib/tutor/realtime/stt-prompt";
import { formatElapsed, remainingTalk, remainingTalkLabel, SESSION_BADGE } from "@/lib/tutor/realtime/session-info";
import { conversationTitleFrom, VOICE_CONVERSATION_LABEL } from "@/lib/tutor/realtime/transcript";
import { hydrateCredits, resetCreditStoreForTests } from "@/lib/credits/wallet-store";
import { REWARD_CREDITS } from "@/lib/credits/config";
import { INVITE_STRIP_TEXT } from "@/lib/billing/free-tier-copy";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const read = (path: string) => readFileSync(path, "utf8");

/*
  Her testten sonra çizilen bileşen kaldırılır ve bekleyen React işi ortam kapanmadan boşalır (4 Aralık 2026). "Üst bilgi
  şeridi" testleri ses çubuğunu kaldırmadan bitiyordu; süre sayacı dosya bittikten sonra da çalışıp CI'da (yük altında)
  "window is not defined" yakalanmamış hatasıyla işi düşürüyordu.
*/
afterEach(async () => {
  cleanup();
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

/* ---------------------------------------------------------------- 1. hız ayarlayıcı (saf) */

describe("sesle eşzamanlı söz: hız ayarlayıcı", () => {
  const TEXT = "Kesir bir bütünün eşit parçalarından kaçının alındığını gösterir.";

  it("ses başlamadan hiçbir kelime görünmez; ses çaldıkça kelime kelime açılır", () => {
    const pacer = new SpeechPacer({ charsPerSecond: 10 });
    pacer.text({ id: "a1", role: "assistant", text: TEXT, final: true }, 0);
    expect(pacer.visible("a1", 500)?.text).toBe("");
    expect(pacer.drain(500)).toEqual([]);
    pacer.audioStarted(1_000);
    // Başlangıç anında ilk kelime (sesin ilk kelimesi) görünür.
    expect(pacer.visible("a1", 1_000)?.text).toBe("Kesir");
    // 10 karakter/sn: 0,6 sn'de 6. karaktere kadar başlayan kelimeler.
    expect(pacer.visible("a1", 1_600)?.text).toBe("Kesir bir");
    expect(pacer.visible("a1", 2_400)?.text).toBe("Kesir bir bütünün");
    // Tek seferde basılmaz: metnin tamamı ancak süresi gelince.
    expect(pacer.visible("a1", 2_400)?.final).toBe(false);
    expect(pacer.visible("a1", 9_000)).toEqual({ text: TEXT, final: true });
  });

  it("ses kendiliğinden bitince kalan kelimeler görünür ve konuşma hızı ölçülen süreyle ayarlanır", () => {
    const pacer = new SpeechPacer({ charsPerSecond: 10 });
    pacer.text({ id: "a1", role: "assistant", text: TEXT, final: true }, 0);
    pacer.audioStarted(0);
    pacer.audioStopped(4_000);
    expect(pacer.visible("a1", 4_000)).toEqual({ text: TEXT, final: true });
    // 66 karakter / 4 sn ≈ 16,5 karakter/sn: 10'dan yukarı ayarlanır.
    expect(pacer.charsPerSecond).toBeGreaterThan(10);
  });

  it("ses, metinden önce başlarsa sıradaki söz o andan başlar", () => {
    const pacer = new SpeechPacer({ charsPerSecond: 10 });
    pacer.audioStarted(0);
    pacer.text({ id: "a1", role: "assistant", text: "Merhaba Elif", final: false }, 300);
    expect(pacer.visible("a1", 300)?.text).toBe("Merhaba");
    expect(pacer.visible("a1", 900)?.text).toBe("Merhaba Elif");
  });

  it("araya girince söz o an görünen kelimede donar; sonradan gelen metin görünmez", () => {
    const pacer = new SpeechPacer({ charsPerSecond: 10 });
    pacer.text({ id: "a1", role: "assistant", text: TEXT, final: false }, 0);
    pacer.audioStarted(0);
    const frozen = pacer.interrupt(1_200);
    expect(frozen).toEqual(["a1"]);
    expect(pacer.frozenText("a1")).toBe("Kesir bir bütünün");
    // Sunucunun tam dökümü sonradan gelse de görünen değişmez; okunmamış kısım ekrana basılmaz.
    pacer.text({ id: "a1", role: "assistant", text: TEXT, final: true }, 1_500);
    expect(pacer.visible("a1", 60_000)).toEqual({ text: "Kesir bir bütünün", final: true });
  });

  it("sesi hiç başlamamış söz araya girişte boş kesinleşir (ekrandan kalkar)", () => {
    const pacer = new SpeechPacer();
    pacer.text({ id: "a1", role: "assistant", text: "Hemen anlatayım", final: false }, 0);
    pacer.interrupt(100);
    expect(pacer.drain(100)).toEqual([{ id: "a1", role: "assistant", text: "", final: true }]);
  });

  it("ses olayı hiç gelmezse metin kaybolmaz: kesinleştikten sonra aynı hızla açılır", () => {
    const pacer = new SpeechPacer({ charsPerSecond: 10 });
    pacer.text({ id: "a1", role: "assistant", text: "Tamam anladım", final: true }, 0);
    expect(pacer.visible("a1", NO_AUDIO_FALLBACK_MS - 1)?.text).toBe("");
    expect(pacer.visible("a1", NO_AUDIO_FALLBACK_MS + 5_000)?.text).toBe("Tamam anladım");
  });

  it("kelime sınırı: kelime ortasında kesilmez", () => {
    expect(revealUpTo("bir iki üç", 0)).toBe("bir");
    expect(revealUpTo("bir iki üç", 3)).toBe("bir");
    expect(revealUpTo("bir iki üç", 4)).toBe("bir iki");
    expect(revealUpTo("bir iki üç", 99)).toBe("bir iki üç");
    expect(revealUpTo("", 5)).toBe("");
  });
});

/* ---------------------------------------------------------------- 2. olay makinesi: araya girme */

describe("doğal araya girme: olay makinesi", () => {
  it("öğretmen konuşurken öğrenci başlarsa: cevap iptal, ses temizlenir, söz donar, durum hemen dinliyor", () => {
    const engine = new RealtimeEngine();
    engine.opened();
    engine.handle({ type: "response.created" });
    engine.handle({ type: "output_audio_buffer.started" });
    const effects = engine.handle({ type: "input_audio_buffer.speech_started" });
    expect(effects).toContainEqual({ type: "send", event: { type: "response.cancel" } });
    expect(effects).toContainEqual({ type: "send", event: { type: "output_audio_buffer.clear" } });
    expect(effects).toContainEqual({ type: "audio", state: "interrupted" });
    // Belge sırası: önce iptal, sonra ses temizliği.
    const order = effects.filter((effect) => effect.type === "send").map((effect) => (effect.event as { type: string }).type);
    expect(order).toEqual(["response.cancel", "output_audio_buffer.clear"]);
    expect(engine.status).toBe("listening");
  });

  it("öğretmen susarken öğrencinin konuşması hiçbir şeyi iptal etmez", () => {
    const engine = new RealtimeEngine();
    const effects = engine.handle({ type: "input_audio_buffer.speech_started" });
    expect(effects.some((effect) => effect.type === "send")).toBe(false);
    expect(effects.some((effect) => effect.type === "audio")).toBe(false);
  });

  it("metin sesten önce gelir: 'konuşuyor' yalnız ses çalınca; kesilen sözün sonraki dökümü yok sayılır", () => {
    const engine = new RealtimeEngine();
    engine.opened();
    engine.handle({ type: "response.output_audio_transcript.delta", item_id: "a1", delta: "Uzun bir açıklama" });
    expect(engine.status).toBe("thinking");
    expect(engine.handle({ type: "output_audio_buffer.started" })).toContainEqual({ type: "audio", state: "started" });
    expect(engine.status).toBe("speaking");
    engine.truncate("a1", "Uzun");
    expect(engine.handle({ type: "response.output_audio_transcript.done", item_id: "a1", transcript: "Uzun bir açıklama" })).toEqual([]);
    expect(engine.transcriptForEnd().turns).toEqual([{ role: "assistant", text: "Uzun" }]);
    expect(engine.handle({ type: "output_audio_buffer.stopped" })).toContainEqual({ type: "audio", state: "stopped" });
  });
});

/* ---------------------------------------------------------------- yazı tabanlı ses motoru (sahte uçlar ve çalıcı) */

const LONG_ANSWER = "Pay kesrin üstündeki sayıdır, payda alttakidir.";

function voiceClient(options: Parameters<typeof makeVoiceClient>[0] = {}) {
  const view = makeVoiceClient({
    turn: (request) => (request.kind === "speech" ? speechReply("Pay nedir?", LONG_ANSWER) : undefined),
    ...options,
  });
  const frames: (() => void)[] = [];
  view.deps.requestFrame = (callback) => {
    frames.push(callback);
    return frames.length;
  };
  view.deps.cancelFrame = () => undefined;
  /** Bekleyen kareleri çalıştırır (çizim döngüsü sahte saatle). */
  const flushFrames = () => {
    for (let guard = 0; guard < 5 && frames.length; guard += 1) {
      const pending = frames.splice(0);
      for (const frame of pending) frame();
    }
  };
  return { ...view, flushFrames };
}

/** Bağlantı kurulur, selam çalınıp biter; sonraki seslerin başlangıcı elle (`sink.start`). */
async function connect(view: ReturnType<typeof voiceClient>) {
  await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(true));
  await waitFor(() => expect(view.sink.plays.length).toBe(1));
  await act(async () => {
    await Promise.resolve();
  });
  act(() => view.sink.end());
  view.sink.autoStart = false;
}

const lastAssistant = (spy: ReturnType<typeof vi.fn>) =>
  [...spy.mock.calls].reverse().map((args) => args[0] as { role: string; text: string; final: boolean }).find((turn) => turn.role === "assistant");

/** Öğrenci sorar; cevabın sesi sıraya girer (henüz çalmıyor). */
async function ask(view: ReturnType<typeof voiceClient>) {
  act(() => view.say());
  await waitFor(() => expect(view.sink.plays.length).toBe(2));
}

describe("ses çubuğu: sesle eşzamanlı söz, araya girme, durdurma", () => {
  beforeEach(() => {
    resetCreditStoreForTests();
  });
  afterEach(() => cleanup());

  it("mikrofon yankı giderme, gürültü bastırma ve otomatik kazançla açılır", async () => {
    const view = voiceClient();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    await waitFor(() => expect(view.deps.getUserMedia).toHaveBeenCalled());
    expect(view.deps.getUserMedia).toHaveBeenCalledWith(MIC_CONSTRAINTS);
    expect(MIC_CONSTRAINTS.audio).toMatchObject({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
  });

  it("metin tek seferde basılmaz: ses çaldıkça kelime kelime; ses bitince tamamı", async () => {
    const view = voiceClient();
    const onTranscript = vi.fn();
    render(<RealtimeVoiceBar onTranscript={onTranscript} onEnded={vi.fn()} deps={view.deps} />);
    await connect(view);
    const greeting = lastAssistant(onTranscript)!.text;
    await ask(view);
    // Metin geldi ama ses çalmadı: cevabın hiçbir kelimesi görünmez.
    expect(lastAssistant(onTranscript)!.text).toBe(greeting);
    view.clock.now += 100;
    act(() => view.sink.start(2_000));
    act(() => view.flushFrames());
    const first = lastAssistant(onTranscript)!;
    expect(first.text).not.toBe(greeting);
    expect(LONG_ANSWER.startsWith(first.text)).toBe(true);
    expect(first.text.length).toBeLessThan(LONG_ANSWER.length);
    view.clock.now += 1_000;
    act(() => view.flushFrames());
    const middle = lastAssistant(onTranscript)!;
    expect(middle.text.length).toBeGreaterThan(first.text.length);
    expect(middle.text).not.toBe(LONG_ANSWER);
    expect(middle.final).toBe(false);
    view.clock.now += 1_000;
    act(() => view.sink.end());
    act(() => view.flushFrames());
    expect(lastAssistant(onTranscript)).toMatchObject({ role: "assistant", text: LONG_ANSWER, final: true });
  });

  it("araya girme: istek iptal (AbortController), ses kuyruğu boşalır, söz okunan kelimede donar; okunmamış kısım ne ekrana ne sohbete", async () => {
    const view = voiceClient();
    const onTranscript = vi.fn();
    render(<RealtimeVoiceBar onTranscript={onTranscript} onEnded={vi.fn()} deps={view.deps} />);
    await connect(view);
    await ask(view);
    act(() => view.sink.start(2_000));
    view.clock.now += 700;
    act(() => view.flushFrames());
    const before = lastAssistant(onTranscript)!.text;
    expect(before.length).toBeGreaterThan(0);
    expect(before.length).toBeLessThan(LONG_ANSWER.length);
    const turnCall = view.calls.filter((call) => call.turn?.kind === "speech").at(-1)!;
    // Öğrenci konuşmaya başladı: öğretmen susar.
    act(() => view.capture().callbacks.onSpeechStart(view.clock.now));
    expect(turnCall.signal?.aborted).toBe(true);
    expect(view.sink.plays.at(-1)!.stopped).toBe(true);
    expect(lastAssistant(onTranscript)).toMatchObject({ role: "assistant", text: before, final: true });
    expect(screen.getAllByText("Dinliyor").length).toBeGreaterThan(0);
    // Geçen zaman görünen metni değiştirmez.
    view.clock.now += 10_000;
    act(() => view.flushFrames());
    expect(lastAssistant(onTranscript)!.text).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Dersi bitir" }));
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/end"))).toBe(true));
    const turns = view.calls.find((call) => call.url.endsWith("/end"))!.body!.turns as { role: string; text: string }[];
    expect(turns.at(-1)).toEqual({ role: "assistant", text: before });
    expect(turns.some((turn) => turn.text === LONG_ANSWER)).toBe(false);
  });

  it("Durdur: konuşurken basılınca söz o an görünen kelimede kalır ve yalnız o kısım kaydedilir", async () => {
    const view = voiceClient();
    const onTranscript = vi.fn();
    render(<RealtimeVoiceBar onTranscript={onTranscript} onEnded={vi.fn()} deps={view.deps} />);
    await connect(view);
    await ask(view);
    act(() => view.sink.start(2_000));
    view.clock.now += 500;
    act(() => view.flushFrames());
    fireEvent.click(screen.getByRole("button", { name: "Dersi bitir" }));
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/end"))).toBe(true));
    const turns = view.calls.find((call) => call.url.endsWith("/end"))!.body!.turns as { role: string; text: string }[];
    const saved = turns.at(-1)!.text;
    expect(saved).toBe(lastAssistant(onTranscript)!.text);
    expect(saved.length).toBeLessThan(LONG_ANSWER.length);
    expect(lastAssistant(onTranscript)!.final).toBe(true);
  });
});

/* ---------------------------------------------------------------- 3. Türkçe konuşma tanıma */

describe("Türkçe konuşma tanıma ayarları", () => {
  it("dil tr; ses algılama 450 ms baş payı, 1100 ms sessizlik, 0,55 eşik", () => {
    const { input } = realtimeSessionConfig({ instructions: "x" }).audio;
    expect(REALTIME_TRANSCRIBE_LANGUAGE).toBe("tr");
    expect(input.transcription.language).toBe("tr");
    expect(REALTIME_VAD_PREFIX_MS).toBe(450);
    expect(REALTIME_VAD_SILENCE_MS).toBe(1100);
    expect(REALTIME_VAD_THRESHOLD).toBe(0.55);
    expect(input.turn_detection).toMatchObject({ prefix_padding_ms: 450, silence_duration_ms: 1100, threshold: 0.55 });
  });

  it("ipucu metni sayı/süre kılavuzunu taşır, aktif dersi dayatmaz (konu kilidi yok); sınırı aşmaz", () => {
    const prompt = realtimeSessionConfig({ instructions: "x", sttTerms: ["Kesirler", "Ondalık Sayılar"] }).audio.input.transcription.prompt;
    expect(prompt).not.toContain("Aktif ders");
    expect(prompt).not.toContain("sınav konularını soruyor");
    expect(prompt).toContain("her dersten ve gündelik konulardan");
    expect(prompt).toContain(STT_NUMBER_GUIDE);
    for (const sample of ["1 gün", "3 gün", "7 gün"]) expect(STT_NUMBER_GUIDE).toContain(sample);
    expect(prompt).toContain("Kesirler");
    const long = buildTranscriptionPrompt(Array.from({ length: 40 }, (_, index) => `Uzun Bir Konu Başlığı Örneği ${index + 1}`));
    expect(long.length).toBeLessThanOrEqual(STT_PROMPT_MAX_CHARS);
    expect(long).toContain(STT_NUMBER_GUIDE);
  });
});

/* ---------------------------------------------------------------- 4. üst bilgi şeridi ve geçmiş */

describe("üst bilgi şeridi ve sohbet geçmişi", () => {
  it("geçen süre 00:00 → 01:24; kalan süre bağlanmadan Math.floor(kredi / 15); kurucuda Sınırsız", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(84)).toBe("01:24");
    expect(REALTIME_MINUTE_CREDITS).toBe(15);
    expect(remainingTalk({ unlimited: false, credits: 64, paidMinutes: 0, elapsedSeconds: 0 })).toEqual({ kind: "minutes", minutes: Math.floor(64 / 15) });
    expect(remainingTalkLabel(remainingTalk({ unlimited: false, credits: 64, paidMinutes: 0, elapsedSeconds: 0 }))).toBe("Kalan ~4 dk");
    // Bağlandıktan sonra: ödenen dakikanın kalanı + bakiyenin yettiği tam dakikalar (bakiye ödenen dakikadan sonra).
    expect(remainingTalk({ unlimited: false, credits: 49, paidMinutes: 1, elapsedSeconds: 20 })).toEqual({ kind: "minutes", minutes: 4 });
    expect(remainingTalk({ unlimited: false, credits: 0, paidMinutes: 2, elapsedSeconds: 110 })).toEqual({ kind: "minutes", minutes: 1 });
    expect(remainingTalkLabel(remainingTalk({ unlimited: true, credits: null, paidMinutes: 1, elapsedSeconds: 5 }))).toBe("Sınırsız");
    expect(remainingTalkLabel(remainingTalk({ unlimited: false, credits: null, paidMinutes: 0, elapsedSeconds: 0 }))).toBeNull();
    expect(Object.values(SESSION_BADGE)).toEqual(["Bağlanıyor", "Yeniden bağlanıyor", "Dinliyor", "Düşünüyor", "Araştırıyor", "Konuşuyor"]);
  });

  it("şerit yuvaya çizilir: bağlanırken cüzdandan, bağlanınca sunucunun bakiyesinden kalan süre; durum rozeti", async () => {
    resetCreditStoreForTests();
    hydrateCredits({ periodCredits: 64, periodCreditsTotal: 600, periodExpiresAt: null, bonusTopupCredits: 0, totalCredits: 64, unlimited: false });
    const slot = document.createElement("div");
    document.body.appendChild(slot);
    const view = voiceClient({ connected: { ok: true, minute: 1, paidSeconds: 60, balance: 49, nextAffordable: true } });
    view.sink.autoStart = false;
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} infoTarget={slot} />);
    await waitFor(() => expect(slot.textContent).toContain("Bağlanıyor"));
    expect(slot.textContent).toContain("Kalan ~4 dk");
    expect(slot.textContent).toContain("00:00");
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(true));
    await waitFor(() => expect(slot.textContent).toContain("Kalan ~4 dk"));
    // Selamın sesi çalınca rozet "Konuşuyor".
    await waitFor(() => expect(view.sink.plays.length).toBe(1));
    act(() => view.sink.start());
    await waitFor(() => expect(slot.textContent).toContain("Konuşuyor"));
    act(() => view.sink.end());
    // Öğrenci konuşurken süre geçer (sessizlik sayacı işlemez; 4 Aralık 2026).
    act(() => view.capture().callbacks.onSpeechStart(view.clock.now));
    view.clock.now = 84_000;
    await waitFor(() => expect(slot.textContent).toContain("01:24"));
    slot.remove();
  });

  it("kurucu hesabında kalan süre yerine Sınırsız", async () => {
    resetCreditStoreForTests();
    const slot = document.createElement("div");
    document.body.appendChild(slot);
    const view = voiceClient({
      create: { ok: true, sessionId: "s-1", access: "founder", minuteSeconds: 60, minuteCredits: 15, warnSeconds: 15, maxSeconds: 1800, tickLeadSeconds: 0, boardCardMax: 6 },
      connected: { ok: true, minute: 1, paidSeconds: 60, balance: null, nextAffordable: true },
    });
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} infoTarget={slot} />);
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(true));
    await waitFor(() => expect(slot.textContent).toContain("Sınırsız"));
    slot.remove();
  });

  it("görüşme bitince konuşma 'Sesli görüşme' etiketiyle geçmişe yazılır", () => {
    expect(VOICE_CONVERSATION_LABEL).toBe("Sesli görüşme");
    expect(conversationTitleFrom([{ role: "user", content: "Türev nedir? Bir örnek ver." }])).toBe("Sesli görüşme · Türev nedir?");
    expect(conversationTitleFrom([{ role: "assistant", content: "Merhaba" }])).toBe("Sesli görüşme");
    // Kapanış her yoldan kaydeder: Durdur, sayfa kapanışı, kredi bitimi (kancanın /end gönderimi).
    const hook = read("src/lib/tutor/realtime/use-realtime-tutor.ts");
    expect(hook).toContain('window.addEventListener("pagehide", onHide);');
    expect(hook).toContain('await finishRef.current("quota", { code });');
  });
});

/* ---------------------------------------------------------------- 5. arayüz cilası */

describe("arayüz cilası", () => {
  it("kapsülün içindeki alan çerçevesiz, odak kapsülde hafif halka; statik yazıda imleç yok, yazı alanında var", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain(
      ":root :is(.cx-v3-capsule, .cx-slim-bar, .cp-exam-coach-form, .cs-sor-composer) :is(input, textarea):is(:focus, :focus-visible) {",
    );
    expect(css).toMatch(/:root :is\(\.cx-v3-capsule, \.cx-slim-bar\):focus-within \{[^}]*0 0 0 1px color-mix\(in srgb, var\(--cx-text-primary, #fff\) 15%, transparent\)/);
    expect(css).toMatch(/body \{\s*caret-color: transparent;\s*\}/);
    expect(css).toMatch(/:where\(input, textarea, select, \[contenteditable="true"\][^)]*\) \{\s*caret-color: auto;/);
    // İçerik seçilebilir kalır: genel kural yalnız arayüz kontrollerini seçilemez yapar.
    expect(css).toMatch(/:where\(button, \[role="button"\], \[role="tab"\][^)]*\) \{\s*-webkit-user-select: none;\s*user-select: none;/);
    expect(css).not.toMatch(/body \{[^}]*user-select: none/);
    const v3 = read("src/styles/teacher-v3.css");
    expect(v3).not.toMatch(/\.cx-v3-capsule:focus-within::after \{[^}]*--cx-focus/);
  });

  it("uygulamada kalıcı contenteditable kalıntısı yok", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx$/.test(name) && /contentEditable|contenteditable/.test(read(path))) offenders.push(path);
      }
    };
    walk("src");
    expect(offenders).toEqual([]);
  });

  it("davet bandı: 'Arkadaşını getir · İkinize de 25 Kredi hediye'; ödül SQL'de 25 Ek Kredi, tekil anahtarla", () => {
    expect(INVITE_STRIP_TEXT).toBe("Arkadaşını getir · İkinize de 25 Kredi hediye");
    expect(REWARD_CREDITS.referral).toBe(25);
    expect(read("src/components/growth/invite-strip.tsx")).toContain("{INVITE_STRIP_TEXT}");
    const sql = read("supabase/migrations/20261203120000_merkezi_kredi_sistemi.sql");
    const gift = sql.slice(sql.indexOf("FUNCTION public.grant_referral_gift"));
    expect(gift).toContain("v_gift integer := 25;");
    expect(gift).toContain("'referral-gift:' || p_user_id::text");
    const creditGift = sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION public.credit_gift("));
    expect(creditGift.slice(0, 800)).toContain("public.grant_topup_credits(p_user_id, p_amount, p_key");
  });

  it("eski davet cümlesi (ders sayısıyla hediye) kaynakta hiç geçmez", () => {
    // Aranan metin parçalardan kurulur: bu dosyanın kendisi depo taramasında eşleşme vermesin.
    const retired = ["3", "ders", "hediye"].join(" ");
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(tsx?|css|sql|md)$/.test(name) && read(path).includes(retired)) hits.push(path);
      }
    };
    for (const dir of ["src", "supabase/migrations", "docs"]) walk(dir);
    expect(hits).toEqual([]);
  });
});
