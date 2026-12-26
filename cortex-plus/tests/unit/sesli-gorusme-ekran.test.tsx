// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";
import { VoiceConversation } from "@/lib/tutor/realtime/voice-conversation";
import { PcmStream, pcm16FromBase64, type PlaybackHandlers, type PlaybackSink } from "@/lib/tutor/realtime/voice-playback";
import type { CapturedSegment } from "@/lib/tutor/realtime/voice-capture";
import {
  CALL_CHIPS,
  CALL_COPY,
  EMPTY_CALL_LINES,
  applyCallUpdate,
  boardItems,
  boardKicker,
  callClockLine,
} from "@/lib/tutor/realtime/call-screen";
import type { RealtimeTutorController } from "@/lib/tutor/realtime/use-realtime-tutor";
import { RealtimeCallScreen } from "@/components/chat/realtime/realtime-call-screen";

/*
  Tam ekran görüşmenin saf yardımcıları, sözünü kesme (yalnız öğretmen konuşurken ya
  da düşünürken; Space / Enter), çiplerin öğrencinin sözü olarak gitmesi, araya girmenin yoklamasız kesinleşmesi ve ilk
  cümle sesinin akışla çalınması.
*/

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove("cx-call-open");
});

describe("tam ekran yardımcıları", () => {
  it("üst satır: kalan dakika, kurucuda SINIRSIZ, hediyede geri sayım", () => {
    expect(callClockLine({ elapsed: 84, unlimited: false, remainingMinutes: 3, giftSeconds: null })).toBe("01:24 · KALAN 3 DK");
    expect(callClockLine({ elapsed: 84, unlimited: true, remainingMinutes: null, giftSeconds: null })).toBe("01:24 · SINIRSIZ");
    expect(callClockLine({ elapsed: 48, unlimited: false, remainingMinutes: 0, giftSeconds: 120 })).toBe("00:48 · HEDİYE · 1:12");
    expect(callClockLine({ elapsed: 5, unlimited: false, remainingMinutes: null, giftSeconds: null })).toBe("00:05");
  });

  it("tahta: etiket türden, özette en çok üç madde", () => {
    expect(boardKicker("summary")).toBe("TAHTA · ÖZET");
    expect(boardKicker("formula")).toBe("TAHTA · FORMÜL");
    const card = { id: "c1", kind: "summary" as const, title: "Özet", body: "Bir\nİki\n\nÜç\nDört" };
    expect(boardItems(card)).toEqual(["Bir", "İki", "Üç"]);
  });

  it("altyazı: öğrencinin son iki sözü sırayla, öğretmenin okunan ve gelecek kısmı ayrı", () => {
    let state = { lines: EMPTY_CALL_LINES, userIds: [] as string[] };
    state = applyCallUpdate(state.lines, { id: "u1", role: "user", text: "Birinci", final: true }, state.userIds);
    state = applyCallUpdate(state.lines, { id: "u2", role: "user", text: "İkinci", final: true }, state.userIds);
    expect(state.lines).toMatchObject({ previousUser: "Birinci", lastUser: "İkinci" });
    state = applyCallUpdate(state.lines, { id: "a1", role: "assistant", text: "Okunan", upcoming: "gelecek", final: false }, state.userIds);
    expect(state.lines.teacher).toMatchObject({ text: "Okunan", upcoming: "gelecek" });
  });
});

function fakeTutor(status: RealtimeTutorController["status"], overrides: Partial<RealtimeTutorController> = {}) {
  return {
    status,
    reconnecting: false,
    researching: false,
    muted: false,
    pushToTalk: false,
    talkHeld: false,
    imagesLeft: 10,
    readLevels: () => ({ input: 0, output: 0 }),
    interrupt: vi.fn(),
    sendText: vi.fn(),
    keepAlive: vi.fn(),
    toggleMute: vi.fn(),
    holdToTalk: vi.fn(),
    releaseTalk: vi.fn(),
    ...overrides,
  } as unknown as RealtimeTutorController;
}

function renderCall(tutor: RealtimeTutorController, extra: Partial<Parameters<typeof RealtimeCallScreen>[0]> = {}) {
  const handlers = { onMinimize: vi.fn(), onType: vi.fn(), onPhoto: vi.fn(), onEnd: vi.fn() };
  render(
    <RealtimeCallScreen
      tutor={tutor}
      characterName="Bilge"
      clockLine="01:24 · KALAN 3 DK"
      notice={null}
      idleWarning={false}
      lines={{ previousUser: null, lastUser: "Pisagor nedir?", teacher: { id: "a", text: "Dik üçgende", upcoming: "kareler toplamı", final: false } }}
      card={null}
      settings={null}
      {...handlers}
      {...extra}
    />,
  );
  return handlers;
}

describe("tam ekran görüşme ekranı", () => {
  it("önizlemede ücret ve öğretmen görünür, mikrofon açılmaz ve yazıya dönülebilir", () => {
    const start = vi.fn();
    const h = renderCall(fakeTutor("idle"), { preview: { cost: "15 kredi / dk", detail: "Başlamadan kredi düşmez.", selection: "ready", onStart: start } });
    expect(screen.getByText("Bilge ile konuş")).toBeTruthy();
    expect(screen.getByText("15 kredi / dk")).toBeTruthy();
    expect(screen.getByText("Mikrofon kapalı")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yazıyla devam et" }));
    expect(h.onType).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
  });

  it("tahtayı açıp Esc ile kapatırken örneği, odağı ve okunmamış metni korur", () => {
    const tutor = fakeTutor("speaking");
    const handlers = renderCall(tutor, { card: {
      id: "a", kind: "summary", title: "Pisagor", body: "Kenarlar\nHipotenüs",
      match: { name: "Matematik", page: 7 },
    } });
    const toggle = screen.getByRole("button", { name: /Kaynağı ve tahtayı gör/ });
    expect(screen.queryByRole("complementary")).toBeNull();
    const line = screen.getByText("Dik üçgende");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Sohbet · Tahtayı kapat", description: "Eşleşen belge · Matematik · s. 7" })).toBe(toggle);
    expect(screen.getByText("kareler toplamı")).toBeTruthy();
    fireEvent.keyDown(toggle, { key: "Escape" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);
    expect(screen.getByText("Dik üçgende")).toBe(line);
    expect(handlers.onMinimize).not.toHaveBeenCalled();
    expect(tutor.interrupt).not.toHaveBeenCalled();
    expect(tutor.sendText).not.toHaveBeenCalled();
  });

  it("belge eşleşmesi yoksa yalnız konu adı görünür ve sayfa uydurulmaz", () => {
    renderCall(fakeTutor("listening"), { card: { id: "x", kind: "concept", title: "Kronoloji", body: "Önce ve sonra" } });
    fireEvent.click(screen.getByRole("button", { name: /Tahtayı aç/ }));
    expect(screen.getByText("Önce ve sonra")).toBeTruthy();
    expect(screen.queryByText(/Eşleşen belge/)).toBeNull();
  });

  it("son satırları tutar, aynı söz büyür, geri alınan ara söz görünmez", () => {
    const original = { role: "assistant" as const, text: "Mitoz", id: "reply", final: false };
    let state = applyCallUpdate(EMPTY_CALL_LINES, original, []);
    state = applyCallUpdate(state.lines, { ...original, text: "Mitoz iki hücre verir.", final: true }, []);
    state = applyCallUpdate(state.lines, { ...original, role: "user", id: "echo" }, []);
    state = applyCallUpdate(state.lines, { ...original, role: "user", id: "echo", text: "", final: true }, state.userIds);
    expect(state.lines.recent?.map((turn) => turn.text)).toEqual(["Mitoz iki hücre verir."]);
    for (let i = 0; i < 32; i++) state = applyCallUpdate(state.lines, { ...original, id: String(i) }, []);
    expect(state.lines.recent).toHaveLength(33);
    expect(state.lines.recent?.[0]?.text).toBe("Mitoz iki hücre verir.");
  });

  it("soru geldiğinde tahtayı hemen açar, henüz duyulmayan metni tahtaya yazmaz", () => {
    const lines = applyCallUpdate(EMPTY_CALL_LINES, { role: "user", id: "u1", text: "Yağmur nasıl oluşur?", final: true }, []).lines;
    const h = renderCall(fakeTutor("thinking"), { lines, previousMessages: [{ role: "user", content: "Mevsimler" }] });
    const log = screen.getByRole("region", { name: "Konuşma dökümü" });
    expect(log.textContent).toContain("Mevsimler");
    expect(log.textContent).toContain("Yağmur nasıl oluşur?");
    expect(screen.getByRole("complementary").textContent).toContain("Yağmur nasıl oluşur?");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(h.onMinimize).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Tahtayı aç/ }));
    expect(screen.getByRole("complementary")).toBeTruthy();
  });

  it("anlatıyor: halkaya dokunmak sözü keser; Space ve Enter da keser; çip öğrencinin sözü olarak gider", () => {
    const tutor = fakeTutor("speaking");
    renderCall(tutor);
    const dialog = screen.getByRole("dialog", { name: CALL_COPY.dialog });
    expect(dialog.getAttribute("data-state")).toBe("speaking");
    expect(screen.queryByText(/^beta$/i)).toBeNull();
    expect(screen.getByText("Bilge anlatıyor")).toBeTruthy();
    const ring = screen.getByRole("button", { name: CALL_COPY.interrupt });
    expect(ring.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(ring);
    fireEvent.keyDown(ring, { key: " " });
    fireEvent.keyDown(ring, { key: "Enter" });
    expect(tutor.interrupt).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole("button", { name: CALL_CHIPS[1] }));
    expect(tutor.sendText).toHaveBeenCalledWith(CALL_CHIPS[1]);
    expect(document.documentElement.classList.contains("cx-call-open")).toBe(true);
  });

  it("ilk cümleyi sesi beklerken gösterir", () => {
    const answerPreview = "Yağmur, buluttaki su damlaları büyüyüp düşünce oluşur.";
    renderCall(fakeTutor("thinking", { answerPreview }));
    expect(screen.getByText(answerPreview)).toBeTruthy();
    expect(screen.getByText("Ses hazırlanıyor")).toBeTruthy();
  });

  it("düşünüyor: halka keser", () => {
    const thinking = fakeTutor("thinking");
    renderCall(thinking);
    expect(screen.getByText(CALL_COPY.thinking)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: CALL_COPY.interrupt }));
    expect(thinking.interrupt).toHaveBeenCalledTimes(1);
  });

  it("dinliyor: halka aria-disabled, dokunma kesmez; Esc küçültür (görüşme sürer)", () => {
    const tutor = fakeTutor("listening");
    const handlers = renderCall(tutor);
    expect(screen.getByText(CALL_COPY.listening)).toBeTruthy();
    expect(screen.getByText("Pisagor nedir?")).toBeTruthy();
    const ring = screen.getByRole("button", { name: CALL_COPY.interrupt });
    expect(ring.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(ring);
    fireEvent.keyDown(ring, { key: "Enter" });
    expect(tutor.interrupt).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(handlers.onMinimize).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: CALL_COPY.endLabel }));
    expect(handlers.onEnd).toHaveBeenCalledTimes(1);
  });
});

/* --------------------------------------------------------------------------------------------------------------- */
/* Konuşma yöneticisi: halkaya dokunma, çip, akışlı ses                                                             */
/* --------------------------------------------------------------------------------------------------------------- */

type Stream = { send: (event: VoiceTurnEvent) => void; close: () => void; form: FormData; signal: AbortSignal };

function harness(options: { streaming?: boolean } = {}) {
  let now = 1_000;
  const preview = vi.fn();
  const streams: Stream[] = [];
  const encoder = new TextEncoder();
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(value) {
        controller = value;
      },
    });
    const signal = init.signal as AbortSignal;
    signal.addEventListener("abort", () => {
      try {
        controller.error(new DOMException("aborted", "AbortError"));
      } catch {
        // kapanmış
      }
    });
    streams.push({
      send: (event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)),
      close: () => controller.close(),
      form: init.body as FormData,
      signal,
    });
    return new Response(body, { status: 200 });
  });
  const plays: { key: string; handlers: PlaybackHandlers; stopped: boolean }[] = [];
  const streamed: { stream: PcmStream; handlers: PlaybackHandlers; stopped: boolean }[] = [];
  const sink: PlaybackSink = {
    play: (clip, _rate, handlers) => {
      const entry = { key: new TextDecoder().decode(clip.data), handlers, stopped: false };
      plays.push(entry);
      return () => {
        entry.stopped = true;
      };
    },
    ...(options.streaming
      ? {
          playStream: (stream: PcmStream, handlers: PlaybackHandlers) => {
            const entry = { stream, handlers, stopped: false };
            streamed.push(entry);
            return () => {
              entry.stopped = true;
            };
          },
        }
      : {}),
  };
  const statuses: string[] = [];
  const users: string[] = [];
  const conversation = new VoiceConversation({
    endpoint: "/api/tutor/realtime-session",
    sessionId: "sess",
    fetch: fetchMock as unknown as typeof fetch,
    now: () => now,
    sink,
    speed: () => 1,
    sleep: async () => undefined,
    streamAudio: true,
    callbacks: {
      status: (status) => statuses.push(status),
      preview,
      transcript: (update) => {
        if (update.role === "user" && update.final) users.push(update.text);
      },
      card: () => undefined,
      researching: () => undefined,
      retrying: () => undefined,
      notice: () => undefined,
      fatal: () => undefined,
      echo: () => undefined,
      wake: () => undefined,
    },
  });
  const tick = async () => {
    for (let index = 0; index < 6; index += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const segment = (endedAt: number): CapturedSegment => ({ wav: new Uint8Array(64), startedAt: endedAt - 500, endedAt, durationMs: 500, source: "vad" });
  return {
    conversation,
    preview,
    streams,
    fetchMock,
    plays,
    streamed,
    statuses,
    users,
    tick,
    segment,
    clock: {
      get now() {
        return now;
      },
      set now(value: number) {
        now = value;
      },
    },
  };
}

const b64 = (text: string) => Buffer.from(text).toString("base64");

describe("halkaya dokunma ve çip (konuşma yöneticisi)", () => {
  it("öğretmen konuşurken interruptNow: istek iptal, ses durur, yoklama turu GİTMEZ, durum dinliyor", async () => {
    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    h.streams[0]!.send({ t: "stt", text: "Soru", uncertain: [], model: "m", fallback: false });
    h.streams[0]!.send({ t: "sentence", index: 0, text: "Bir iki üç dört beş altı." });
    h.streams[0]!.send({ t: "audio", index: 0, audio: b64("c0"), mime: "audio/mpeg" });
    await h.tick();
    h.clock.now = 2_000;
    h.plays[0]!.handlers.onStart(2_000);
    h.clock.now = 2_600;
    expect(h.conversation.interruptNow()).toBe(true);
    expect(h.streams[0]!.signal.aborted).toBe(true);
    expect(h.plays[0]!.stopped).toBe(true);
    await h.tick();
    expect(h.fetchMock).toHaveBeenCalledTimes(1);
    expect(h.statuses.at(-1)).toBe("listening");
    // Cevap vermeyen öğretmende hiçbir şey yapmaz.
    expect(h.conversation.interruptNow()).toBe(false);
  });

  it("sendText: süren cevap kesilir, metin öğrencinin sözü olarak gider (ses yok)", async () => {
    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    h.streams[0]!.send({ t: "stt", text: "İlk soru", uncertain: [], model: "m", fallback: false });
    h.streams[0]!.send({ t: "sentence", index: 0, text: "Cevap başlıyor." });
    await h.tick();
    expect(h.conversation.sendText("Örnek ver")).toBe(true);
    await h.tick();
    expect(h.streams[0]!.signal.aborted).toBe(true);
    const form = h.streams[1]!.form;
    expect(form.getAll("audio")).toHaveLength(0);
    expect(JSON.parse(String(form.get("priorText")))).toEqual(["Örnek ver"]);
    expect(h.users).toEqual(["İlk soru", "Örnek ver"]);
    expect(h.conversation.sendText("   ")).toBe(false);
  });
});

describe("akışlı ilk cümle sesi", () => {
  it("paket kaybı sonrası kapanış işareti gelmese bile tek PCM akışı kapanır", async () => {
    const h = harness({ streaming: true });
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    const wire = h.streams[0]!;
    wire.send({ t: "sentence", index: 0, text: "İlk ipucu." });
    wire.send({ t: "audio_chunk", index: 0, pcm: b64("ab") });
    wire.send({ t: "sentence", index: 1, text: "Şimdi yeni bir örnek." });
    await h.tick();
    h.streamed[0].handlers.onStart(null);
    wire.close();
    await h.tick();
    expect(h.streamed[0].stream.ended).toBe(true);
    h.streamed[0].handlers.onEnd();
    await h.tick();
    expect(h.statuses.at(-1)).toBe("listening");
    expect(h.streams).toHaveLength(1);
  });

  it("ses öncesindeki cümle kesilince silinir ve söylenmiş gibi kaydedilmez", async () => {
    const h = harness({ streaming: true });
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1000));
    await h.tick();
    h.streams[0]!.send({ t: "sentence", index: 0, text: "İlk açıklama." });
    h.streams[0]!.send({ t: "sentence", index: 1, text: "İkinci açıklama." });
    await h.tick();
    expect(h.preview).toHaveBeenLastCalledWith("İlk açıklama.");
    h.conversation.interruptNow();
    expect(h.preview).toHaveBeenLastCalledWith(null);
    expect(h.conversation.transcriptForEnd().turns).toEqual([]);
  });

  it("çalıcı akışı destekliyorsa istek stream=1 taşır; parçalar tek akışa eklenir, bitiş işaretinde kapanır", async () => {
    const h = harness({ streaming: true });
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    expect(h.streams[0]!.form.get("stream")).toBe("1");
    const pcm = (values: number[]) => Buffer.from(new Int16Array(values).buffer).toString("base64");
    h.streams[0]!.send({ t: "stt", text: "Soru", uncertain: [], model: "m", fallback: false });
    h.streams[0]!.send({ t: "sentence", index: 0, text: "Merhaba." });
    h.streams[0]!.send({ t: "audio_chunk", index: 0, pcm: pcm([1, 2, 3]) });
    h.streams[0]!.send({ t: "audio_chunk", index: 0, pcm: pcm([4, -5]) });
    await h.tick();
    expect(h.streamed).toHaveLength(1);
    expect(h.plays).toHaveLength(0);
    const stream = h.streamed[0]!.stream;
    expect(stream.samples).toBe(5);
    expect(stream.ended).toBe(false);
    h.streams[0]!.send({ t: "audio", index: 0, streamed: true, mime: "audio/wav" });
    await h.tick();
    expect(stream.ended).toBe(true);
    expect(Array.from(stream.take().flatMap((part) => Array.from(part)))).toEqual([1, 2, 3, 4, -5]);
  });

  it("akış desteklenmiyorsa istek stream taşımaz; base64 PCM çözümü işaretli", async () => {
    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    expect(h.streams[0]!.form.get("stream")).toBeNull();
    expect(Array.from(pcm16FromBase64(Buffer.from([0xff, 0xff, 0x01, 0x00]).toString("base64")))).toEqual([-1, 1]);
  });
});
