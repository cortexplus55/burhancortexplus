// @vitest-environment jsdom
/**
 * Canlı Sesli Öğretmen pro kalite (4 Aralık 2026, Burhan). Bekçiler:
 *   1A. konu kilidi yok: kural talimatın ve ana sohbet isteminin en başında; aktif hazırlık yalnız arka plan; yazıya
 *       döküm ipucu "Aktif ders" dayatmaz;
 *   1B. ardışık sözler: öğrenci yeniden konuşunca erken cevap iptal edilir, ses temizlenir, öğrencinin iki cümlesi de kalır;
 *       hiç duyulmamış cevap konuşmadan silinir;
 *   2.  ritim, karma öğretim, robotik açılış yasağı; ses algılama 1100 ms, "tr", mikrofon bayrakları;
 *   3.  görüşmede fotoğraf (dakikaya dahil, en çok 10), Formül / Özet kartı ortak bileşenle;
 *   4.  ses (sonraki görüşmede) ve hız (sonraki sözde) ayarı, Bas-Konuş, söz yalnız ödenen sürede (ek kredi yok);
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
  REALTIME_VAD_PREFIX_MS,
  REALTIME_VAD_SILENCE_MS,
  VOICE_MERGE_GAP_MS,
  VOICE_STT_LANGUAGE,
  realtimeVoice,
} from "@/lib/tutor/realtime/config";
import { buildTranscriptionPrompt } from "@/lib/tutor/realtime/stt-prompt";
import { normalizeTurnSpeed, parseVoicePrefs, writeVoicePrefs, VOICE_PREFS_KEY } from "@/lib/tutor/realtime/voice-prefs";
import {
  idleDecision,
  MIC_CONSTRAINTS,
  normalizeSpeed,
} from "@/lib/tutor/realtime/use-realtime-tutor";
import { makeVoiceClient, speechReply } from "./helpers/voice-client";
import { buildVoiceInstructions, VOICE_MAIN_INSTRUCTION_LINES } from "@/lib/tutor/realtime-instructions";
import { TOPIC_FREEDOM_RULE } from "@/lib/teacher/topic-freedom";
import { LISTENING_REPAIR_RULE } from "@/lib/teacher/listening-repair";
import {
  connectRealtimeSession,
  createVoiceSession,
  endRealtimeSession,
  loadVoiceTurnState,
  voiceCreateBodySchema,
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

/* ---------------------------------------------------------------- 1A. konu kilidi */

describe("1A. konu kilidi yok", () => {
  it("kural sesli öğretmenin yönergesinin EN BAŞINDA; seçili hazırlık yalnız son satırda pasif bilgi; konu önerisi yok", () => {
    const text = buildVoiceInstructions({ prep: { title: "Seçili hazırlık", daysLeft: 12 }, mood: null });
    expect(text.startsWith(TOPIC_FREEDOM_RULE)).toBe(true);
    expect(TOPIC_FREEDOM_RULE).toContain("DERHAL bırak");
    expect(TOPIC_FREEDOM_RULE).toContain("kullanıcı tekrar istemedikçe eski konuya geri dönme");
    expect(text.split("\n\n").at(-1)).toBe(
      "PASİF BİLGİ (yalnız öğrenci bu bağlamdan söz ederse kullan): seçili sınav hazırlığı «Seçili hazırlık», sınava 12 gün.",
    );
    expect(text).not.toContain("kendi sınav konularına dönmeyi");
    expect(text).not.toContain("AKTİF HAZIRLIK");
    expect(text).not.toContain("KAYITLI KONULARI");
    expect(text).not.toContain("başlangıç öner");
  });

  it("yazıya döküm ipucu aktif dersi dayatmaz; her dersten soru gelebileceğini söyler", () => {
    const prompt = buildTranscriptionPrompt();
    expect(prompt).not.toContain("Aktif ders");
    expect(prompt).not.toContain("sınav konularını soruyor");
    expect(prompt).toContain("her dersten ve gündelik konulardan");
    expect(prompt).toContain("başka bir konuya benzetme");
  });

  it("ana öğretmen sohbeti: kural sistem isteminin başında (hazırlık sohbetinde değil); dinleme ve onarım kuralı da istemde", () => {
    const route = read("src/app/api/ai/chat/route.ts");
    expect(route).toContain("${rest.prepId ? \"\" : `${TOPIC_FREEDOM_RULE}\\n\\n`}${SYSTEM_GUARDRAIL}");
    expect(route).toContain("DİNLEME VE ONARIM (kesin): ${LISTENING_REPAIR_RULE}");
    expect(read("src/lib/teacher/active-prep.ts")).not.toContain("AKTİF HAZIRLIK DAVETİ");
    expect(buildVoiceInstructions({ prep: null, mood: null })).toContain(`DİNLEME VE ONARIM (kesin): ${LISTENING_REPAIR_RULE}`);
  });
});

/* ---------------------------------------------------------------- 1B. ardışık sözler */

describe("1B. ardışık sözler", () => {
  it("öğretmen konuşmadan 1,5 sn içinde gelen sözler tek mesajda birleşir; yönerge hepsine tek cevap ister", () => {
    // Birleşme ve araya girme davranışı `sesli-ogretmen-yazi-motoru-istemci.test.ts`'te (konuşma yöneticisi).
    expect(VOICE_MERGE_GAP_MS).toBe(1500);
    const lines = VOICE_MAIN_INSTRUCTION_LINES.join("\n");
    expect(lines).toContain("art arda söylediği cümleler tek mesajda gelir; hepsini birlikte oku ve tek, bütün bir cevap ver");
    expect(lines).toContain("Sözün kesildiyse yarıda kalan cevabı baştan tekrar etme");
  });
});

/* ---------------------------------------------------------------- 2. ritim ve ses algılama */

describe("2. hoca ritmi, ses algılama", () => {
  it("ana yönerge en çok 12 satır: 2-4 doğal cümle, sembol ve formül konuşma diliyle, robotik açılış yok", () => {
    expect(VOICE_MAIN_INSTRUCTION_LINES.length).toBeLessThanOrEqual(12);
    const lines = VOICE_MAIN_INSTRUCTION_LINES.join("\n");
    expect(lines).toContain("Cevaplar 2-4 doğal konuşma cümlesi olsun (detay istenirse uzat)");
    expect(lines).toContain("sembol ve formülleri konuşma diliyle doğal Türkçe oku");
    expect(lines).toContain("robotik kalıp açılışlar kullanma");
    expect(lines).toContain("İlk cümle kısa ve doğrudan olsun, hemen cevabı versin.");
  });

  it("ses algılama 1100 ms sessizlik, 450 ms baş payı, dil tr; mikrofon yankı giderme, gürültü bastırma, otomatik kazanç", () => {
    expect(REALTIME_VAD_SILENCE_MS).toBe(1100);
    expect(REALTIME_VAD_PREFIX_MS).toBe(450);
    expect(VOICE_STT_LANGUAGE).toBe("tr");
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
    expect(parseVoicePrefs(null)).toEqual({ voice: "marin", speed: 1, pushToTalk: true });
    expect(parseVoicePrefs('{"voice":"cedar","speed":1.15,"pushToTalk":true}')).toEqual({ voice: "cedar", speed: 1.15, pushToTalk: true });
    expect(parseVoicePrefs('{"voice":"alloy","speed":3}')).toEqual({ voice: "marin", speed: 1, pushToTalk: true });
    expect(parseVoicePrefs("{bozuk")).toEqual({ voice: "marin", speed: 1, pushToTalk: true });
    expect(normalizeSpeed(0.9)).toBe(0.9);
    expect(normalizeSpeed(2)).toBe(1);
  });

  it("sunucu yalnız Kadın Hoca / Erkek Hoca seslerini kabul eder; tur hızı listeden (0.9 / 1 / 1.15)", () => {
    expect(realtimeVoice("alloy")).toBe("marin");
    expect(realtimeVoice("cedar")).toBe("cedar");
    expect(normalizeTurnSpeed(1.15)).toBe(1.15);
    expect(normalizeTurnSpeed("0.9")).toBe(0.9);
    expect(normalizeTurnSpeed(1.4)).toBe(1);
    expect(voiceCreateBodySchema.safeParse({ voice: "alloy" }).success).toBe(false);
    expect(voiceCreateBodySchema.safeParse({ voice: "cedar", speed: 0.9 }).success).toBe(true);
  });
});

/* ---------------------------------------------------------------- 4. tur penceresi: sunucu (ek kredi yok) */

const service = {} as SupabaseClient;
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function serverHarness() {
  const clock = { now: 1_000_000 };
  const store: RealtimeStore = memoryStore();
  const charged: string[] = [];
  const scheduled: (() => Promise<void>)[] = [];
  let seq = 0;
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
      instructions: "yönerge",
      conversationId: input.conversationId,
      prepId: input.prepId,
      seedHistory: [],
      greeting: "Merhaba!",
    })),
    saveConversation: vi.fn(async () => "conv-1"),
  };
  return { deps, clock, store, charged, scheduled };
}

describe("4. tur penceresi: sözler yalnız ödenen sürede, her söz ek kredisiz", () => {
  it("oturumun sesi kayıtta; söz ancak ilk dakika ödendikten sonra ve ödenen sürede işlenir; başkasının oturumu reddedilir", async () => {
    const h = serverHarness();
    const opened = await createVoiceSession(service, h.deps, { userId: USER, body: { voice: "cedar" } });
    expect(opened.body.ok).toBe(true);
    const sessionId = opened.body.ok ? opened.body.sessionId : "";
    const state = await h.store.get(sessionId);
    expect(state.ok && state.value?.voice).toBe("cedar");
    expect((await loadVoiceTurnState(h.deps, { userId: USER, sessionId })).ok).toBe(false);
    await connectRealtimeSession(service, h.deps, { userId: USER, body: { sessionId } });
    expect((await loadVoiceTurnState(h.deps, { userId: USER, sessionId })).ok).toBe(true);
    expect((await loadVoiceTurnState(h.deps, { userId: OTHER, sessionId })).ok).toBe(false);
    // Söz başına kredi yok: yalnız ilk dakika düştü.
    for (let index = 0; index < 5; index += 1) await loadVoiceTurnState(h.deps, { userId: USER, sessionId });
    expect(h.charged).toEqual([`live_voice:${sessionId}:min:1`]);
    await endRealtimeSession(service, h.deps, { userId: USER, body: { sessionId, reason: "user", connected: true, turns: [] } });
    expect((await loadVoiceTurnState(h.deps, { userId: USER, sessionId })).ok).toBe(false);
  });

  it("sessizlikle kapanış (idle) teknik kopma sayılmaz: ilk dakika iade edilmez", async () => {
    const h = serverHarness();
    const opened = await createVoiceSession(service, h.deps, { userId: USER, body: {} });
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

/* ---------------------------------------------------------------- istemci: yazı tabanlı ses motoru (sahte uçlar) */

async function flush(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function connected(view: ReturnType<typeof makeVoiceClient>) {
  await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(true));
  // Selam sesle çalar; bitince öğretmen dinler.
  await waitFor(() => expect(view.turns().some((turn) => turn.kind === "greeting")).toBe(true));
  await waitFor(() => expect(view.sink.plays.length).toBeGreaterThan(0));
  await flush(0);
  act(() => view.sink.end());
  await flush(20);
}

describe("istemci: ayarlar, bas-konuş, yeniden deneme, sessizlik, fotoğraf", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.localStorage.clear();
  });
  afterEach(async () => {
    cleanup();
    vi.useRealTimers();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  it.each([
    ["Matematik · oran ve orantı", "Aras", "kısa adımlarla"],
    ["Tarih · kaynak karşılaştırma", "Duru", "benzetmelerle"],
  ])("4.2 · %s için öneri menüde kalır, başlangıç ve devam sesi Bilge", async (topic, name, why) => {
    writeVoicePrefs({ voice: "marin", speed: 1, pushToTalk: true });
    const view = makeVoiceClient();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps}
      sourceLabel={topic} sourceMode="mixed" prepId="p" />);
    await connected(view);
    expect(view.calls[0]!.body?.voice).toBe("marin");
    expect(screen.queryByText(new RegExp(why))).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
    const settings = screen.getByRole("dialog", { name: VOICE_SETTINGS_LABEL });
    expect(settings.textContent).toContain(name + " bu konuyu " + why);
    expect(screen.getByRole("radio", {name:/^Bilge/}).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", {name: name + ": sesini dinle"})).toBeTruthy();
    fireEvent.keyDown(document, { key:"Escape" });
    expect(JSON.parse(localStorage.getItem(VOICE_PREFS_KEY)!).voice).toBe("marin");
    expect(view.calls.filter(call => call.url.endsWith("/realtime-session"))).toHaveLength(1);
  });

  it.each([
    ["6. sınıf matematik · oran", "Aras", "aras", "cedar", "Oranı sadeleştirir misin?", "İki sayıyı da üçe böldük."],
    ["11. sınıf tarih · kaynaklar", "Duru", "duru", "coral", "İki kaynağın farkı ne?", "İkinci belge daha sonra yazılmış."],
  ])("K052 · %s önerisinin örneği ve elle seçim son soruyu ve ilerlemeyi korur", async (topic, name, id, voice, question, answer) => {
    writeVoicePrefs({ voice: "marin", speed: 1, pushToTalk: false });
    const samples: string[] = [];
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) {
      samples.push(this.getAttribute("src") ?? "");
    });
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const save = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ ok: true }));
    try {
      const view = makeVoiceClient({ turn: ({ kind }) => kind === "speech" ? speechReply(question, answer) : undefined });
      const conversationId = "33333333-3333-4333-8333-333333333333";
      render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps}
        conversationId={conversationId} sourceMode="mixed" sourceLabel={topic} prepId="p" />);
      await connected(view);
      expect(view.calls[0]!.body).toMatchObject({ conversationId, voice: "marin" });
      act(() => view.say());
      await waitFor(() => expect(view.sink.plays.length).toBe(2));
      await flush(20);
      act(() => view.sink.end());
      await flush(500);
      fireEvent.click(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
      expect(samples).toHaveLength(0);
      fireEvent.click(screen.getByRole("button", { name: name + ": sesini dinle" }));
      expect(samples).toEqual(["/ornek/ogretmen-" + id + ".mp3"]);
      expect(screen.getByRole("radio", { name: /^Bilge/ }).getAttribute("aria-checked")).toBe("true");
      fireEvent.click(screen.getByRole("radio", { name: new RegExp("^" + name) }));
      await waitFor(() => expect(save).toHaveBeenCalledWith("/api/teacher/character",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ character: id }) })));
      expect(screen.getByText(NEXT_CALL_NOTE)).toBeTruthy();
      expect(JSON.parse(localStorage.getItem(VOICE_PREFS_KEY)!).voice).toBe(voice);
      fireEvent.keyDown(document, { key: "Escape" });
      expect(pause).toHaveBeenCalled();
      act(() => view.say());
      await waitFor(() => expect(view.turns().filter(turn => turn.kind === "speech")).toHaveLength(2));
      expect(view.turns()[2]!.history.slice(-2)).toEqual([
        { role: "user", text: question },
        { role: "assistant", text: answer },
      ]);
      expect(view.calls.filter(call => call.url.endsWith("/realtime-session"))).toHaveLength(1);
    } finally {
      cleanup();
      play.mockRestore();
      pause.mockRestore();
      save.mockRestore();
    }
  });

  it("kayıtlı ses ve hız yeni görüşmeye gider; hız görüşme sürerken sonraki sözün seslendirmesine gider; ses sonraki görüşmede", async () => {
    writeVoicePrefs({ voice: "cedar", speed: 0.9, pushToTalk: false });
    const view = makeVoiceClient();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    await connected(view);
    expect(view.calls[0]!.body).toMatchObject({ voice: "cedar", speed: 0.9 });
    expect(view.turns()[0]).toMatchObject({ kind: "greeting", speed: "0.9" });
    fireEvent.click(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
    fireEvent.click(screen.getByRole("radio", { name: /Hızlı/ }));
    expect(JSON.parse(window.localStorage.getItem(VOICE_PREFS_KEY)!)).toMatchObject({ speed: 1.15, voice: "cedar" });
    // 10 Aralık 2026 (PR-3): "Kadın Hoca / Erkek Hoca" öğretmen karakterlerine döndü; eski "cedar" Aras, "marin" Bilge.
    expect(screen.getByRole("radio", { name: /^Aras/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /^Bilge/ }));
    expect(JSON.parse(window.localStorage.getItem(VOICE_PREFS_KEY)!)).toMatchObject({ voice: "marin" });
    expect(screen.getByText(NEXT_CALL_NOTE)).toBeTruthy();
    // Esc menüyü kapatır, odak düğmeye döner.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: VOICE_SETTINGS_LABEL })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
    act(() => view.say());
    await waitFor(() => expect(view.turns()[1]).toMatchObject({ kind: "speech", speed: "1.15" }));
    // Ses bu görüşmede değişmez: tur isteği ses taşımaz (oturumun sesi sunucuda).
    expect(view.calls.filter((call) => call.url.endsWith("/realtime-session")).map((call) => call.body?.voice)).toEqual(["cedar"]);
  });


  it.each([
    ["A1","0.9",false], ["B1","1",false], ["A1","1",true],
  ] as const)("K055 · %s hızı %s, önceki normal tercihi %s, pratikten çıkış ve elle seçim", async(level,speed,saved)=>{
    vi.stubEnv("NEXT_PUBLIC_BILGE_LABS","on");
    try {
      if (saved) writeVoicePrefs({voice:"marin",speed:1,pushToTalk:true});
      const initial=window.localStorage.getItem(VOICE_PREFS_KEY);
      const view = makeVoiceClient({turn: request=>{
        if(request.kind!=="speech") return;
        const text=request.priorText[0] ?? "İngilizce havalimanı diyaloğu yapalım";
        return speechReply(text, request.priorText.length ? "Tamam." : "May I see your passport and ticket, please?");
      }});
      render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} fullscreen lessonVoice="marin" prepId="p" />);
      await connected(view);
      async function respond(action:()=>void){
        const count=view.sink.plays.length;
        act(action);
        await waitFor(()=>expect(view.sink.plays).toHaveLength(count+1));
        await flush();
        act(()=>view.sink.end());
        await flush(30);
      }
      const change=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
      const pace=()=>screen.getByLabelText<HTMLSelectElement>("Konuşma hızı").value;
      await respond(()=>view.say());
      expect(pace()).toBe("1");
      await respond(()=>change("Konuşma seviyesi",level));
      expect(pace()).toBe(speed);
      await respond(()=>fireEvent.click(screen.getByRole("button",{name:"Anahtar kelimeler"})));
      expect(view.turns().at(-1)?.speed).toBe(speed);
      await respond(()=>fireEvent.click(screen.getByRole("button",{name:"Pratiği bitir"})));
      await respond(()=>view.say());
      expect(pace()).toBe("1");
      change("Konuşma hızı","1.15");
      await respond(()=>change("Konuşma seviyesi","A1"));
      expect(pace()).toBe("1.15");
      expect(window.localStorage.getItem(VOICE_PREFS_KEY)).toBe(initial);
    } finally { vi.unstubAllEnvs(); }
  });

  it("K055 · derste hız seçimi ve ağ dönüşü aynı ses oturumunda, basılıyken değerlendirme yok", async () => {
    vi.stubEnv("NEXT_PUBLIC_BILGE_LABS","on");
    try {
      let attempt = 0;
      const view = makeVoiceClient({turn: request => {
        if (request.kind !== "speech") return;
        if (++attempt === 1) return speechReply("İngilizce havalimanı diyaloğu yapalım", "May I see your passport and ticket, please?");
        if (attempt === 2) return "network";
        return speechReply("Türkçe ipucu ver","Passport, pasaport. Ticket, bilet.");
      }});
      render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} fullscreen lessonVoice="marin" prepId="p" />);
      await connected(view);
      const hold = screen.getByRole("button", {name:PTT_HOLD_LABEL});
      const holdAndRelease = (pointerId:number) => {
        const count = view.turns().length;
        fireEvent.pointerDown(hold,{pointerId,isPrimary:true,button:0});
        expect(view.track.enabled).toBe(true);
        act(()=>{
          for (let n=0;n<10;n++) {
            view.clock.now+=100;
            view.capture().core.process(new Float32Array(1600).fill(0.2),view.clock.now);
          }
        });
        expect(view.turns()).toHaveLength(count);
        fireEvent.pointerUp(hold,{pointerId});
        act(()=>{
          view.clock.now+=200;
          view.capture().core.process(new Float32Array(1600).fill(0.1),view.clock.now);
        });
      };
      holdAndRelease(1);
      await waitFor(()=>expect(view.sink.plays).toHaveLength(2));
      await flush();
      act(()=>view.sink.end());
      await flush(30);
      expect(screen.getByLabelText<HTMLSelectElement>("Konuşma ortamı").value).toBe("Havalimanı");
      fireEvent.change(screen.getByLabelText("Konuşma hızı"),{target:{value:"1.15"}});
      expect(view.track.enabled).toBe(false);
      view.clock.now+=5000;
      await flush(5000);
      expect(view.turns()).toHaveLength(2);
      holdAndRelease(2);
      await waitFor(()=>expect(view.turns()).toHaveLength(4));
      const [first,retry]=view.turns().slice(-2);
      expect(first.speed).toBe("1.15");
      expect(first.history).toContainEqual({role:"user",text:"İngilizce havalimanı diyaloğu yapalım"});
      expect(retry).toEqual(first);
      expect(view.calls.filter(c=>c.url.endsWith("/connected"))).toHaveLength(1);
      expect(view.calls.filter(c=>c.url.endsWith("/tick"))).toHaveLength(0);
      await waitFor(()=>expect(view.sink.plays).toHaveLength(3));
      await flush();
      act(()=>view.sink.end());
      await flush(30);
      expect(screen.getByRole("button",{name:"Cümleyi başlat"})).toBeTruthy();
    } finally { vi.unstubAllEnvs(); }
  });

  it("Bas-Konuş: başlangıçta mikrofon kapalı; basılı tutunca öğretmen susar ve kayıt başlar; bırakınca son hece payıyla söz gider", async () => {
    const view = makeVoiceClient();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    await connected(view);
    fireEvent.click(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
    expect(screen.getByRole("switch", { name: "Eller serbest" }).getAttribute("aria-checked")).toBe("false");
    expect(view.track.enabled).toBe(false);
    expect(view.capture().core.mode).toBe("ptt");
    // Basılı değilken gelen ses kayda girmez.
    view.capture().core.process(new Float32Array(1600).fill(0.3), view.clock.now);
    expect(view.capture().core.speaking).toBe(false);
    const hold = screen.getByRole("button", { name: PTT_HOLD_LABEL });
    fireEvent.pointerDown(hold, { pointerId: 1, isPrimary: true, button: 0 });
    expect(view.track.enabled).toBe(true);
    for (let step = 0; step < 8; step += 1) {
      view.clock.now += 100;
      view.capture().core.process(new Float32Array(1600).fill(0.3), view.clock.now);
    }
    fireEvent.pointerUp(hold, { pointerId: 1 });
    // Bırakınca kayıt 150 ms daha sürer; sonra söz tur ucuna gider ve mikrofon kapanır.
    expect(view.track.enabled).toBe(true);
    view.clock.now += 200;
    view.capture().core.process(new Float32Array(1600).fill(0.1), view.clock.now);
    await waitFor(() => expect(view.turns().some((turn) => turn.kind === "speech" && turn.audio === 1)).toBe(true));
    await flush(300);
    expect(view.track.enabled).toBe(false);
    // Tuşa basmak menüyü kapattı (dışarı dokunuş); yeniden açıp kapatınca serbest konuşma ve mikrofon geri gelir.
    expect(screen.queryByRole("switch", { name: "Eller serbest" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: VOICE_SETTINGS_LABEL }));
    fireEvent.click(screen.getByRole("switch", { name: "Eller serbest" }));
    expect(parseVoicePrefs(window.localStorage.getItem(VOICE_PREFS_KEY)).pushToTalk).toBe(false);
    expect(view.capture().core.mode).toBe("vad");
    expect(view.track.enabled).toBe(true);
  });

  it("söz gönderilemezse 'Yeniden bağlanılıyor...' ve yeniden denenir (en çok 3); ikinci kez /connected (kredi) yok", async () => {
    let failures = 0;
    const view = makeVoiceClient({
      turn: (request) => {
        if (request.kind === "speech" && failures < 1) {
          failures += 1;
          return "network";
        }
        return undefined;
      },
    });
    let release: () => void = () => undefined;
    view.deps.sleep = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    await connected(view);
    act(() => view.say());
    expect(await screen.findByText(REALTIME_RECONNECTING_TEXT)).toBeTruthy();
    await act(async () => {
      release();
      await Promise.resolve();
    });
    await waitFor(() => expect(view.turns().filter((turn) => turn.kind === "speech")).toHaveLength(2));
    await waitFor(() => expect(screen.queryByText(REALTIME_RECONNECTING_TEXT)).toBeNull());
    expect(view.calls.filter((call) => call.url.endsWith("/connected"))).toHaveLength(1);
  });

  it.each([
    { transcript:undefined, saved:true, name:"eski oturum" },
    { transcript:false, saved:false, name:"izin kapalı" },
    { transcript:true, saved:false, name:"izin açık, kayıt doğrulanmadı" },
    { transcript:true, saved:true, name:"izin açık, kayıt doğrulandı" },
  ])("45 sn sessizlikte uyarı ve Devam et, 60 sn'de tek kapanış · $name", async ({transcript,saved}) => {
    const view = makeVoiceClient({
      endSaved:saved,
      create:transcript === undefined ? undefined : {
        ok:true,sessionId:"s-1",access:"paid",minuteSeconds:60,minuteCredits:15,warnSeconds:15,
        maxSeconds:1800,tickLeadSeconds:0,boardCardMax:6,retention:{ transcript,board:false },
      },
    });
    const onEnded = vi.fn();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={onEnded} deps={view.deps} />);
    await connected(view);
    view.clock.now = 46_000;
    await flush(500);
    expect(await screen.findByText(REALTIME_IDLE_WARNING)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: IDLE_CONTINUE_LABEL }));
    await waitFor(() => expect(screen.queryByText(REALTIME_IDLE_WARNING)).toBeNull());
    expect(view.calls.some((call) => call.url.endsWith("/end"))).toBe(false);
    view.clock.now = 46_000 + 61_000;
    await flush(500);
    await waitFor(() => expect(view.calls.find((call) => call.url.endsWith("/end"))?.body).toMatchObject({ reason: "idle" }));
    await waitFor(() => expect(onEnded).toHaveBeenCalledWith(expect.objectContaining({ reason: "idle" })));
    expect(idleDecision(44)).toBe("ok");
    expect(idleDecision(45)).toBe("warn");
    expect(idleDecision(60)).toBe("end");
    expect(REALTIME_IDLE_WARNING).toBe("Hâlâ orada mısın? 15 sn içinde kredini korumak için görüşme kapanacak.");
    // Sessizlik uyarısı, /end yanıtından önce gösterilir ve kayıt sözü veremez.
    expect(REALTIME_IDLE_ENDED).toBe("Uzun süre ses gelmediği için görüşmeyi kapattık.");
    const closing = view.calls.filter(call => call.url.endsWith("/end"));
    expect(closing).toHaveLength(1);
    expect(onEnded).toHaveBeenCalledTimes(1);
    if (transcript === false) expect(closing[0]!.body).toMatchObject({turns:[],cards:[]});
    if (transcript !== undefined) {
      expect(onEnded).toHaveBeenCalledWith(expect.objectContaining({transcriptSaved:transcript && saved}));
    } else {
      expect(onEnded.mock.calls[0]![0]).not.toHaveProperty("transcriptSaved");
    }
  });

  it(`görüşmede en çok ${REALTIME_IMAGE_MAX} fotoğraf (dakikaya dahil); fazlası nazikçe reddedilir`, async () => {
    const view = makeVoiceClient();
    const { container } = render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    await connected(view);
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
    await waitFor(() => expect(view.turns().filter((turn) => turn.kind === "image" && turn.image)).toHaveLength(REALTIME_IMAGE_MAX));
    expect(screen.getByRole("button", { name: "Görsel ekle (kalan 0)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Görsel ekle (kalan 0)" }));
    expect(await screen.findByText(IMAGE_LIMIT_TEXT)).toBeTruthy();
    // Görsel kredi ucu yok: yalnız oturum, bağlantı, dakika ve tur istekleri.
    expect(view.calls.every((call) => /realtime-session(\/connected|\/tick|\/end|\/turn)?$/.test(call.url))).toBe(true);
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
      "src/lib/tutor/realtime-instructions.ts",
      "src/components/chat/realtime/realtime-voice-bar.tsx",
    ]) {
      const text = read(path);
      expect(text, path).not.toMatch(/yapay zek[aâ]/i);
      expect(text, path).not.toMatch(/\bAI\b/);
    }
  });
});
