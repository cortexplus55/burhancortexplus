// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeEngine, IMAGE_TURN_TEXT } from "@/lib/tutor/realtime/engine";
import { RealtimeVoiceBar, STATUS_TEXT, CREDIT_INVITE_TITLE } from "@/components/chat/realtime/realtime-voice-bar";
import { LOW_CREDIT_WARNING, REFUSAL_MESSAGE } from "@/lib/tutor/realtime/config";
import { MIC_DENIED_MESSAGE } from "@/lib/tutor/realtime/use-realtime-tutor";
import { makeVoiceClient, speechReply } from "./helpers/voice-client";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/*
  İstemci tarafı (21 Kasım 2026): olay makinesi (durumlar, döküm, tahta aracı, kullanım), kanca ve ses çubuğu. WebRTC
  sahte: veri kanalına elle olay verilir. Gerçek bağlantı yerel canlı denemede (rapor).
*/

describe("olay makinesi", () => {
  it("bağlanıyor → düşünüyor → konuşuyor → dinliyor; dökümler sıralı ve kelime kelime", () => {
    const engine = new RealtimeEngine();
    expect(engine.status).toBe("connecting");
    const opened = engine.opened();
    expect(opened).toContainEqual({ type: "send", event: { type: "response.create" } });
    expect(engine.status).toBe("thinking");
    engine.handle({ type: "conversation.item.added", item: { id: "a1", type: "message", role: "assistant" } });
    const delta = engine.handle({ type: "response.output_audio_transcript.delta", item_id: "a1", delta: "Merhaba" });
    expect(delta).toContainEqual({ type: "transcript", turn: { id: "a1", role: "assistant", text: "Merhaba", final: false } });
    engine.handle({ type: "output_audio_buffer.started" });
    expect(engine.status).toBe("speaking");
    engine.handle({ type: "response.output_audio_transcript.delta", item_id: "a1", delta: " Elif" });
    const done = engine.handle({ type: "response.output_audio_transcript.done", item_id: "a1", transcript: "Merhaba Elif" });
    expect(done).toContainEqual({ type: "transcript", turn: { id: "a1", role: "assistant", text: "Merhaba Elif", final: true } });
    engine.handle({ type: "response.done", response: { id: "r1", usage: { input_token_details: { text_tokens: 1000, audio_tokens: 0, cached_tokens_details: { text_tokens: 0 } }, output_token_details: { text_tokens: 40, audio_tokens: 300 } } } });
    engine.handle({ type: "output_audio_buffer.stopped" });
    expect(engine.status).toBe("listening");
    engine.handle({ type: "input_audio_buffer.speech_started" });
    expect(engine.status).toBe("listening");
    engine.handle({ type: "conversation.item.added", item: { id: "u1", type: "message", role: "user" } });
    engine.handle({ type: "input_audio_buffer.speech_stopped" });
    expect(engine.status).toBe("thinking");
    engine.handle({ type: "conversation.item.input_audio_transcription.delta", item_id: "u1", delta: "Kesir " });
    engine.handle({
      type: "conversation.item.input_audio_transcription.completed",
      item_id: "u1",
      transcript: "Kesir nedir?",
      usage: { type: "tokens", input_tokens: 40, input_token_details: { audio_tokens: 40 } },
    });
    expect(engine.turns.map((turn) => [turn.role, turn.text])).toEqual([
      ["assistant", "Merhaba Elif"],
      ["user", "Kesir nedir?"],
    ]);
    expect(engine.usage).toMatchObject({ textIn: 1000, textOut: 40, audioOut: 300, transcribeAudio: 40, responses: 1 });
  });

  it("öğretmen konuşurken öğrenci başlarsa dinliyor; kesilen ses temizlenince durum doğru", () => {
    const engine = new RealtimeEngine();
    engine.handle({ type: "output_audio_buffer.started" });
    engine.handle({ type: "input_audio_buffer.speech_started" });
    expect(engine.status).toBe("listening");
    engine.handle({ type: "output_audio_buffer.cleared" });
    expect(engine.status).toBe("listening");
  });

  it("tahta aracı: kart çıkar, araca onay döner, cevap bitince konuşma sürer; sınır ve bozuk kart", () => {
    const engine = new RealtimeEngine({ boardCardMax: 1 });
    engine.handle({ type: "conversation.item.added", item: { id: "a1", type: "message", role: "assistant" } });
    engine.handle({ type: "response.output_audio_transcript.delta", item_id: "a1", delta: "Pisagor bağıntısı" });
    const effects = engine.handle({
      type: "response.function_call_arguments.done",
      name: "tahtaya_yaz",
      call_id: "call_1",
      response_id: "r9",
      arguments: '{"kind":"formula","title":"Pisagor","body":"$a^2+b^2=c^2$"}',
    });
    expect(effects).toContainEqual({ type: "card", card: { id: "card_1", kind: "formula", title: "Pisagor", body: "$a^2+b^2=c^2$" } });
    expect(effects).toContainEqual({
      type: "send",
      event: { type: "conversation.item.create", item: { type: "function_call_output", call_id: "call_1", output: '{"ok":true}' } },
    });
    const after = engine.handle({ type: "response.done", response: { id: "r9" } });
    expect(after).toContainEqual({ type: "send", event: { type: "response.create" } });
    const limited = engine.handle({
      type: "response.function_call_arguments.done",
      name: "tahtaya_yaz",
      call_id: "call_2",
      arguments: '{"kind":"concept","title":"İkinci","body":"Fazla kart."}',
    });
    expect(limited.some((effect) => effect.type === "card")).toBe(false);
    expect(JSON.stringify(limited)).toContain('\\"reason\\":\\"limit\\"');
    expect(engine.handle({ type: "response.function_call_arguments.done", name: "baska_arac", call_id: "c3", arguments: "{}" })).toEqual([]);
    expect(engine.transcriptForEnd()).toEqual({
      turns: [{ role: "assistant", text: "Pisagor bağıntısı" }],
      cards: [{ kind: "formula", title: "Pisagor", body: "$a^2+b^2=c^2$", afterTurn: 0 }],
    });
  });

  it("görsel konuşmaya eklenir (input_image) ve satırda adıyla görünür", () => {
    const engine = new RealtimeEngine();
    const effects = engine.image("data:image/jpeg;base64,AAAA");
    const create = effects.find((effect) => effect.type === "send" && (effect.event as { type: string }).type === "conversation.item.create");
    expect(JSON.stringify(create)).toContain('"type":"input_image"');
    expect(effects).toContainEqual({ type: "send", event: { type: "response.create" } });
    expect(engine.turns[0]).toMatchObject({ role: "user", text: IMAGE_TURN_TEXT, final: true });
  });
});

/* ---------------------------------------------------------------- kanca ve çubuk (yazı tabanlı ses motoru; sahte uçlar) */

async function flush(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("ses çubuğu", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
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
    const view = makeVoiceClient();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/connected"))).toBe(true));
    // Öğrenci konuşurken dakikalar geçer (sessizlik sayacı işlemez).
    act(() => view.capture().callbacks.onSpeechStart(view.clock.now));
    view.clock.now = 59_000;
    await flush(59_000);
    expect(view.calls.some((call) => call.url.endsWith("/tick"))).toBe(false);
    view.clock.now = 60_000;
    await flush(1_000);
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/tick"))).toBe(true));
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

  it("mikrofon izni reddedilirse dostça yol gösterir; oturum açılmaz; yeniden denenebilir", async () => {
    const view = makeVoiceClient({ micError: "NotAllowedError" });
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={vi.fn()} deps={view.deps} />);
    expect(await screen.findByText(MIC_DENIED_MESSAGE)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Yeniden dene/ })).toBeTruthy();
    expect(view.calls).toHaveLength(0);
  });

  it("oturum sunucuda bittiyse (söz 409 session_gone) görüşme kapanır, konuşma yine gönderilir ve söylenir", async () => {
    const view = makeVoiceClient({
      turn: (request) => (request.kind === "greeting" ? undefined : { status: 409, body: { ok: false, code: "session_gone", message: "x" } }),
    });
    const onEnded = vi.fn();
    render(<RealtimeVoiceBar onTranscript={vi.fn()} onEnded={onEnded} deps={view.deps} />);
    await waitFor(() => expect(view.turns()).toHaveLength(1));
    act(() => view.say());
    await waitFor(() => expect(view.calls.some((call) => call.url.endsWith("/end"))).toBe(true));
    expect(view.calls.find((call) => call.url.endsWith("/end"))!.body).toMatchObject({ reason: "watchdog" });
    expect(await screen.findByText(/Bağlantı koptu/)).toBeTruthy();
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
