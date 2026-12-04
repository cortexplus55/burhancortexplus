import {
  BOARD_CARD_MAX,
  REALTIME_IMAGE_MAX,
  VOICE_HISTORY_TURN_CHARS,
  VOICE_HISTORY_TURNS,
  VOICE_IMAGE_CONTEXT_TURNS,
  VOICE_MERGE_GAP_MS,
  VOICE_TTS_FAILED_NOTICE,
  VOICE_TURN_ERROR_MESSAGE,
  VOICE_TURN_TRIES,
  type BoardCard,
  type RealtimeTranscriptTurn,
  type VoiceTurnEvent,
  type VoiceTurnKind,
  type VoiceTurnTiming,
} from "@/lib/tutor/realtime/config";
import { SpeechPacer } from "@/lib/tutor/realtime/speech-pacer";
import type { CapturedSegment } from "@/lib/tutor/realtime/voice-capture";
import { decodeBase64, SentenceAudioQueue, type PlaybackSink } from "@/lib/tutor/realtime/voice-playback";
import { postVoiceTurn, TurnHttpError } from "@/lib/tutor/realtime/voice-turn-client";
import { IMAGE_TURN_TEXT, type ConversationStatus, type TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";

/*
  Canlı sesli öğretmenin istemci tarafı konuşma yöneticisi (4 Aralık 2026, yazı tabanlı ses motoru). Yakalanan sözü tur
  ucuna gönderir, akan olaylarla öğrencinin ve öğretmenin satırlarını, tahta kartlarını, sesi ve durumu yönetir. React'ten
  bağımsız: kanca (`use-realtime-tutor.ts`) bağlar, birim testleri sahte saat, sahte `fetch` ve sahte çalıcıyla koşar.

  Kurallar:
    - Birleşen sözler: öğretmen henüz konuşmaya başlamadan öğrenci VOICE_MERGE_GAP_MS (1,5 sn) içinde yeniden konuşursa
      süren tur sessizce kesilir, sözler tek kullanıcı mesajında birleşir (önceki sözün metni ya da sesiyle). Önceki
      sözün metni henüz gelmediyse ara ne olursa olsun birleşir (söz kaybolmasın).
    - Araya girme: öğretmen konuşurken öğrenci konuşursa (ya da bas-konuşa basarsa) model, arama ve seslendirme istekleri
      AbortController ile kesilir, ses kuyruğu boşalır, söz o an görünen kelimede donar; okunmamış kısım ne ekrana ne
      geçmişe düşer.
    - Kelimeler çalan sesle eşzamanlı açılır (`SpeechPacer`, cümlenin gerçek ses süresiyle).
    - Ağ ya da sunucu hatasında söz en çok VOICE_TURN_TRIES kez yeniden gönderilir (ek kredi yok: ücret dakikadır);
      olmazsa temiz bir uyarı ve görüşme sürer. Oturum bittiyse (süre, kredi) kanca görüşmeyi kapatır.
*/

type Turn = { id: string; role: "user" | "assistant"; text: string; final: boolean; image?: boolean };

type Reply = {
  id: string;
  sentences: string[];
  done: boolean;
  frozen: boolean;
  discarded: boolean;
  shown: { text: string; final: boolean } | null;
};

type Part = { text: string | null; wav: Uint8Array | null };

type Pending = { userTurnId: string; parts: Part[]; lastSpeechEnd: number };

type Active = {
  controller: AbortController;
  kind: VoiceTurnKind;
  reply: Reply;
  userTurnId: string | null;
  audioStarted: boolean;
  done: boolean;
  speechEndAt: number;
  sentAt: number;
};

export type ClientTiming = {
  kind: VoiceTurnKind;
  /** Konuşmanın bittiği an (son sesli an) → ilk ses. */
  speechEndToFirstAudioMs: number | null;
  /** Söz gönderildi → ilk ses. */
  requestToFirstAudioMs: number | null;
  server: VoiceTurnTiming | null;
};

export type VoiceConversationCallbacks = {
  status: (status: ConversationStatus) => void;
  /** Öğrencinin satırı (öğretmeninki `drain` ile, sesle eşzamanlı). */
  transcript: (update: TranscriptUpdate) => void;
  card: (card: BoardCard) => void;
  researching: (on: boolean) => void;
  retrying: (on: boolean) => void;
  notice: (text: string | null) => void;
  /** Oturum sunucuda bitti ya da kredi yetmedi: kanca görüşmeyi kapatır. */
  fatal: (code: "session_gone" | "quota" | "max_duration") => void;
  /** Öğretmenin sesi çalıyor mu (yakalama eşiği yükselir). */
  echo: (active: boolean) => void;
  /** Söz açılmayı bekliyor: kanca çizim döngüsünü başlatsın. */
  wake: () => void;
  timing?: (timing: ClientTiming) => void;
};

export type VoiceConversationOptions = {
  /** Uçların kökü (tur ucu `${endpoint}/turn`). */
  endpoint: string;
  sessionId: string;
  fetch: typeof fetch;
  now: () => number;
  sink: PlaybackSink;
  /** Konuşma hızı (her tur TTS isteğine birebir gider). */
  speed: () => number;
  /** İstemcide ek oynatma hızı (TTS hızı uyguladıysa 1). */
  playbackRate?: () => number;
  boardCardMax?: number;
  sleep?: (ms: number) => Promise<void>;
  callbacks: VoiceConversationCallbacks;
};

const sentenceId = (replyId: string, index: number) => `${replyId}#${index}`;
const replyOf = (id: string) => id.slice(0, id.indexOf("#"));

export class VoiceConversation {
  private readonly turns: Turn[] = [];
  private readonly replies = new Map<string, Reply>();
  private readonly pacer = new SpeechPacer();
  private readonly queue: SentenceAudioQueue;
  private readonly cards: (BoardCard & { afterTurnId: string | null })[] = [];
  private active: Active | null = null;
  private pending: Pending | null = null;
  private userSpeaking = false;
  private seq = 0;
  private cardSeq = 0;
  private imagesSent = 0;
  private lastImage: Blob | null = null;
  private imageTurnsLeft = 0;
  private lastTiming: ClientTiming | null = null;
  private ttsNoticeShown = false;
  private closed = false;
  private status: ConversationStatus = "listening";

  constructor(private readonly options: VoiceConversationOptions) {
    this.queue = new SentenceAudioQueue(options.sink, {
      onStart: (key, durationMs) => this.audioStarted(key, durationMs),
      onEnd: (key) => {
        const now = this.options.now();
        this.pacer.audioStopped(now);
        this.settleSentence(key, now);
        this.options.callbacks.wake();
      },
      onSkip: (key) => {
        const now = this.options.now();
        this.settleSentence(key, now);
        this.pacer.reveal(key, now);
        if (!this.ttsNoticeShown) {
          this.ttsNoticeShown = true;
          this.options.callbacks.notice(VOICE_TTS_FAILED_NOTICE);
        }
        this.options.callbacks.wake();
      },
      onIdle: () => this.queueIdle(),
    });
  }

  /* --- durum -------------------------------------------------------------------------------------------------- */

  /** Öğrenci ya da öğretmen konuşuyor ya da cevap hazırlanıyor (sessizlik sayacı saymaz). */
  get busy(): boolean {
    return this.userSpeaking || this.active !== null || this.queue.playing;
  }

  /** Öğretmen cevap veriyor (hazırlanıyor ya da konuşuyor). */
  get responding(): boolean {
    return this.active !== null || this.queue.playing;
  }

  /** En az bir söz duyuldu. */
  get heard(): boolean {
    return this.turns.some((turn) => turn.text.trim());
  }

  get imagesLeft(): number {
    return Math.max(0, REALTIME_IMAGE_MAX - this.imagesSent);
  }

  get timing(): ClientTiming | null {
    return this.lastTiming;
  }

  /** Açılmayı bekleyen söz var (çizim döngüsü sürsün). */
  get pacing(): boolean {
    return this.pacer.active || [...this.replies.values()].some((reply) => !reply.discarded && !reply.shown?.final && (reply.frozen || reply.done));
  }

  private setStatus(next: ConversationStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.options.callbacks.status(next);
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}_${this.seq}`;
  }

  /* --- öğrencinin sözü ------------------------------------------------------------------------------------------- */

  /** Söz başladı (VAD ya da bas-konuşa basış): birleşme ya da araya girme kararı. */
  speechStart(at: number): void {
    if (this.closed) return;
    this.userSpeaking = true;
    const active = this.active;
    if (active) {
      const pending = this.pending;
      const unknownText = Boolean(pending?.parts.some((part) => part.text === null));
      const merge =
        !active.audioStarted && pending !== null && (unknownText || at - pending.lastSpeechEnd <= VOICE_MERGE_GAP_MS);
      this.cut(merge ? "merge" : "barge");
      if (!merge) this.pending = null;
    }
    this.setStatus("listening");
  }

  /** Bas-konuş çok kısa basıldı: söz yok. */
  discardSpeech(): void {
    this.userSpeaking = false;
    if (!this.active && !this.queue.playing) this.setStatus("listening");
  }

  /** Söz bitti (yakalanan ses): tek mesaj olarak gönderilir; birleşen sözler öncekilerle. */
  segment(segment: CapturedSegment): void {
    if (this.closed) return;
    this.userSpeaking = false;
    let pending = this.pending;
    if (!pending) {
      const id = this.nextId("u");
      this.turns.push({ id, role: "user", text: "", final: false });
      pending = { userTurnId: id, parts: [], lastSpeechEnd: segment.endedAt };
      this.pending = pending;
    }
    pending.parts.push({ text: null, wav: segment.wav });
    pending.lastSpeechEnd = segment.endedAt;
    void this.runTurn("speech", pending, null);
  }

  /** Açılış selamı (modelsiz; sesle). */
  greet(): void {
    void this.runTurn("greeting", null, null);
  }

  /** Fotoğraf: satırda adıyla görünür, öğretmen ona bakarak sürdürür; sonraki birkaç sözde de modele gider. */
  sendImage(image: Blob): "sent" | "limit" {
    if (this.imagesSent >= REALTIME_IMAGE_MAX) return "limit";
    this.imagesSent += 1;
    const id = this.nextId("img");
    this.turns.push({ id, role: "user", text: IMAGE_TURN_TEXT, final: true, image: true });
    this.options.callbacks.transcript({ id, role: "user", text: IMAGE_TURN_TEXT, final: true });
    this.lastImage = image;
    this.imageTurnsLeft = VOICE_IMAGE_CONTEXT_TURNS;
    // Öğrenci konuşuyorsa fotoğraf o sözle birlikte gider.
    if (this.userSpeaking) return "sent";
    if (this.active) this.cut("barge");
    this.pending = null;
    void this.runTurn("image", null, image, id);
    return "sent";
  }

  /** Görüşme kapanıyor: süren tur kesilir, söz görünen kelimede donar. */
  close(): void {
    if (this.closed) return;
    this.cut("barge");
    this.closed = true;
    this.pending = null;
  }

  /* --- tur ------------------------------------------------------------------------------------------------------ */

  /**
   * Süren turu keser. "merge": öğretmen henüz konuşmadı, cevap atılır (birleşecek söz gelecek). "barge": araya girme ya
   * da kapanış; duyulan kısım kalır.
   */
  private cut(kind: "merge" | "barge"): void {
    const active = this.active;
    this.active = null;
    if (active) active.controller.abort();
    this.queue.clear();
    const now = this.options.now();
    this.pacer.interrupt(now);
    if (active) {
      active.reply.frozen = true;
      if (kind === "merge" || !active.audioStarted) active.reply.discarded = active.reply.shown === null;
    }
    this.options.callbacks.researching(false);
    this.options.callbacks.retrying(false);
    this.options.callbacks.echo(false);
    this.options.callbacks.wake();
  }

  private historyFor(excludeIds: (string | null)[]): RealtimeTranscriptTurn[] {
    const skip = new Set(excludeIds.filter(Boolean));
    return this.turns
      .filter((turn) => !skip.has(turn.id) && turn.text.trim())
      .map((turn) => ({
        role: turn.role,
        text: turn.image ? "(Öğrenci bu noktada bir fotoğraf paylaştı.)" : turn.text.trim(),
      }))
      .slice(-VOICE_HISTORY_TURNS)
      .map((turn) => ({
        role: turn.role,
        text:
          turn.text.length > VOICE_HISTORY_TURN_CHARS ? `${turn.text.slice(0, VOICE_HISTORY_TURN_CHARS - 1).trimEnd()}…` : turn.text,
      }));
  }

  private async runTurn(kind: VoiceTurnKind, pending: Pending | null, image: Blob | null, imageTurnId?: string): Promise<void> {
    if (this.closed) return;
    const reply: Reply = { id: this.nextId("a"), sentences: [], done: false, frozen: false, discarded: false, shown: null };
    this.replies.set(reply.id, reply);
    this.turns.push({ id: reply.id, role: "assistant", text: "", final: false });
    const now = this.options.now();
    const active: Active = {
      controller: new AbortController(),
      kind,
      reply,
      userTurnId: pending?.userTurnId ?? null,
      audioStarted: false,
      done: false,
      speechEndAt: pending?.lastSpeechEnd ?? now,
      sentAt: now,
    };
    this.active = active;
    this.queue.begin(this.options.playbackRate?.() ?? 1);
    this.ttsNoticeShown = false;
    this.options.callbacks.notice(null);
    this.setStatus("thinking");
    let attach: Blob | null = image;
    if (!attach && kind === "speech" && this.lastImage && this.imageTurnsLeft > 0) {
      attach = this.lastImage;
      this.imageTurnsLeft -= 1;
    }
    const history = this.historyFor([active.userTurnId, imageTurnId ?? null, reply.id]);
    const parts = pending?.parts ?? [];
    const clientTiming = this.lastTiming;
    this.lastTiming = null;
    for (let attempt = 1; attempt <= VOICE_TURN_TRIES; attempt += 1) {
      const form = new FormData();
      form.set("sessionId", this.options.sessionId);
      form.set("kind", kind);
      form.set("speed", String(this.options.speed()));
      form.set("history", JSON.stringify(history));
      form.set("priorText", JSON.stringify(parts.filter((part) => part.text !== null).map((part) => part.text)));
      parts.forEach((part, index) => {
        if (part.text === null && part.wav) {
          form.append("audio", new Blob([part.wav as BlobPart], { type: "audio/wav" }), `soz-${index + 1}.wav`);
        }
      });
      if (attach) form.set("image", attach, "fotograf.jpg");
      if (clientTiming && attempt === 1) form.set("clientTiming", JSON.stringify(flattenTiming(clientTiming)));
      active.sentAt = this.options.now();
      let received = 0;
      try {
        await postVoiceTurn({
          fetch: this.options.fetch,
          url: `${this.options.endpoint}/turn`,
          body: form,
          signal: active.controller.signal,
          onEvent: (event) => {
            received += 1;
            this.onEvent(active, event);
          },
        });
        this.options.callbacks.retrying(false);
        break;
      } catch (error) {
        if (active.controller.signal.aborted || this.active !== active) return;
        if (error instanceof TurnHttpError && error.status !== 429 && error.status < 500) {
          this.options.callbacks.retrying(false);
          const code = error.code;
          if (error.status === 402 || code === "quota" || code === "INSUFFICIENT_CREDITS") this.options.callbacks.fatal("quota");
          else if (code === "max_duration") this.options.callbacks.fatal("max_duration");
          else if (error.status === 404 || error.status === 409) this.options.callbacks.fatal("session_gone");
          else this.failTurn(active, VOICE_TURN_ERROR_MESSAGE.invalid);
          return;
        }
        // Akış yarıda koptu: gelen kısım kalır (söylenen tekrar edilmesin).
        if (received > 0) break;
        if (attempt < VOICE_TURN_TRIES) {
          this.options.callbacks.retrying(true);
          await (this.options.sleep ?? defaultSleep)(600 * attempt);
          if (this.active !== active || active.controller.signal.aborted) return;
          continue;
        }
        this.options.callbacks.retrying(false);
        this.failTurn(active, VOICE_TURN_ERROR_MESSAGE.busy);
        return;
      }
    }
    if (this.active !== active) return;
    active.done = true;
    active.reply.done = true;
    this.queueIdle();
  }

  private failTurn(active: Active, message: string): void {
    this.options.callbacks.notice(message);
    active.done = true;
    active.reply.done = true;
    if (active.userTurnId) this.dropEmptyUserTurn(active.userTurnId);
    this.pending = null;
    if (this.active === active) {
      this.active = null;
      if (!this.queue.playing) {
        this.options.callbacks.echo(false);
        this.setStatus("listening");
      }
    }
    this.options.callbacks.wake();
  }

  private dropEmptyUserTurn(id: string): void {
    const turn = this.turns.find((entry) => entry.id === id);
    if (!turn || turn.text.trim()) return;
    turn.final = true;
    this.options.callbacks.transcript({ id, role: "user", text: "", final: true });
  }

  private onEvent(active: Active, event: VoiceTurnEvent): void {
    if (this.active !== active) return;
    const now = this.options.now();
    switch (event.t) {
      case "stt": {
        if (!active.userTurnId) break;
        const turn = this.turns.find((entry) => entry.id === active.userTurnId);
        if (turn) {
          turn.text = event.text.trim();
          turn.final = true;
          this.options.callbacks.transcript({ id: turn.id, role: "user", text: turn.text, final: true });
        }
        // Birleşen sözlerin metni artık biliniyor: sonraki birleşmede ses yeniden gönderilmez.
        if (this.pending && this.pending.userTurnId === active.userTurnId) {
          this.pending.parts = event.text.trim() ? [{ text: event.text.trim(), wav: null }] : [];
        }
        break;
      }
      case "status":
        this.options.callbacks.researching(event.status === "researching");
        break;
      case "filler":
        this.queue.pushFiller({ data: decodeBase64(event.audio), mime: event.mime });
        break;
      case "sentence": {
        active.reply.sentences[event.index] = event.text;
        // Kesinleşme sesin sonunda (`settleSentence`): ses gecikse de metin sesten önce açılmaz.
        this.pacer.text({ id: sentenceId(active.reply.id, event.index), role: "assistant", text: event.text, final: false }, now);
        break;
      }
      case "audio": {
        const id = sentenceId(active.reply.id, event.index);
        this.queue.push(event.index, id, event.failed || !event.audio ? null : { data: decodeBase64(event.audio), mime: event.mime ?? "audio/mpeg" });
        break;
      }
      case "card": {
        const max = Math.min(this.options.boardCardMax ?? BOARD_CARD_MAX, BOARD_CARD_MAX);
        if (this.cards.length >= max) break;
        this.cardSeq += 1;
        const card: BoardCard = { id: `card_${this.cardSeq}`, ...event.card };
        this.cards.push({ ...card, afterTurnId: active.reply.id });
        this.options.callbacks.card(card);
        break;
      }
      case "timing":
        if (this.lastTiming) this.lastTiming.server = event.timing;
        else this.lastTiming = { kind: active.kind, speechEndToFirstAudioMs: null, requestToFirstAudioMs: null, server: event.timing };
        this.options.callbacks.timing?.(this.lastTiming);
        break;
      case "done":
        active.done = true;
        active.reply.done = true;
        this.options.callbacks.researching(false);
        this.queueIdle();
        break;
      case "error": {
        this.options.callbacks.researching(false);
        if (event.code === "session_gone" || event.code === "quota") {
          this.options.callbacks.fatal(event.code);
          return;
        }
        this.failTurn(active, event.message);
        break;
      }
      default:
        break;
    }
    this.options.callbacks.wake();
  }

  private audioStarted(key: string, durationMs: number | null): void {
    const now = this.options.now();
    const active = this.active;
    if (active && replyOf(key) === active.reply.id && !active.audioStarted) {
      active.audioStarted = true;
      // Öğretmen konuşmaya başladı: artık birleşme yok, yeni söz araya girmedir.
      this.pending = null;
      if (active.kind !== "greeting") {
        this.lastTiming = {
          kind: active.kind,
          speechEndToFirstAudioMs: active.kind === "speech" ? Math.max(0, now - active.speechEndAt) : null,
          requestToFirstAudioMs: Math.max(0, now - active.sentAt),
          server: this.lastTiming?.server ?? null,
        };
        this.options.callbacks.timing?.(this.lastTiming);
      }
    }
    this.pacer.audioStarted(now, durationMs);
    this.options.callbacks.echo(true);
    if (!this.userSpeaking) this.setStatus("speaking");
    this.options.callbacks.wake();
  }

  private queueIdle(): void {
    if (this.queue.playing) return;
    this.options.callbacks.echo(false);
    const active = this.active;
    if (active && active.done) {
      this.active = null;
      this.pending = null;
    }
    if (!this.active && !this.userSpeaking) this.setStatus("listening");
    this.options.callbacks.wake();
  }

  /* --- ekrana giden öğretmen sözü (sesle eşzamanlı) ----------------------------------------------------------------- */

  /** Cümlenin sesi bitti ya da atlandı: metni kesinleşir (tamamı görünür). */
  private settleSentence(key: string, now: number): void {
    const reply = this.replies.get(replyOf(key));
    const index = Number(key.slice(key.indexOf("#") + 1));
    const text = reply?.sentences[index];
    if (text !== undefined) this.pacer.text({ id: key, role: "assistant", text, final: true }, now);
  }

  /** Görünen metni değişen cevaplar. */
  drain(now: number): TranscriptUpdate[] {
    // Hız ayarlayıcının kendi görünüm kaydı güncellenir (çizim döngüsünün bitişi buna bakar).
    this.pacer.drain(now);
    const updates: TranscriptUpdate[] = [];
    for (const reply of this.replies.values()) {
      if (reply.discarded || reply.shown?.final) continue;
      const texts: string[] = [];
      let allFinal = true;
      for (let index = 0; index < reply.sentences.length; index += 1) {
        if (reply.sentences[index] === undefined) {
          allFinal = false;
          continue;
        }
        const view = this.pacer.visible(sentenceId(reply.id, index), now);
        if (!view) {
          allFinal = false;
          continue;
        }
        if (view.text) texts.push(view.text);
        if (!view.final) allFinal = false;
      }
      const text = texts.join(" ").trim();
      const final = reply.frozen || (reply.done && allFinal && !this.queue.playing) || (reply.done && !reply.sentences.length);
      if (!text && !final && reply.shown === null) continue;
      if (reply.shown && reply.shown.text === text && reply.shown.final === final) continue;
      reply.shown = { text, final };
      const turn = this.turns.find((entry) => entry.id === reply.id);
      if (turn) {
        turn.text = text;
        turn.final = final;
      }
      updates.push({ id: reply.id, role: "assistant", text, final });
    }
    return updates;
  }

  /** /end gövdesi: boş satırlar düşer, kartın bağlandığı satırın dizini yeni listeye göre. */
  transcriptForEnd(): {
    turns: RealtimeTranscriptTurn[];
    cards: { kind: BoardCard["kind"]; title: string; body: string; afterTurn?: number }[];
  } {
    const kept = this.turns.filter((turn) => turn.text.trim());
    const indexOf = new Map(kept.map((turn, index) => [turn.id, index] as const));
    return {
      turns: kept.map((turn) => ({ role: turn.role, text: turn.text.trim() })),
      cards: this.cards.map((card) => {
        const index = card.afterTurnId != null ? indexOf.get(card.afterTurnId) : undefined;
        return { kind: card.kind, title: card.title, body: card.body, ...(index != null ? { afterTurn: index } : {}) };
      }),
    };
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** İstemci ölçümü sunucu kaydına düz alanlarla gider. */
export function flattenTiming(timing: ClientTiming): Record<string, number | string | null> {
  return {
    kind: timing.kind,
    speechEndToFirstAudioMs: timing.speechEndToFirstAudioMs,
    requestToFirstAudioMs: timing.requestToFirstAudioMs,
    sttMs: timing.server?.sttMs ?? null,
    llmFirstTokenMs: timing.server?.llmFirstTokenMs ?? null,
    firstSentenceMs: timing.server?.firstSentenceMs ?? null,
    firstAudioReadyMs: timing.server?.firstAudioReadyMs ?? null,
  };
}
