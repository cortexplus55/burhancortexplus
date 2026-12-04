// @vitest-environment jsdom
/**
 * Canlı Sesli Öğretmen pro kalite (4 Aralık 2026, Burhan). Bekçiler:
 *   1A. konu kilidi yok: kural talimatın ve ana sohbet isteminin en başında; aktif hazırlık yalnız arka plan; yazıya
 *       döküm ipucu "Aktif ders" dayatmaz;
 *   1B. ardışık sözler: öğrenci yeniden konuşunca erken cevap iptal edilir, ses temizlenir, öğrencinin iki cümlesi de kalır;
 *       hiç duyulmamış cevap konuşmadan silinir;
 *   2.  ritim, karma öğretim, robotik açılış yasağı; ses algılama 1100 ms, "tr", mikrofon bayrakları;
 *   3.  görüşmede fotoğraf (dakikaya dahil, en çok 10), Formül / Özet kartı ortak bileşenle;
 *   4.  ses (sonraki görüşmede) ve hız (hemen) ayarı, Bas-Konuş, yeniden bağlanma (ek kredi yok);
 *   5.  45 sn uyarı / 60 sn kapanış; görüşme sonu Kartlar (3 Kredi) ve Konu Testi (4 Kredi) kısayolları.
 * Bütün dış bağımlılıklar sahte; canlı model çağrısı yok.
 */
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/upload/compress-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/upload/compress-image")>()),
  encodeImage: async () => ({ blob: new Blob(["görsel"], { type: "image/jpeg" }) }),
}));

import { RealtimeVoiceBar, IDLE_CONTINUE_LABEL, IMAGE_LIMIT_TEXT, PTT_HOLD_LABEL } from "@/components/chat/realtime/realtime-voice-bar";
import { NEXT_CALL_NOTE, VOICE_SETTINGS_LABEL } from "@/components/chat/realtime/realtime-voice-settings";
import { RealtimeBoardCard } from "@/components/chat/realtime/realtime-board-card";
import { VoiceRecapChips } from "@/components/chat/realtime/voice-recap-chips";
import { consumeAutoStartParam, CONVERSATION_SOURCE_NOTICE, sourceNotice } from "@/components/learning/studio/studio-setup";
import {
  REALTIME_IDLE_ENDED,
  REALTIME_IDLE_WARNING,
  REALTIME_IMAGE_MAX,
  REALTIME_MINUTE_CREDITS,
  REALTIME_RECONNECTING_TEXT,
  REALTIME_TRANSCRIBE_LANGUAGE,
  REALTIME_VAD_PREFIX_MS,
  REALTIME_VAD_SILENCE_MS,
} from "@/lib/tutor/realtime/config";
import { RealtimeEngine } from "@/lib/tutor/realtime/engine";
import { realtimeSessionConfig, realtimeSpeed, realtimeVoice } from "@/lib/tutor/realtime/openai-call";
import { buildTranscriptionPrompt } from "@/lib/tutor/realtime/stt-prompt";
import { parseVoicePrefs, VOICE_PREFS_KEY } from "@/lib/tutor/realtime/voice-prefs";
import {
  idleDecision,
  MIC_CONSTRAINTS,
  normalizeSpeed,
  resumeHistory,
  type RealtimeClientDeps,
} from "@/lib/tutor/realtime/use-realtime-tutor";
import {
  buildRealtimeInstructions,
  VOICE_MIXED_TEACHING_RULE,
  VOICE_OPENER_BAN,
  VOICE_RESUME_RULE,
  VOICE_RHYTHM_RULE,
  VOICE_SUCCESSIVE_TURNS_RULE,
} from "@/lib/tutor/realtime-instructions";
import { TOPIC_FREEDOM_RULE } from "@/lib/teacher/topic-freedom";
import {
  connectRealtimeSession,
  createBodySchema,
  createRealtimeSession,
  endRealtimeSession,
  REALTIME_RESUME_MAX,
  type MinuteChargeInput,
  type RealtimeDeps,
} from "@/lib/tutor/realtime/session";
import { memoryStore, type RealtimeStore } from "@/lib/tutor/realtime/store";
import type { DeductResult } from "@/lib/credits/service";
import {
  isVoiceConversationTitle,
  VOICE_RECAP_CARDS_CREDITS,
  VOICE_RECAP_CARDS_LABEL,
  VOICE_RECAP_QUIZ_CREDITS,
  VOICE_RECAP_QUIZ_LABEL,
  voiceRecapHrefs,
  voiceRecapTopic,
} from "@/lib/tutor/realtime/voice-recap";
import { conversationSourceText, CONVERSATION_SOURCE_MIN_TEACHER_CHARS } from "@/lib/tutor/realtime/conversation-source";
import { conversationTeacherSource } from "@/lib/learning/studio-teacher-source";

const read = (path: string) => readFileSync(path, "utf8");

const baseInput = {
  name: "Elif",
  calibration: "",
  context: "",
  prep: { title: "TYT Matematik", daysLeft: 12 },
  history: [],
  trial: false,
  terms: ["Türev", "Limit"],
};

/* ---------------------------------------------------------------- 1A. konu kilidi */

describe("1A. konu kilidi yok", () => {
  it("kural sesli öğretmenin talimatının EN BAŞINDA; aktif hazırlık yalnız arka plan; açılış hazırlıktan konu önermez", () => {
    const text = buildRealtimeInstructions(baseInput);
    expect(text.startsWith(TOPIC_FREEDOM_RULE)).toBe(true);
    expect(TOPIC_FREEDOM_RULE).toContain("DERHAL bırak");
    expect(TOPIC_FREEDOM_RULE).toContain("kullanıcı tekrar istemedikçe eski konuya geri dönme");
    expect(text).toContain("AKTİF HAZIRLIK (yalnız arka plan bilgisi): TYT Matematik (sınava 12 gün var)");
    expect(text).toContain("değilse bu satırı yok say");
    expect(text).not.toContain("kendi sınav konularına dönmeyi");
    expect(text).not.toContain("bu hazırlığın bağlamında konuşuyor");
    expect(text).not.toContain('"TYT Matematik" hazırlığından bir başlangıç öner');
    expect(text).toContain("ÖĞRENCİNİN KAYITLI KONULARI (yalnız belirsiz duyduğun bir terimi çözmek için");
  });

  it("yazıya döküm ipucu aktif dersi dayatmaz; her dersten soru gelebileceğini söyler", () => {
    const prompt = buildTranscriptionPrompt(["Türev", "Limit"]);
    expect(prompt).not.toContain("Aktif ders");
    expect(prompt).not.toContain("sınav konularını soruyor");
    expect(prompt).toContain("her dersten ve gündelik konulardan");
    expect(prompt).toContain("başka bir konuya benzetme");
    expect(prompt).toContain("Türev");
  });

  it("ana öğretmen sohbeti: kural sistem isteminin başında (hazırlık sohbetinde değil)", () => {
    const route = read("src/app/api/ai/chat/route.ts");
    expect(route).toContain("${rest.prepId ? \"\" : `${TOPIC_FREEDOM_RULE}\\n\\n`}${SYSTEM_GUARDRAIL}");
    expect(read("src/lib/teacher/active-prep.ts")).not.toContain("AKTİF HAZIRLIK DAVETİ");
  });
});

/* ---------------------------------------------------------------- 1B. ardışık sözler */

describe("1B. ardışık sözler", () => {
  it("öğretmen konuşmaya başlamadan öğrenci yeniden konuşursa: cevap iptal, duyulmamış cevap silinir, iki cümle de kalır", () => {
    const engine = new RealtimeEngine();
    engine.handle({ type: "conversation.item.added", item: { id: "u1", type: "message", role: "user" } });
    engine.handle({ type: "conversation.item.input_audio_transcription.completed", item_id: "u1", transcript: "Bir sorum var." });
    engine.handle({ type: "response.created", response: { id: "r1" } });
    engine.handle({ type: "conversation.item.added", item: { id: "a1", type: "message", role: "assistant" } });
    engine.handle({ type: "response.output_audio_transcript.delta", item_id: "a1", delta: "Tabii, sor" });
    const interrupt = engine.handle({ type: "input_audio_buffer.speech_started" });
    expect(interrupt).toContainEqual({ type: "send", event: { type: "response.cancel" } });
    // Ses henüz çalmıyordu: tampon temizliği gerekmez.
    expect(interrupt).not.toContainEqual({ type: "send", event: { type: "output_audio_buffer.clear" } });
    const done = engine.handle({
      type: "response.done",
      response: { id: "r1", status: "cancelled", output: [{ id: "a1", type: "message" }] },
    });
    expect(done).toContainEqual({ type: "send", event: { type: "conversation.item.delete", item_id: "a1" } });
    engine.handle({ type: "conversation.item.added", item: { id: "u2", type: "message", role: "user" } });
    engine.handle({ type: "conversation.item.input_audio_transcription.completed", item_id: "u2", transcript: "Türev nedir?" });
    expect(engine.transcriptForEnd().turns).toEqual([
      { role: "user", text: "Bir sorum var." },
      { role: "user", text: "Türev nedir?" },
    ]);
  });

  it("öğretmen konuşurken araya girilirse: iptal + ses kuyruğu temizlenir; duyulan söz silinmez", () => {
    const engine = new RealtimeEngine();
    engine.handle({ type: "response.created", response: { id: "r2" } });
    engine.handle({ type: "output_audio_buffer.started" });
    const effects = engine.handle({ type: "input_audio_buffer.speech_started" });
    expect(effects).toContainEqual({ type: "send", event: { type: "response.cancel" } });
    expect(effects).toContainEqual({ type: "send", event: { type: "output_audio_buffer.clear" } });
    expect(effects).toContainEqual({ type: "audio", state: "interrupted" });
    const done = engine.handle({ type: "response.done", response: { id: "r2", output: [{ id: "a2", type: "message" }] } });
    expect(JSON.stringify(done)).not.toContain("conversation.item.delete");
  });

  it("talimat: öğrencinin son sözden bu yana söylediği BÜTÜN cümlelere tek cevap", () => {
    const text = buildRealtimeInstructions(baseInput);
    expect(text).toContain(VOICE_SUCCESSIVE_TURNS_RULE);
    expect(VOICE_SUCCESSIVE_TURNS_RULE).toContain("BÜTÜN");
    expect(VOICE_SUCCESSIVE_TURNS_RULE).toContain("ilk cümleyi unutma");
  });
});

/* ---------------------------------------------------------------- 2. ritim ve ses algılama */

describe("2. hoca ritmi, ses algılama", () => {
  it("2-4 kısa cümle + doğal pas, detay istenince derin; formül konuşur gibi; numaralandırma ve robotik açılış yok", () => {
    const text = buildRealtimeInstructions(baseInput);
    for (const rule of [VOICE_RHYTHM_RULE, VOICE_MIXED_TEACHING_RULE, VOICE_OPENER_BAN]) expect(text).toContain(rule);
    expect(VOICE_RHYTHM_RULE).toContain("Buraya kadar oturdu mu, bir örnekle pekiştirelim mi?");
    expect(VOICE_RHYTHM_RULE).toContain("detaylı anlat");
    expect(text).toContain("\"x kare\"");
    expect(text).toContain("'ikide bir'");
    expect(text).toContain("'kök içinde a'");
    expect(text).toContain("numaralandırma");
    expect(VOICE_OPENER_BAN).toContain("Harika bir soru!");
    expect(VOICE_OPENER_BAN).toContain("Tabii ki memnuniyetle!");
    expect(VOICE_MIXED_TEACHING_RULE).toContain("önce TEK bir ipucu");
  });

  it("ses algılama 1100 ms sessizlik, 450 ms baş payı, dil tr; mikrofon yankı giderme, gürültü bastırma, otomatik kazanç", () => {
    expect(REALTIME_VAD_SILENCE_MS).toBe(1100);
    expect(REALTIME_VAD_PREFIX_MS).toBe(450);
    expect(REALTIME_TRANSCRIBE_LANGUAGE).toBe("tr");
    const { input } = realtimeSessionConfig({ instructions: "x" }).audio;
    expect(input.transcription.language).toBe("tr");
    expect(input.turn_detection).toMatchObject({ type: "server_vad", silence_duration_ms: 1100, prefix_padding_ms: 450 });
    expect(MIC_CONSTRAINTS.audio).toMatchObject({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
  });
});

/* ---------------------------------------------------------------- 3. tahta: Formül / Özet kartı */

describe("3. Formül / Özet kartı", () => {
  it("özet kartı maddeleri ve formül ortak bileşenle; ekranda ham _ ^ $ kalmaz", () => {
    const { container } = render(
      <>
        <RealtimeBoardCard card={{ id: "c1", kind: "summary", title: "Türev özeti", body: "Eğim demektir\nx^2 türevi 2x olur" }} />
        <RealtimeBoardCard card={{ id: "c2", kind: "formula", title: "Pisagor", body: "$a^2+b^2=c^2$" }} />
      </>,
    );
    expect(screen.getByText("Özet")).toBeTruthy();
    expect(container.querySelectorAll(".cx-rv-card-list li")).toHaveLength(2);
    const text = container.textContent ?? "";
    expect(text).not.toContain("$");
    expect(text).not.toContain("^");
    cleanup();
  });
});

/* ---------------------------------------------------------------- 4. ayarlar ve sunucu */

describe("4. ses ve hız ayarı, sunucu doğrulaması", () => {
  it("ayar okunuşu: bozuk ya da bilinmeyen değer varsayılana düşer", () => {
    expect(parseVoicePrefs(null)).toEqual({ voice: "marin", speed: 1, pushToTalk: false });
    expect(parseVoicePrefs('{"voice":"cedar","speed":1.15,"pushToTalk":true}')).toEqual({ voice: "cedar", speed: 1.15, pushToTalk: true });
    expect(parseVoicePrefs('{"voice":"alloy","speed":3}')).toEqual({ voice: "marin", speed: 1, pushToTalk: false });
    expect(parseVoicePrefs("{bozuk")).toEqual({ voice: "marin", speed: 1, pushToTalk: false });
    expect(normalizeSpeed(0.9)).toBe(0.9);
    expect(normalizeSpeed(2)).toBe(1);
  });

  it("oturum ayarı ses ve hızı listeden alır; sunucu yalnız Kadın Hoca / Erkek Hoca seslerini kabul eder", () => {
    const output = realtimeSessionConfig({ instructions: "x", voice: "cedar", speed: 1.15 }).audio.output;
    expect(output).toEqual({ voice: "cedar", speed: 1.15 });
    expect(realtimeVoice("alloy")).toBe("marin");
    expect(realtimeSpeed(1.4)).toBe(1);
    expect(createBodySchema.safeParse({ sdp: "v=0\r\nx-teklif", voice: "alloy" }).success).toBe(false);
    expect(createBodySchema.safeParse({ sdp: "v=0\r\nx-teklif", voice: "cedar", speed: 0.9 }).success).toBe(true);
  });
});

/* ---------------------------------------------------------------- 4. yeniden bağlanma: sunucu (ek kredi yok) */

const service = {} as SupabaseClient;
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SDP = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\n";

function serverHarness() {
  const clock = { now: 1_000_000 };
  const store: RealtimeStore = memoryStore();
  const charged: string[] = [];
  /** Yanıttan sonraki işler (bekçi, eski çağrının kapatılması) biriktirilir; test isterse çalıştırır. */
  const scheduled: (() => Promise<void>)[] = [];
  let seq = 0;
  let calls = 0;
  const deps: RealtimeDeps = {
    store,
    apiKey: "sk-test",
    now: () => clock.now,
    newId: () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
    schedule: (task) => {
      scheduled.push(task);
    },
    sleep: async (ms) => {
      clock.now += ms;
    },
    access: vi.fn(async () => ({ kind: "paid" as const })),
    balance: vi.fn(async () => 100),
    charge: vi.fn(async (_s: SupabaseClient, input: MinuteChargeInput): Promise<DeductResult> => {
      charged.push(input.key);
      return { ok: true, alreadyProcessed: false, charged: REALTIME_MINUTE_CREDITS, exempt: false, fromPeriod: 15, fromBonus: 0, balance: 85 };
    }),
    refund: vi.fn(async () => ({ ok: true, refunded: 0 })),
    loadContext: vi.fn(async (_s, _u, input) => ({
      instructions: input.resumed ? "talimat (devam)" : "talimat",
      conversationId: input.conversationId,
      prepId: input.prepId,
    })),
    createCall: vi.fn(async () => ({ ok: true as const, answer: "v=0\r\nanswer", callId: `rtc_call${++calls}` })),
    hangup: vi.fn(async () => true),
    saveConversation: vi.fn(async () => "conv-1"),
    recordUsage: vi.fn(async () => undefined),
  };
  return { deps, clock, store, charged, scheduled };
}

describe("4. yeniden bağlanma: aynı oturum, ek dakika ve kredi yok", () => {
  it("bağlantı koptu → yeni çağrı aynı oturuma bağlanır; kredi yalnız ilk dakikada bir kez düşer, eski çağrı kapanır", async () => {
    const h = serverHarness();
    const opened = await createRealtimeSession(service, h.deps, { userId: USER, body: { sdp: SDP, voice: "cedar" } });
    expect(opened.body.ok).toBe(true);
    const sessionId = opened.body.ok ? opened.body.sessionId : "";
    await connectRealtimeSession(service, h.deps, { userId: USER, body: { sessionId } });
    expect(h.charged).toEqual([`live_voice:${sessionId}:min:1`]);
    h.clock.now += 20_000;
    const resumed = await createRealtimeSession(service, h.deps, {
      userId: USER,
      body: { sdp: SDP, resumeSessionId: sessionId, speed: 1.15 },
    });
    expect(resumed.status).toBe(200);
    expect(resumed.body).toMatchObject({ ok: true, sessionId, resumed: true });
    // Ek kredi yok; /connected yeniden çağrılsa da ilk dakika ikinci kez düşmez.
    await connectRealtimeSession(service, h.deps, { userId: USER, body: { sessionId } });
    expect(h.charged).toEqual([`live_voice:${sessionId}:min:1`]);
    // Oturumun sesi korunur; talimat devam kuralıyla; eski çağrı kapanır, yenisi kaydedilir.
    const second = (h.deps.createCall as ReturnType<typeof vi.fn>).mock.calls[1]![0] as {
      session: { instructions: string; audio: { output: { voice: string; speed: number } } };
    };
    expect(second.session.audio.output).toEqual({ voice: "cedar", speed: 1.15 });
    expect(second.session.instructions).toBe("talimat (devam)");
    const state = await h.store.get(sessionId);
    expect(state.ok && state.value?.callId).toBe("rtc_call2");
    expect(state.ok && state.value?.reconnects).toBe(1);
    // Yanıttan sonraki işler: eski çağrı kapatılır.
    for (const task of h.scheduled.splice(0)) await task();
    expect(h.deps.hangup).toHaveBeenCalledWith("sk-test", "rtc_call1");
  });

  it("bağlanmamış, kapanmış, başkasının ya da sınırı aşmış oturum yeniden açılmaz", async () => {
    const h = serverHarness();
    const opened = await createRealtimeSession(service, h.deps, { userId: USER, body: { sdp: SDP } });
    const sessionId = opened.body.ok ? opened.body.sessionId : "";
    const resume = (userId = USER) =>
      createRealtimeSession(service, h.deps, { userId, body: { sdp: SDP, resumeSessionId: sessionId } });
    expect((await resume()).status).toBe(409);
    await connectRealtimeSession(service, h.deps, { userId: USER, body: { sessionId } });
    expect((await resume(OTHER)).status).toBe(404);
    const state = await h.store.get(sessionId);
    if (state.ok && state.value) {
      state.value.reconnects = REALTIME_RESUME_MAX;
      await h.store.put(state.value);
    }
    expect((await resume()).status).toBe(409);
    if (state.ok && state.value) {
      state.value.reconnects = 0;
      await h.store.put(state.value);
    }
    await endRealtimeSession(service, h.deps, {
      userId: USER,
      body: { sessionId, reason: "user", connected: true, turns: [] },
    });
    expect((await resume()).status).toBe(409);
    expect(h.charged).toHaveLength(1);
  });

  it("sessizlikle kapanış (idle) teknik kopma sayılmaz: ilk dakika iade edilmez", async () => {
    const h = serverHarness();
    const opened = await createRealtimeSession(service, h.deps, { userId: USER, body: { sdp: SDP } });
    const sessionId = opened.body.ok ? opened.body.sessionId : "";
    await connectRealtimeSession(service, h.deps, { userId: USER, body: { sessionId } });
    h.clock.now += 2_000;
    const ended = await endRealtimeSession(service, h.deps, {
      userId: USER,
      body: { sessionId, reason: "idle", connected: true, turns: [] },
    });
    expect(ended.body).toMatchObject({ ok: true, chargedMinutes: 1 });
    expect(h.deps.refund).not.toHaveBeenCalled();
  });
});

/* ---------------------------------------------------------------- istemci: sahte WebRTC */

class FakeChannel {
  readyState = "connecting";
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = "closed";
  }
  open() {
    this.readyState = "open";
    this.onopen?.();
  }
  emit(event: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
}

class FakePeer {
  static all: FakePeer[] = [];
  channel = new FakeChannel();
  connectionState = "new";
  ontrack: ((event: unknown) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  remote: unknown = null;
  closed = false;
  constructor() {
    FakePeer.all.push(this);
  }
  static get last(): FakePeer {
    return FakePeer.all[FakePeer.all.length - 1]!;
  }
  addTrack() {}
  createDataChannel() {
    return this.channel;
  }
  async createOffer() {
    return { type: "offer", sdp: "v=0\r\noffer" };
  }
  async setLocalDescription() {}
  async setRemoteDescription(description: unknown) {
    this.remote = description;
  }
  close() {
    this.closed = true;
  }
  fail() {
    this.connectionState = "failed";
    this.onconnectionstatechange?.();
  }
}

type Call = { url: string; body: Record<string, unknown> | null };

function clientDeps() {
  const calls: Call[] = [];
  const track = { enabled: true, stop: vi.fn() };
  const clock = { now: 0 };
  const deps: Partial<RealtimeClientDeps> = {
    now: () => clock.now,
    getUserMedia: vi.fn(async () => ({ getAudioTracks: () => [track], getTracks: () => [track] }) as unknown as MediaStream),
    createPeerConnection: () => new FakePeer() as unknown as RTCPeerConnection,
    createAudio: () => ({ play: vi.fn(async () => undefined), pause: vi.fn(), srcObject: null }) as unknown as HTMLAudioElement,
    createAudioContext: () => null,
    fetch: vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      calls.push({ url: String(url), body });
      if (String(url).endsWith("/end")) return new Response(JSON.stringify({ ok: true, conversationId: "conv-9", seconds: 10, chargedMinutes: 1, saved: true }));
      if (String(url).endsWith("/connected")) {
        return new Response(JSON.stringify({ ok: true, minute: 1, paidSeconds: 60, balance: 85, nextAffordable: true }));
      }
      if (String(url).endsWith("/tick")) {
        return new Response(JSON.stringify({ ok: true, minute: 2, paidSeconds: 120, balance: 70, nextAffordable: true }));
      }
      return new Response(
        JSON.stringify({
          ok: true,
          sessionId: "s-1",
          sdp: "v=0\r\nanswer",
          access: "paid",
          minuteSeconds: 60,
          minuteCredits: 15,
          warnSeconds: 15,
          maxSeconds: 1800,
          tickLeadSeconds: 0,
          boardCardMax: 6,
          ...(body?.resumeSessionId ? { resumed: true } : {}),
        }),
      );
    }) as unknown as typeof fetch,
  };
  return { deps, calls, track, clock };
}

const sentEvents = (channel: FakeChannel) => channel.sent.map((data) => JSON.parse(data) as Record<string, unknown>);

async function connected(view: ReturnType<typeof clientDeps>) {
  await waitFor(() => expect(FakePeer.last?.remote).toBeTruthy());
  act(() => FakePeer.last.channel.open());
  await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(true));
  return FakePeer.last.channel;
}

describe("istemci: ayarlar, bas-konuş, yeniden bağlanma, sessizlik, fotoğraf", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    FakePeer.all = [];
    window.localStorage.clear();
  });
  afterEach(async () => {
    cleanup();
    vi.useRealTimers();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  it("kayıtlı ses ve hız yeni görüşmeye gider; hız görüşme sürerken session.update ile değişir; ses sonraki görüşmede", async () => {
    window.localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify({ voice: "cedar", speed: 0.9, pushToTalk: false }));
    const view = clientDeps();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    const channel = await connected(view);
    expect(view.calls[0]!.body).toMatchObject({ voice: "cedar", speed: 0.9 });
    fireEvent.click(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
    fireEvent.click(screen.getByRole("radio", { name: /Hızlı/ }));
    expect(sentEvents(channel)).toContainEqual({ type: "session.update", session: { type: "realtime", audio: { output: { speed: 1.15 } } } });
    expect(JSON.parse(window.localStorage.getItem(VOICE_PREFS_KEY)!)).toMatchObject({ speed: 1.15, voice: "cedar" });
    fireEvent.click(screen.getByRole("radio", { name: "Kadın Hoca" }));
    expect(screen.getByText(NEXT_CALL_NOTE)).toBeTruthy();
    // Ses bu görüşmede değişmez: yeni session.update'te ses yok.
    expect(channel.sent.some((data) => data.includes('"voice"'))).toBe(false);
    // Esc menüyü kapatır, odak düğmeye döner.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: VOICE_SETTINGS_LABEL })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
  });

  it("Bas-Konuş: açılınca sunucu ses algılaması kapanır ve mikrofon kapanır; basılı tutunca konuşur, bırakınca cevap istenir", async () => {
    const view = clientDeps();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    const channel = await connected(view);
    fireEvent.click(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
    fireEvent.click(screen.getByRole("switch", { name: "Bas-Konuş" }));
    expect(sentEvents(channel)).toContainEqual({
      type: "session.update",
      session: { type: "realtime", audio: { input: { turn_detection: null } } },
    });
    expect(view.track.enabled).toBe(false);
    const hold = screen.getByRole("button", { name: PTT_HOLD_LABEL });
    fireEvent.pointerDown(hold, { pointerId: 1 });
    expect(view.track.enabled).toBe(true);
    expect(sentEvents(channel)).toContainEqual({ type: "input_audio_buffer.clear" });
    view.clock.now += 800;
    fireEvent.pointerUp(hold, { pointerId: 1 });
    expect(view.track.enabled).toBe(false);
    const events = sentEvents(channel);
    expect(events).toContainEqual({ type: "input_audio_buffer.commit" });
    expect(events.filter((event) => event.type === "response.create").length).toBeGreaterThanOrEqual(2);
    // Tuşa basmak menüyü kapattı (dışarı dokunuş); yeniden açıp kapatınca sunucu ses algılaması geri gelir (1100 ms).
    expect(screen.queryByRole("switch", { name: "Bas-Konuş" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
    fireEvent.click(screen.getByRole("switch", { name: "Bas-Konuş" }));
    expect(JSON.stringify(sentEvents(channel).at(-1))).toContain('"silence_duration_ms":1100');
    expect(view.track.enabled).toBe(true);
  });

  it("bağlantı koparsa 'Yeniden bağlanılıyor...', aynı oturuma bağlanır; konuşma aktarılır; ikinci kez /connected (kredi) yok", async () => {
    const view = clientDeps();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    const channel = await connected(view);
    act(() => {
      channel.emit({ type: "conversation.item.added", item: { id: "u1", type: "message", role: "user" } });
      channel.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "u1", transcript: "Limit nedir?" });
    });
    const first = FakePeer.last;
    act(() => first.fail());
    expect(await screen.findByText(REALTIME_RECONNECTING_TEXT)).toBeTruthy();
    expect(first.closed).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_100);
    });
    await waitFor(() => expect(view.calls.some((call) => call.body?.resumeSessionId === "s-1")).toBe(true));
    await waitFor(() => expect(FakePeer.last).not.toBe(first));
    await waitFor(() => expect(FakePeer.last.remote).toBeTruthy());
    act(() => FakePeer.last.channel.open());
    const resumed = sentEvents(FakePeer.last.channel);
    expect(resumed).toContainEqual(
      expect.objectContaining({
        type: "conversation.item.create",
        item: expect.objectContaining({ role: "user", content: [{ type: "input_text", text: "Limit nedir?" }] }),
      }),
    );
    // Öğrencinin son sözü cevapsızdı: öğretmen cevap verir.
    expect(resumed).toContainEqual({ type: "response.create" });
    await waitFor(() => expect(screen.queryByText(REALTIME_RECONNECTING_TEXT)).toBeNull());
    expect(view.calls.filter((call) => call.url.endsWith("/connected"))).toHaveLength(1);
  });

  it("45 sn sessizlikte uyarı ve 'Devam et'; 60 sn'de görüşme temizce kapanır ve kaydedilir", async () => {
    const view = clientDeps();
    const onEnded = vi.fn();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={onEnded} deps={view.deps} />);
    await connected(view);
    view.clock.now = 46_000;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(await screen.findByText(REALTIME_IDLE_WARNING)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: IDLE_CONTINUE_LABEL }));
    await waitFor(() => expect(screen.queryByText(REALTIME_IDLE_WARNING)).toBeNull());
    expect(view.calls.some((call) => call.url.endsWith("/end"))).toBe(false);
    view.clock.now = 46_000 + 61_000;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await waitFor(() => expect(view.calls.find((call) => call.url.endsWith("/end"))?.body).toMatchObject({ reason: "idle" }));
    await waitFor(() => expect(onEnded).toHaveBeenCalledWith(expect.objectContaining({ reason: "idle" })));
    expect(idleDecision(44)).toBe("ok");
    expect(idleDecision(45)).toBe("warn");
    expect(idleDecision(60)).toBe("end");
    expect(REALTIME_IDLE_WARNING).toBe("Hâlâ orada mısın? 15 sn içinde kredini korumak için görüşme kapanacak.");
    expect(REALTIME_IDLE_ENDED).toContain("kaydedildi");
  });

  it(`görüşmede en çok ${REALTIME_IMAGE_MAX} fotoğraf (dakikaya dahil); fazlası nazikçe reddedilir`, async () => {
    const view = clientDeps();
    const { container } = render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    const channel = await connected(view);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const sendOne = async () => {
      const file = new File(["x"], "soru.jpg", { type: "image/jpeg" });
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      await act(async () => {
        fireEvent.change(input);
        await vi.advanceTimersByTimeAsync(10);
      });
    };
    for (let index = 0; index < REALTIME_IMAGE_MAX; index += 1) await sendOne();
    await waitFor(() =>
      expect(sentEvents(channel).filter((event) => JSON.stringify(event).includes('"input_image"'))).toHaveLength(REALTIME_IMAGE_MAX),
    );
    expect(screen.getByRole("button", { name: "Görsel ekle (kalan 0)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Görsel ekle (kalan 0)" }));
    expect(await screen.findByText(IMAGE_LIMIT_TEXT)).toBeTruthy();
    // Görsel kredi ucu yok: yalnız oturum, bağlantı ve dakika istekleri.
    expect(view.calls.every((call) => /realtime-session(\/connected|\/tick|\/end)?$/.test(call.url))).toBe(true);
  });

  it("yeniden bağlanmada konuşmanın son satırları kısaltılarak aktarılır; görsel not olur", () => {
    const history = resumeHistory([
      { role: "user", text: "📷 Fotoğraf" },
      { role: "assistant", text: "a".repeat(900) },
    ]);
    expect(history[0]).toEqual({ role: "user", text: "(Öğrenci bu noktada bir fotoğraf paylaştı.)" });
    expect(history[1]!.text.length).toBeLessThanOrEqual(600);
  });
});

/* ---------------------------------------------------------------- 5. görüşme sonu kısayolları */

describe("5. görüşme sonu: Kartlar ve Konu Testi kısayolları", () => {
  afterEach(() => cleanup());

  it("etiketler kredi tablosundan (Kartlar 3, Konu Testi 4); tıklanana kadar istek yok", () => {
    expect(VOICE_RECAP_CARDS_CREDITS).toBe(3);
    expect(VOICE_RECAP_QUIZ_CREDITS).toBe(4);
    expect(VOICE_RECAP_CARDS_LABEL).toBe("Bu konuşmadan Kartlar üret · 3 Kredi");
    expect(VOICE_RECAP_QUIZ_LABEL).toBe("Konu Testi çıkar · 4 Kredi");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<VoiceRecapChips conversationId="33333333-3333-4333-8333-333333333333" />);
    const cards = screen.getByRole("link", { name: VOICE_RECAP_CARDS_LABEL });
    const quiz = screen.getByRole("link", { name: VOICE_RECAP_QUIZ_LABEL });
    expect(cards.getAttribute("href")).toBe("/studio/flashcard?sohbet=33333333-3333-4333-8333-333333333333&baslat=1");
    expect(quiz.getAttribute("href")).toBe("/studio/quiz?sohbet=33333333-3333-4333-8333-333333333333&baslat=1");
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect(voiceRecapHrefs("x").cards).toContain("baslat=1");
  });

  it("geçmişte sesli görüşme kaydı tanınır; konu başlıktan; sohbet listesi ve sohbet akışı çipleri çizer", () => {
    expect(isVoiceConversationTitle("Sesli görüşme · Türev nedir?")).toBe(true);
    expect(isVoiceConversationTitle("Sesli görüşme")).toBe(true);
    expect(isVoiceConversationTitle("Türev çalışması")).toBe(false);
    expect(voiceRecapTopic("Sesli görüşme · Türev nedir?")).toBe("Türev nedir?");
    expect(voiceRecapTopic("Sesli görüşme")).toBe("Sesli görüşme");
    expect(read("src/components/parity/sohbetler-list.tsx")).toContain("isVoiceConversationTitle(conversation.title)");
    const panel = read("src/components/chat/chat-panel.tsx");
    expect(panel).toContain("<VoiceRecapChips conversationId={voiceRecap.conversationId} />");
    expect(panel).toContain("setVoiceRecap(result.conversationId && last ?");
  });

  it("kaynak sohbet metni: roller etiketli, öğretmenin anlattığı yetmezse kaynak sayılmaz", () => {
    const long = "Türev bir fonksiyonun anlık değişim hızıdır; grafikte teğetin eğimini verir. ".repeat(3);
    const result = conversationSourceText([
      { role: "user", content: "Türev nedir?" },
      { role: "assistant", content: long },
      { role: "system", content: "gizli" },
    ]);
    expect(result.text).toContain("Öğrenci: Türev nedir?");
    expect(result.text).toContain("Öğretmen: Türev bir fonksiyonun");
    expect(result.text).not.toContain("gizli");
    expect(result.teacherChars).toBeGreaterThanOrEqual(CONVERSATION_SOURCE_MIN_TEACHER_CHARS);
    expect(conversationSourceText([{ role: "assistant", content: "Kısa." }]).teacherChars).toBeLessThan(
      CONVERSATION_SOURCE_MIN_TEACHER_CHARS,
    );
    expect(conversationTeacherSource("metin")).toMatchObject({ mode: "document", pages: [{ page: 1, text: "metin" }] });
    expect(sourceNotice({ kind: "conversation" })).toBe(CONVERSATION_SOURCE_NOTICE);
  });

  it("üretim uçları sohbet kaynağını mevcut kredi akışıyla kullanır; sahiplik sunucuda", () => {
    const cards = read("src/app/api/learning/flashcards/generate/route.ts");
    expect(cards).toContain("conversationId: z.string().uuid().optional()");
    expect(cards).toContain("loadConversationSource(service, { userId, conversationId })");
    expect(cards).toContain('actionCode: "FLASHCARD_GENERATE"');
    const quiz = read("src/app/api/learning/quiz/generate/route.ts");
    expect(quiz).toContain("loadConversationSource(service, { userId, conversationId })");
    expect(quiz).toContain("sourceExcerpt: conversation?.text ?? docContext?.excerpt");
    const source = read("src/lib/tutor/realtime/conversation-source.ts");
    expect(source).toContain('.eq("user_id", input.userId)');
    expect(source).toContain('.is("deleted_at", null)');
  });

  it("stüdyonun tek seferlik başlatması: baslat adresten silinir (yenilemede ikinci kredi yok)", () => {
    window.history.replaceState(null, "", "/studio/quiz?sohbet=abc&baslat=1");
    expect(consumeAutoStartParam()).toBe(true);
    expect(window.location.search).toBe("?sohbet=abc");
    expect(consumeAutoStartParam()).toBe(false);
  });
});

/* ---------------------------------------------------------------- dil */

describe("öğrenciye dönük yeni metinlerde 'yapay zeka' / 'AI' yok", () => {
  it("yeni ve değişen arayüz dosyaları", () => {
    for (const path of [
      "src/components/chat/realtime/realtime-voice-settings.tsx",
      "src/components/chat/realtime/voice-recap-chips.tsx",
      "src/lib/tutor/realtime/voice-recap.ts",
      "src/lib/tutor/realtime/config.ts",
    ]) {
      const text = read(path);
      expect(text, path).not.toMatch(/yapay zek[aâ]/i);
      expect(text, path).not.toMatch(/\bAI\b/);
    }
    expect(VOICE_RESUME_RULE).toContain("Selam verme");
  });
});
