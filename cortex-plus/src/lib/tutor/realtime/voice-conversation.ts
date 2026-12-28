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
import type { DeckRequest } from "@/lib/tutor/deck-types";
import { voiceCommand } from "./voice-command";
import { practiceHistory } from "./language-practice";
import { SpeechPacer } from "@/lib/tutor/realtime/speech-pacer";
import type { CapturedSegment } from "@/lib/tutor/realtime/voice-capture";
import {
  decodeBase64,
  PcmStream,
  pcm16FromBase64,
  SentenceAudioQueue,
  type PlaybackSink,
} from "@/lib/tutor/realtime/voice-playback";
import { postVoiceTurn, TurnHttpError } from "@/lib/tutor/realtime/voice-turn-client";
import { beginListening, openListener, type ListeningTurn } from "./live-voice-client";
import { VAD_MIN_SPEECH_MS } from "./voice-vad";
import { IMAGE_TURN_TEXT, type ConversationStatus, type TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";

/*
  Canlı sesli öğretmenin istemci tarafı konuşma yöneticisi (4 Aralık 2026, yazı tabanlı ses motoru). Yakalanan sözü tur
  ucuna gönderir, akan olaylarla öğrencinin ve öğretmenin satırlarını, tahta kartlarını, sesi ve durumu yönetir. React'ten
  bağımsız: kanca (`use-realtime-tutor.ts`) bağlar, birim testleri sahte saat, sahte `fetch` ve sahte çalıcıyla koşar.

  Kurallar:
    - Birleşen sözler: öğretmen henüz konuşmaya başlamadan öğrenci VOICE_MERGE_GAP_MS (1,5 sn) içinde yeniden konuşursa
      süren tur sessizce kesilir, sözler tek kullanıcı mesajında birleşir (önceki sözün metni ya da sesiyle). Önceki
      sözün metni henüz gelmediyse ara ne olursa olsun birleşir (söz kaybolmasın).
    - Araya girme (10 Aralık 2026, "beklet, dinle, karar ver"): öğretmen konuşurken ses algılanırsa öğretmen KESİLMEZ,
      olduğu yerde bekletilir (ses durur, gelen cümleler sırada birikir, kelimeler bekler). Söz bitince yazıya dökülür
      (yoklama turu; sunucuya öğretmenin az önceki sözü de gider). Dinleme bekçisi "yankı" ya da "gürültü" derse
      öğretmen kaldığı yerden sürdürür, satır hiç görünmez ve mikrofonun yankı eşiği yükselir. Gerçek sözse o an
      araya girme kesinleşir: eski cevabın model, arama ve seslendirme istekleri AbortController ile kesilir, ses
      kuyruğu boşalır, söz bekletildiği kelimede donar (okunmamış kısım ne ekrana ne geçmişe düşer) ve yoklama turu
      aynı istekle cevaba dönüşür (ikinci istek yok). Eskiden ses algılanır algılanmaz cevap kesiliyordu: hoparlörden
      geri giren öğretmen sesi cevabı öldürüyor ve yankıya cevap veriliyordu.
    - Kelimeler çalan sesle eşzamanlı açılır (`SpeechPacer`, cümlenin gerçek ses süresiyle).
    - Ağ ya da sunucu hatasında söz en çok VOICE_TURN_TRIES kez yeniden gönderilir (ek kredi yok: ücret dakikadır);
      olmazsa temiz bir uyarı ve görüşme sürer. Oturum bittiyse (süre, kredi) kanca görüşmeyi kapatır.
    - Akışlı ses (11 Aralık 2026, T-3): çalıcı destekliyorsa (`playStream`) ilk cümlenin sesi parça parça gelir ve ilk
      parça gelince çalar; öbür cümleler bütün gelir.
    - Halkaya dokunma (11 Aralık 2026, T-3, `interruptNow`): araya girme YOKLAMASIZ kesinleşir (eski cevabın istekleri
      iptal, kuyruk boş, söz okunan kelimede donar), durum "dinliyor".
    - Çip cümlesi (`sendText`: "Daha basit anlat", "Örnek ver", "Beni yokla"): öğrencinin sözü olarak gider (ses yok,
      metin yazıya döküm yerine geçer); süren cevap varsa önce kesilir.
*/

type Turn = { id: string; role: "user" | "assistant"; text: string; final: boolean; image?: boolean; uncertain?: boolean };

type Reply = {
  id: string;
  sentences: string[];
  done: boolean;
  frozen: boolean;
  discarded: boolean;
  shown: { text: string; final: boolean; upcoming?: string } | null;
};

type Part = { text: string | null; wav: Uint8Array | null };

type Pending = {
  userTurnId: string;
  parts: Part[];
  lastSpeechEnd: number;
  pointedStep?: string;
  deckOperationId?: string;
  deckUncertain?: boolean;
};

type Active = {
  speed: number;
  controller: AbortController;
  kind: VoiceTurnKind;
  reply: Reply;
  userTurnId: string | null;
  /** İlk sesle söz birleştirme biter. Teklif, anlatımın sonuna kadar bu tura bağlı kalır. */
  deckIntent?: Pick<DeckRequest, "operationId" | "message">;
  audioStarted: boolean;
  lastStartedKey?: string;
  done: boolean;
  speechEndAt: number;
  sentAt: number;
  /** Akışlı cümle sesleri (yalnız ilk cümle). */
  streams: Map<number, PcmStream>;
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
  speechCheck?: (check: import("@/lib/learning/speech-confirmation").SpeechCheck) => void;
  deckRequest?: (request: DeckRequest) => void;
  researching: (on: boolean) => void;
  retrying: (on: boolean) => void;
  notice: (text: string | null) => void;
  /** Oturum sunucuda bitti ya da kredi yetmedi: kanca görüşmeyi kapatır. */
  fatal: (code: "session_gone" | "quota" | "max_duration" | "spend_limit") => void;
  /** Öğretmenin sesi çalıyor mu (yakalama eşiği yükselir). */
  echo: (active: boolean) => void;
  /** Öğretmen boşuna bekletildi (yankı ya da gürültü): yakalama yankı eşiğini yükseltsin. */
  falseTrigger?: (why: "echo" | "noise") => void;
  /** Söz açılmayı bekliyor: kanca çizim döngüsünü başlatsın. */
  wake: () => void;
  timing?: (timing: ClientTiming) => void;
  /** Transient first sentence. Never persist words before playback. */
  preview?: (text: string | null) => void;
  hearing?: (text: string | null) => void;
  speed?: (value: number) => void;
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
  /** İlk cümlenin sesi akışla istensin (çalıcı `playStream` destekliyorsa; 11 Aralık 2026). */
  streamAudio?: boolean;
  liveInput?: boolean;
  pointedStep?: () => string | null | undefined;
  /** Server authorizes actual answers after recognition. Playback drives elapsed time. */
  onPrepared?: (snapshot: Extract<VoiceTurnEvent, { t: "prepared" }>["snapshot"]) => void;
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
  /** Öğretmen bekletilirken gönderilen söz: yazıya dökülene kadar karar yok (yankı mı, gerçek söz mü). */
  private probe: Active | null = null;
  /** Öğretmen bekletiliyor (ses durdu, kesilmedi). */
  private held: { at: number; duringPlayback: boolean } | null = null;
  private pausedByUser = false;
  private waitingForCredit = false;
  private generatedSpeed = 1;
  private deferredCards: { card: BoardCard; replyId: string }[] = [];
  private pending: Pending | null = null;
  private userSpeaking = false;
  private pushToTalk = false;
  private listener: WebSocket | null = null;
  private hearing: ListeningTurn | null = null;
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
      onBuffering: () => this.options.callbacks.wake(),
      onStart: (key, durationMs) => this.audioStarted(key, durationMs),
      onEnd: (key) => {
        const now = this.options.now();
        this.pacer.audioStopped(now);
        this.settleSentence(key, now);
        this.options.callbacks.wake();
      },
      onSkip: (key) => {
        const now = this.options.now();
        this.pacer.audioStopped(now);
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
    // Duraklatma dakika ve sessizlik sınırlarını uzatmaz.
    return this.userSpeaking || this.probe !== null || (!this.pausedByUser && this.responding);
  }

  /** Recognition, retries, model latency and gaps between sentences are free. */
  get billable(): boolean {
    return !this.closed && (!this.held || this.waitingForCredit) && !this.pausedByUser &&
      !this.userSpeaking && !this.probe && !this.queue.replaying && !this.queue.buffering && !!this.active &&
      this.active.kind !== "greeting" && this.active.audioStarted && this.queue.playingKey === this.active.lastStartedKey;
  }

  /** Stop sound and text at the paid boundary until the ledger approves more. */
  waitForCredit(waiting: boolean): void {
    if (this.closed || this.waitingForCredit === waiting) return;
    this.waitingForCredit = waiting;
    if (waiting) {
      if (!this.options.sink.pause || !this.options.sink.resume) this.interruptNow();
      else if (!this.held) this.hold(true);
    } else if (!this.probe && !this.userSpeaking) {
      this.releaseHold();
    }
  }

  get paused(): boolean {
    return this.pausedByUser;
  }

  get canReplay(): boolean {
    return !this.closed && !this.userSpeaking && !this.probe && (!this.active || this.queue.playing) && this.queue.canReplay;
  }

  /** Öğretmen bekletiliyor (karar bekleniyor). */
  get holding(): boolean {
    return this.held !== null;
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
    if (this.held) return false;
    return this.pacer.active || [...this.replies.values()].some((reply) => !reply.discarded && !reply.shown?.final && (reply.frozen || reply.done));
  }

  private setStatus(next: ConversationStatus): void {
    const preview = next === "thinking" && !this.held && this.active?.kind !== "greeting"
      ? this.active?.reply.sentences[0] : null;
    this.options.callbacks.preview?.(preview || null);
    if (this.status === next) return;
    this.status = next;
    this.options.callbacks.status(next);
    if (next === "listening") this.warmListener();
  }

  setPushToTalk(on: boolean): void {
    this.pushToTalk = on;
    if (!on) return;
    // Bas-konuş yerel kayıttır. Boşta bile canlı yazıya döküm bağlantısı açmayız.
    this.cancelHearing();
    this.listener?.close();
    this.listener = null;
  }

  private warmListener(): void {
    if (this.pushToTalk || !this.options.liveInput || this.userSpeaking || this.held || this.closed || this.hearing ||
        (this.lastImage && this.imageTurnsLeft > 0)) return;
    if (!this.listener || this.listener.readyState > 1) {
      this.listener = openListener(this.options.endpoint, this.options.sessionId);
    }
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}_${this.seq}`;
  }

  /* --- öğrencinin sözü ------------------------------------------------------------------------------------------- */

  /** Söz başladı (VAD ya da bas-konuşa basış): birleşme ya da araya girme kararı. */
  speechStart(at: number): void {
    if (this.closed) return;
    this.cancelHearing();
    this.userSpeaking = true;
    if (this.pushToTalk) {
      // Dokunmak, önceki soruyu iptal etmek değildir. Henüz yazıya dökülmemiş
      // soru ve bekleyen öğretmen yanıtı, yeni söz gönderilene kadar korunur.
      if (this.responding && !this.held) this.hold(this.active?.audioStarted || this.queue.playing);
      this.setStatus("listening");
      return;
    }
    // Karar bekleyen yoklama varsa bırakılır: yeni parça öncekilerle birlikte yeniden yoklanır.
    if (this.probe) this.dropProbe();
    const active = this.active;
    if (!active && this.queue.playing && !this.held) {
      // Yanıt bittikten sonra tekrar dinlenirken de mikrofon önceliklidir.
      this.hold(true);
    }
    if (active && !this.held) {
      const pending = this.pending;
      const unknownText = Boolean(pending?.parts.some((part) => part.text === null));
      const merge =
        !active.audioStarted && pending !== null && (unknownText || at - pending.lastSpeechEnd <= VOICE_MERGE_GAP_MS);
      if (merge) {
        this.cut("merge");
      } else {
        // İlk ses gelmeden de cevabı koru. Mikrofonun tetiklenmesi tek başına
        // araya girme değildir. Yeni söz doğrulanana kadar üretim devam eder.
        this.pending = null;
        this.hold(active.audioStarted || this.queue.playing);
      }
    }
    this.setStatus("listening");
  }

  /** Bas-konuş çok kısa basıldı: söz yok. */
  discardSpeech(): void {
    this.cancelHearing();
    this.userSpeaking = false;
    if (this.held && !this.probe) {
      this.releaseHold();
      return;
    }
    if (!this.active && !this.queue.playing) this.setStatus("listening");
  }

  private cancelHearing(): void {
    this.hearing?.cancel();
    this.hearing = null;
  }

  private selectedStep(): string | undefined {
    return this.options.pointedStep?.()?.replace(/\s+/gu, " ").trim().slice(0, 160) || undefined;
  }

  speechAudio(pcm: Uint8Array, quietMs: number): void {
    // Overlapping speech, echo probes, merged turns and pictures need the
    // existing full-file context, confidence checks and ordering.
    if (this.pushToTalk || !this.options.liveInput || !this.userSpeaking || this.closed || this.held || this.pending ||
        this.active || (this.lastImage && this.imageTurnsLeft > 0)) return;
    if (!this.hearing) {
      const peer = this.listener && this.listener.readyState <= 1 ? this.listener : openListener(this.options.endpoint, this.options.sessionId);
      this.listener = null;
      if (!peer) return;
      this.hearing = beginListening(peer, {
        metered: Boolean(this.options.onPrepared),
        sessionId: this.options.sessionId, history: this.historyFor([]), pointedStep: this.selectedStep(), speed: this.options.speed(),
        draft: text => this.options.callbacks.hearing?.(text),
      });
    }
    this.hearing.audio(pcm, quietMs);
  }

  /** Öğretmeni olduğu yerde bekletir (ses durur, hiçbir şey atılmaz). */
  private hold(duringPlayback: boolean): void {
    const now = this.options.now();
    this.held = { at: now, duringPlayback };
    this.queue.hold();
    this.pacer.pause(now);
    this.options.callbacks.echo(false);
    this.options.callbacks.wake();
  }

  /** Bekletilen öğretmen kaldığı yerden sürer. */
  private resumePresentation(): void {
    this.held = null;
    this.pausedByUser = false;
    this.pacer.resume(this.options.now());
    for (const { card, replyId } of this.deferredCards) {
      this.cards.push({ ...card, afterTurnId: replyId });
      this.options.callbacks.card(card);
    }
    this.deferredCards = [];
  }

  private releaseHold(): void {
    if (!this.held || this.waitingForCredit) return;
    if (this.pausedByUser || (this.pushToTalk && this.userSpeaking)) {
      this.setStatus("listening");
      return;
    }
    this.resumePresentation();
    this.queue.release();
    if (this.queue.playing) {
      this.options.callbacks.echo(true);
      if (!this.userSpeaking) this.setStatus("speaking");
    } else {
      this.queueIdle();
      if (this.active && !this.userSpeaking) this.setStatus("thinking");
    }
    this.options.callbacks.wake();
  }

  /** Ekranda duraklatma, VAD bekletmesinden bağımsızdır. Gürültü dersi yeniden başlatamaz. */
  togglePause(): boolean {
    if (this.closed || this.userSpeaking || this.probe || (!this.responding && !this.pausedByUser)) return false;
    if (this.queue.playing && !(this.options.sink.pause && this.options.sink.resume)) return this.interruptNow();
    if (this.pausedByUser) {
      this.pausedByUser = false;
      this.releaseHold();
    } else {
      this.pausedByUser = true;
      this.pending = null;
      if (!this.held) this.hold(this.queue.playing);
      this.setStatus("listening");
    }
    this.options.callbacks.wake();
    return true;
  }

  /** Ses yalnız mevcut oturumun belleğinden gelir. Yeni tur, kart ya da ücretli işlem başlatmaz. */
  replay(): boolean {
    if (!this.canReplay) return false;
    this.resumePresentation();
    const played = this.queue.replay();
    this.options.callbacks.wake();
    return played;
  }

  private dropProbe(): void {
    const probe = this.probe;
    if (!probe) return;
    this.probe = null;
    probe.controller.abort();
    probe.done = true;
    probe.reply.done = true;
    probe.reply.discarded = true;
  }

  /** Yoklama "söz değil" dedi: satır görünmez, öğretmen sürdürür. */
  private resumeAfterProbe(probe: Active, why: "echo" | "noise"): void {
    if (this.probe !== probe) return;
    this.dropProbe();
    if (probe.userTurnId) this.dropEmptyUserTurn(probe.userTurnId);
    this.pending = null;
    // Yoklama başlamadan önceki arama hâlâ sürüyor olabilir. Durumu
    // asıl turun status/done olayı kapatır.
    this.options.callbacks.retrying(false);
    if (this.held?.duringPlayback && !this.pausedByUser) this.options.callbacks.falseTrigger?.(why);
    this.releaseHold();
  }

  /** Yoklama gerçek söz çıktı: araya girme kesinleşir, yoklama turu cevap turu olur. */
  private promoteProbe(probe: Active): void {
    this.probe = null;
    this.cut("barge");
    this.active = probe;
    this.queue.begin(this.options.playbackRate?.() ?? 1);
    this.ttsNoticeShown = false;
    this.options.callbacks.notice(null);
    // Önceki cevap tam yeni basış sırasında doğrulandıysa sesi beklemeye devam etsin.
    if (this.pushToTalk && this.userSpeaking) {
      this.hold(false);
      this.setStatus("listening");
      return;
    }
    this.setStatus("thinking");
  }

  /** Öğretmenin az önce söylediği (bekletilen cevap ve bir önceki): yankı ayrımı için sunucuya gider. */
  private teacherRecentText(): string {
    const spoken: string[] = [];
    for (const reply of this.replies.values()) {
      if (reply.discarded) continue;
      const text = reply.sentences.filter(Boolean).join(" ").trim();
      if (text) spoken.push(text);
    }
    return spoken.slice(-2).join(" ");
  }

  /** Söz bitti (yakalanan ses): tek mesaj olarak gönderilir; birleşen sözler öncekilerle. */
  segment(segment: CapturedSegment): void {
    if (this.closed) return;
    this.userSpeaking = false;
    if (this.pushToTalk && segment.source === "ptt") {
      // İki bilinçli gönderim, VAD'deki gibi tek cümlede birleştirilmez.
      if (this.probe?.userTurnId) this.dropEmptyUserTurn(this.probe.userTurnId);
      this.dropProbe();
      this.pending = null;
    }
    let pending = this.pending;
    if (!pending) {
      const id = this.nextId("u");
      this.turns.push({ id, role: "user", text: "", final: false });
      pending = { userTurnId: id, parts: [], lastSpeechEnd: segment.endedAt, pointedStep: this.selectedStep() };
      this.pending = pending;
    }
    pending.parts.push({ text: null, wav: segment.wav });
    pending.lastSpeechEnd = segment.endedAt;
    void this.runTurn("speech", pending, null, undefined, segment.source === "vad");
  }

  /** Açılış selamı (modelsiz; sesle). */
  greet(): void {
    void this.runTurn("greeting", null, null);
  }

  /** Fotoğraf: satırda adıyla görünür, öğretmen ona bakarak sürdürür; sonraki birkaç sözde de modele gider. */
  sendImage(image: Blob): "sent" | "limit" {
    if (this.imagesSent >= REALTIME_IMAGE_MAX) return "limit";
    this.cancelHearing();
    this.imagesSent += 1;
    const id = this.nextId("img");
    this.turns.push({ id, role: "user", text: IMAGE_TURN_TEXT, final: true, image: true });
    this.options.callbacks.transcript({ id, role: "user", text: IMAGE_TURN_TEXT, final: true });
    this.lastImage = image;
    this.imageTurnsLeft = VOICE_IMAGE_CONTEXT_TURNS;
    // Öğrenci konuşuyorsa fotoğraf o sözle birlikte gider.
    if (this.userSpeaking) return "sent";
    if (this.active || this.held || this.queue.playing) this.cut("barge");
    this.pending = null;
    void this.runTurn("image", null, image, id);
    return "sent";
  }

  /**
   * Halkaya dokunma (11 Aralık 2026, T-3): öğretmen konuşuyor, düşünüyor ya da bekletiliyorsa araya girme yoklamasız
   * kesinleşir. Eski cevabın istekleri iptal, kuyruk boş, söz o an görünen kelimede donar; durum "dinliyor". Öğretmen
   * cevap vermiyorsa hiçbir şey yapmaz (false).
   */
  interruptNow(): boolean {
    if (this.closed) return false;
    if (!this.active && !this.probe && !this.held && !this.queue.playing) return false;
    this.pending = null;
    this.cut("barge");
    this.userSpeaking = false;
    this.setStatus("listening");
    return true;
  }

  /**
   * Çip cümlesi (11 Aralık 2026, T-3): öğrencinin sözü olarak gider (yazıya döküm yerine bu metin). Süren cevap varsa
   * önce kesilir. Boş metin ya da kapanmış görüşmede false.
   */
  sendText(text: string): boolean {
    const clean = text.trim();
    if (this.closed || !clean) return false;
    this.cancelHearing();
    this.userSpeaking = false;
    const command = voiceCommand(clean);
    if (command && this.localCommand(command)) return true;
    if (command && this.options.onPrepared) return true;
    const pointedStep = this.selectedStep();
    if (this.active || this.probe || this.held || this.queue.playing) this.cut("barge");
    const id = this.nextId("u");
    this.turns.push({ id, role: "user", text: clean, final: true });
    this.options.callbacks.transcript({ id, role: "user", text: clean, final: true });
    const pending: Pending = { userTurnId: id, pointedStep, parts: [{ text: clean, wav: null }], lastSpeechEnd: this.options.now() };
    this.pending = pending;
    void this.runTurn("speech", pending, null);
    return true;
  }

  /** Görüşme kapanıyor: süren tur kesilir, söz görünen kelimede donar. */
  close(): void {
    if (this.closed) return;
    this.cancelHearing();
    this.listener?.close();
    this.listener = null;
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
    this.dropProbe();
    this.held = null;
    this.pausedByUser = false;
    this.waitingForCredit = false;
    this.deferredCards = [];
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
    const turns = this.turns.filter((turn) => !skip.has(turn.id) && !turn.uncertain && turn.text.trim());
    return practiceHistory(turns, VOICE_HISTORY_TURNS)
      .map((turn) => ({
        role: turn.role,
        text: turn.image ? "(Öğrenci bu noktada bir fotoğraf paylaştı.)" : turn.text.trim(),
      }))
      .map((turn) => ({
        role: turn.role,
        text:
          turn.text.length > VOICE_HISTORY_TURN_CHARS ? `${turn.text.slice(0, VOICE_HISTORY_TURN_CHARS - 1).trimEnd()}…` : turn.text,
      }));
  }

  private async runTurn(kind: VoiceTurnKind, pending: Pending | null, image: Blob | null, imageTurnId?: string, handsFree = false): Promise<void> {
    if (this.closed) return;
    const reply: Reply = { id: this.nextId("a"), sentences: [], done: false, frozen: false, discarded: false, shown: null };
    this.replies.set(reply.id, reply);
    this.turns.push({ id: reply.id, role: "assistant", text: "", final: false });
    const now = this.options.now();
    const active: Active = {
      speed: this.options.speed(),
      controller: new AbortController(),
      kind,
      reply,
      userTurnId: pending?.userTurnId ?? null,
      audioStarted: false,
      done: false,
      speechEndAt: pending?.lastSpeechEnd ?? now,
      sentAt: now,
      streams: new Map(),
    };
    // Öğretmen bekletiliyorsa bu bir yoklamadır: eski cevap yerinde durur, karar yazıya dökümle verilir.
    const held = kind === "speech" ? this.held : null;
    if (held) {
      this.probe = active;
    } else {
      this.active = active;
      // Henüz tanınmayan söz "tekrar dinlet" olabilir. Son cümleyi yalnız bu karara kadar sakla.
      this.queue.begin(this.options.playbackRate?.() ?? 1, kind === "speech" && !pending?.parts[0]?.text);
      this.ttsNoticeShown = false;
      this.options.callbacks.notice(null);
    }
    this.setStatus("thinking");
    // Henüz çalınmamış bir cümle yankı karşılaştırmasına giremez.
    const teacherRecent = held?.duringPlayback && !this.pausedByUser ? this.teacherRecentText() : "";
    const afterHoldMs = held?.duringPlayback && !this.pausedByUser && pending ? Math.max(0, pending.lastSpeechEnd - held.at) : null;
    let attach: Blob | null = image;
    if (!attach && kind === "speech" && this.lastImage && this.imageTurnsLeft > 0) {
      attach = this.lastImage;
      this.imageTurnsLeft -= 1;
    }
    const history = this.historyFor([active.userTurnId, imageTurnId ?? null, reply.id]);
    const parts = pending?.parts ?? [];
    const hearing = kind === "speech" && !held && !attach && parts.length === 1 && parts[0]?.wav ? this.hearing : null;
    if (!hearing) this.cancelHearing();
    this.hearing = null;
    // Aynı öğrenci sözündeki tüm ağ denemeleri ve birleşen parçalar tek işlem kimliği kullanır.
    if (kind === "speech" && !attach && pending && this.options.callbacks.deckRequest) {
      pending.deckOperationId ??= globalThis.crypto?.randomUUID?.();
    }
    const clientTiming = this.lastTiming;
    this.lastTiming = null;
    const speed = active.speed;
    for (let attempt = 1; attempt <= VOICE_TURN_TRIES; attempt += 1) {
      const form = new FormData();
      form.set("sessionId", this.options.sessionId);
      form.set("kind", kind);
      if (kind !== "greeting" && this.options.onPrepared) form.set("metered", "1");
      form.set("speed", String(speed));
      if (!attach && this.options.callbacks.speechCheck) form.set("supportsSpeechCheck", "1");
      if (!attach && pending?.deckOperationId) {
        form.set("deckOperationId", pending.deckOperationId);
        if (pending.deckUncertain) form.set("priorDeckUncertain", "1");
      }
      if (this.options.streamAudio && this.options.sink.playStream) form.set("stream", "1");
      form.set("history", JSON.stringify(history));
      if (pending?.pointedStep) form.set("pointedStep", pending.pointedStep);
      form.set("priorText", JSON.stringify(parts.filter((part) => part.text !== null).map((part) => part.text)));
      parts.forEach((part, index) => {
        if (part.text === null && part.wav) {
          form.append("audio", new Blob([part.wav as BlobPart], { type: "audio/wav" }), `soz-${index + 1}.wav`);
        }
      });
      if (attach) form.set("image", attach, "fotograf.jpg");
      if (teacherRecent) form.set("teacherRecent", teacherRecent);
      if (afterHoldMs !== null) form.set("afterHoldMs", String(Math.round(afterHoldMs)));
      if (clientTiming && attempt === 1) form.set("clientTiming", JSON.stringify(flattenTiming(clientTiming)));
      active.sentAt = this.options.now();
      let received = 0;
      // Sunucu turu 60 saniyede keser. Okuma hiç dönmezse aynı sözü ikinci kez
      // göndermeden öğretmenin ve sessizlik sayacının önünü aç.
      const timeout = setTimeout(() => {
        if (active.done || !this.owns(active)) return;
        active.controller.abort();
        this.options.callbacks.retrying(false);
        this.options.callbacks.researching(false);
        if (this.probe === active) this.resumeAfterProbe(active, "noise");
        else this.failTurn(active, VOICE_TURN_ERROR_MESSAGE.busy);
      }, 62_000);
      try {
        if (kind !== "greeting" && this.options.onPrepared) {
          // A press or pause can overtake an upload. A delayed retry must not
          // restart the credit clock while the learner is still thinking.
          while (this.active === active && this.held && !active.controller.signal.aborted) {
            await defaultSleep(100);
          }
          if (!this.owns(active) || active.controller.signal.aborted) return;
        }
        const prepared = attempt === 1 && hearing ? await hearing.response(active.controller.signal) : null;
        if (!this.owns(active) || active.controller.signal.aborted) return;
        await postVoiceTurn({
          prepared,
          // Race server work against the merge window. Even a ready answer
          // must not start during a hesitation. Keep listening long enough
          // to detect a syllable that starts at the very end of the gap.
          beforeRead: this.options.liveInput && handsFree && !held ? async () => {
            // HTTP has already succeeded. An intentional listening pause
            // should never be displayed as a network outage.
            if (attempt > 1 && this.owns(active)) this.options.callbacks.retrying(false);
            const left = active.speechEndAt + VOICE_MERGE_GAP_MS + VAD_MIN_SPEECH_MS - this.options.now();
            if (left > 0) await (this.options.sleep ?? defaultSleep)(left);
          } : undefined,
          fetch: this.options.fetch,
          url: `${this.options.endpoint}/turn`,
          body: form,
          signal: active.controller.signal,
          onSamples: (index, samples) => this.onEvent(active, { t: "samples", index, samples }),
          onEvent: (event) => {
            received += 1;
            this.onEvent(active, event);
          },
        });
        if (active.controller.signal.aborted) return;
        // A socket can disappear after the transcript but before an
        // answer. Replay the same speech only if nothing has been said.
        if (prepared && !active.done && !active.reply.sentences.length && !active.audioStarted) continue;
        this.options.callbacks.retrying(false);
        break;
      } catch (error) {
        if (active.controller.signal.aborted || !this.owns(active)) return;
        if (error instanceof TurnHttpError && error.status !== 429 && error.status < 500) {
          this.options.callbacks.retrying(false);
          const code = error.code;
          if (error.status === 402 || code === "quota" || code === "INSUFFICIENT_CREDITS") this.options.callbacks.fatal("quota");
          else if (code === "max_duration") this.options.callbacks.fatal("max_duration");
          else if (error.status === 404 || error.status === 409) this.options.callbacks.fatal("session_gone");
          else if (this.probe === active) this.resumeAfterProbe(active, "noise");
          else this.failTurn(active, VOICE_TURN_ERROR_MESSAGE.invalid);
          return;
        }
        // Akış yarıda koptu: gelen kısım kalır (söylenen tekrar edilmesin).
        if (received > 0) {
          this.options.callbacks.retrying(false);
          break;
        }
        if (attempt < VOICE_TURN_TRIES) {
          this.options.callbacks.retrying(true);
          await (this.options.sleep ?? defaultSleep)(600 * attempt);
          if (!this.owns(active) || active.controller.signal.aborted) return;
          continue;
        }
        this.options.callbacks.retrying(false);
        // Yoklama gönderilemedi: öğretmen sürdürür (söz kaybolur ama ders kopmaz).
        if (this.probe === active) this.resumeAfterProbe(active, "noise");
        else this.failTurn(active, VOICE_TURN_ERROR_MESSAGE.busy);
        return;
      } finally {
        clearTimeout(timeout);
      }
    }
    // Yoklamanın dökümü gelmeden bağlantı kapandı. Bekleyen öğretmeni bırak.
    if (this.probe === active) {
      this.resumeAfterProbe(active, "noise");
      return;
    }
    if (this.active !== active) return;
    // The response can end mid-sentence, even with a clean HTTP EOF. Only
    // close pending items. Never replay already delivered audio.
    if (!active.done) {
      this.options.callbacks.researching(false);
      this.finishAudio(active);
      this.options.callbacks.notice(VOICE_TURN_ERROR_MESSAGE.busy);
    }
    active.done = true;
    active.reply.done = true;
    this.queueIdle();
  }

  // Sırası gelen metinler eksik ses yüzünden beklemesin. Kuyruk tamamlanmış,
  // çalan ve sırada bekleyen kayıtları zaten yok sayar.
  private finishAudio(active: Active): void {
    for (const stream of active.streams.values()) stream.end(true);
    active.reply.sentences.forEach((_, index) =>
      this.queue.push(index, sentenceId(active.reply.id, index), null));
  }

  private owns(active: Active): boolean {
    return this.active === active || this.probe === active;
  }

  /** Söz cevaplanmayacak (gürültü): satır görünmez, hata gösterilmez, dinleme sürer. */
  private ignoreTurn(active: Active): void {
    active.controller.abort();
    active.done = true;
    active.reply.done = true;
    active.reply.discarded = true;
    if (active.userTurnId) this.dropEmptyUserTurn(active.userTurnId);
    this.pending = null;
    if (this.active === active) {
      this.active = null;
      if (!this.queue.playing) {
        this.options.callbacks.echo(false);
        if (!this.userSpeaking) this.setStatus("listening");
      }
    }
    this.options.callbacks.researching(false);
    this.options.callbacks.wake();
  }

  private failTurn(active: Active, message: string): void {
    this.finishAudio(active);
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

  private localCommand(command: NonNullable<ReturnType<typeof voiceCommand>>, request?: Active): boolean {
    if (!request && this.probe) return false;
    const isProbe = request && request === this.probe;
    const hasLesson = (!request || isProbe) && this.responding;
    if (command === "resume" && !this.pausedByUser) return false;
    // Gerçek duraklatma desteği olmayan eski çıkışlarda "dur" normal kesme yoluna gider.
    if (command === "pause" && (!hasLesson || (this.queue.playing && !(this.options.sink.pause && this.options.sink.resume)))) return false;
    if (command === "repeat" && !this.queue.canReplay) return false;
    if (command === "slow") {
      this.options.callbacks.speed?.(0.9);
      if (!hasLesson && !this.queue.canReplay) return false;
      this.queue.setRate(0.9 / (hasLesson ? this.active?.speed ?? this.generatedSpeed : this.generatedSpeed));
    }
    if (request) {
      if (isProbe) {
        this.dropProbe();
        if (request.userTurnId) this.dropEmptyUserTurn(request.userTurnId);
        this.pending = null;
        this.options.callbacks.retrying(false);
      } else {
        this.ignoreTurn(request);
      }
    }
    if (command === "pause") {
      if (!this.pausedByUser) return this.togglePause();
      this.setStatus("listening");
      return true;
    }
    if (command === "resume") return this.togglePause();
    if (!this.replay() && this.held) {
      this.pausedByUser = false;
      this.releaseHold();
    }
    return true;
  }

  private onEvent(active: Active, event: VoiceTurnEvent | { t: "samples"; index: number; samples: Int16Array }): void {
    if (active.done || active.controller.signal.aborted || !this.owns(active)) return;
    if (event.t === "stt" && !event.ignored && !event.uncertain?.length && !event.deckUncertain && !active.audioStarted && active.kind === "speech") {
      const command = voiceCommand(event.text);
      if (command && this.localCommand(command, active)) return;
      if (command && this.options.onPrepared) {
        if (this.probe === active) this.resumeAfterProbe(active, "noise");
        else this.ignoreTurn(active);
        return;
      }
    }
    if (this.probe === active) {
      if (event.t === "done") return this.resumeAfterProbe(active, "noise");
      // Yoklama: ilk olay yazıya dökümdür. Söz değilse öğretmen sürdürür; sözse araya girme kesinleşir.
      if (event.t === "stt" && event.ignored) {
        this.resumeAfterProbe(active, event.ignored);
        return;
      }
      if (event.t === "error" && (event.code === "stt_empty" || event.code === "stt_failed")) {
        this.resumeAfterProbe(active, "noise");
        return;
      }
      // Boş döküm: karar ardından gelen hata olayıyla verilir.
      if (event.t === "stt" && !event.text.trim()) return;
      this.promoteProbe(active);
    }
    if (this.active !== active) return;
    const now = this.options.now();
    switch (event.t) {
      case "prepared":
        this.options.onPrepared?.(event.snapshot);
        break;
      case "stt": {
        active.deckIntent = undefined;
        if (event.ignored) {
          this.ignoreTurn(active);
          return;
        }
        if (!active.userTurnId) break;
        const turn = this.turns.find((entry) => entry.id === active.userTurnId);
        if (turn) {
          turn.text = event.text.trim();
          // Belirsiz dökümü o anda göster, onaylanmış bir ders veya yeni bir görev sayma.
          turn.uncertain ||= Boolean(event.uncertain?.length || event.deckUncertain ||
            (this.pending?.userTurnId === turn.id && this.pending.deckUncertain));
          turn.final = true;
          this.options.callbacks.transcript({
            id: turn.id, role: "user", text: turn.text, final: true,
            ...(turn.uncertain ? { uncertain: true } : {}),
          });
        }
        // Birleşen sözlerin metni artık biliniyor: sonraki birleşmede ses yeniden gönderilmez.
        if (this.pending && this.pending.userTurnId === active.userTurnId) {
          this.pending.parts = event.text.trim() ? [{ text: event.text.trim(), wav: null }] : [];
          this.pending.deckUncertain ||= Boolean(event.deckUncertain || event.uncertain.length);
          if (this.pending.deckOperationId && !this.pending.deckUncertain && event.text.trim()) {
            active.deckIntent = { operationId: this.pending.deckOperationId, message: event.text.trim() };
          }
        }
        break;
      }
      case "speech_check": {
        active.deckIntent = undefined;
        if (!active.userTurnId || !this.options.callbacks.speechCheck) break;
        const draft = this.turns.find(turn => turn.id === active.userTurnId);
        if (draft) draft.text = "";
        this.dropEmptyUserTurn(active.userTurnId);
        this.pending = null;
        this.options.callbacks.speechCheck(event.check);
        break;
      }
      case "deck_request": {
        const intent = active.deckIntent;
        if (!intent || event.request?.operationId !== intent.operationId ||
            event.request.message !== intent.message || !Array.isArray(event.request.history)) break;
        // Ses başladıktan sonra pending boşalır. Yeni bir söze geçen öğrencinin
        // bekleyen turunu eski açıklamanın sonundaki teklif kapatmamalı.
        if (this.pending ? this.pending.userTurnId !== active.userTurnId || this.pending.deckUncertain
          : !active.audioStarted || this.held || this.userSpeaking) break;
        // İşlemi devretmeden sözü kapat. Yinelenen olay ya da hemen sonraki söz aynı isteği tekrar etmez.
        active.deckIntent = undefined;
        this.pending = null;
        this.options.callbacks.deckRequest?.(event.request);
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
        if (event.index === 0 && active.kind !== "greeting" && !this.held && !active.audioStarted) {
          this.options.callbacks.preview?.(event.text);
        }
        // Kesinleşme sesin sonunda (`settleSentence`): ses gecikse de metin sesten önce açılmaz.
        this.pacer.text({ id: sentenceId(active.reply.id, event.index), role: "assistant", text: event.text, final: false }, now);
        break;
      }
      case "samples":
      case "audio_chunk": {
        let stream = active.streams.get(event.index);
        if (!stream) {
          stream = new PcmStream(event.t === "samples" ? 48_000 : undefined);
          active.streams.set(event.index, stream);
          this.queue.pushStream(event.index, sentenceId(active.reply.id, event.index), stream);
        }
        stream.push(event.t === "samples" ? event.samples : pcm16FromBase64(event.pcm));
        break;
      }
      case "audio": {
        const stream = active.streams.get(event.index);
        if (stream) {
          // Akışlı cümle: ses zaten parça parça geldi; bu olay bitişi bildirir.
          stream.end(event.failed === true);
          break;
        }
        const id = sentenceId(active.reply.id, event.index);
        this.queue.push(event.index, id, event.failed || !event.audio ? null : { data: decodeBase64(event.audio), mime: event.mime ?? "audio/mpeg" });
        break;
      }
      case "card": {
        const max = Math.min(this.options.boardCardMax ?? BOARD_CARD_MAX, BOARD_CARD_MAX);
        if (this.cards.length + this.deferredCards.length >= max) break;
        this.cardSeq += 1;
        const card: BoardCard = { id: `card_${this.cardSeq}`, ...event.card };
        if (this.held) this.deferredCards.push({ card, replyId: active.reply.id });
        else {
          this.cards.push({ ...card, afterTurnId: active.reply.id });
          this.options.callbacks.card(card);
        }
        break;
      }
      case "timing":
        if (this.lastTiming) this.lastTiming.server = event.timing;
        else this.lastTiming = { kind: active.kind, speechEndToFirstAudioMs: null, requestToFirstAudioMs: null, server: event.timing };
        this.options.callbacks.timing?.(this.lastTiming);
        break;
      case "done":
        if (event.backup) this.options.callbacks.notice("Yanıt için yedek modele geçildi. Öğretmenin ve dersin aynı kaldı.");
        this.finishAudio(active);
        active.done = true;
        active.reply.done = true;
        if (active.lastStartedKey === sentenceId(active.reply.id, active.reply.sentences.length - 1)) this.warmListener();
        this.options.callbacks.researching(false);
        this.queueIdle();
        break;
      case "error": {
        this.options.callbacks.researching(false);
        if (event.code === "session_gone" || event.code === "quota" ||
            event.code === "spend_limit" || event.code === "max_duration") {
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
      this.generatedSpeed = active.speed;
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
    if (active && replyOf(key) === active.reply.id) {
      this.pacer.audioStarted(now, durationMs);
      this.pacer.restart(key, now, durationMs);
    }
    if (this.held) return;
    this.options.callbacks.echo(true);
    // Pay the handshake during the greeting or closing sentence, even for
    // a one-word follow-up. Only speechAudio can start sending mic samples.
    if (active && replyOf(key) === active.reply.id) {
      active.lastStartedKey = key;
      if (active.kind === "greeting" ||
          (active.done && key === sentenceId(active.reply.id, active.reply.sentences.length - 1))) this.warmListener();
    }
    if (!this.userSpeaking) this.setStatus("speaking");
    this.options.callbacks.wake();
  }

  private queueIdle(): void {
    if (this.queue.playing || this.queue.onHold) return;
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
      const rest: string[] = [];
      let allFinal = true;
      for (let index = 0; index < reply.sentences.length; index += 1) {
        const full = reply.sentences[index];
        if (full === undefined) {
          allFinal = false;
          continue;
        }
        const view = this.pacer.visible(sentenceId(reply.id, index), now);
        if (!view) {
          allFinal = false;
          if (full.trim()) rest.push(full.trim());
          continue;
        }
        if (view.text) texts.push(view.text);
        if (!view.final) {
          allFinal = false;
          const shownText = view.text.trim();
          const remainder = full.trim().startsWith(shownText) ? full.trim().slice(shownText.length).trim() : "";
          if (remainder) rest.push(remainder);
        }
      }
      const text = texts.join(" ").trim();
      const final = reply.frozen || (reply.done && allFinal && !this.queue.playing) || (reply.done && !reply.sentences.length);
      // Okunmamış kısım yalnız söz sürerken (kesilen ya da kesinleşen sözde yok).
      const upcoming = final ? "" : rest.join(" ").trim();
      // Ses başlamadan satır açılmaz (okunmamış kısım tek başına güncelleme doğurmaz).
      if (!text && !final && reply.shown === null) continue;
      if (reply.shown && reply.shown.text === text && reply.shown.final === final && (reply.shown.upcoming ?? "") === upcoming) continue;
      reply.shown = { text, final, ...(upcoming ? { upcoming } : {}) };
      const turn = this.turns.find((entry) => entry.id === reply.id);
      if (turn) {
        turn.text = text;
        turn.final = final;
      }
      updates.push({
        id: reply.id, role: "assistant", text, final,
        ...(reply.frozen ? { interrupted: true } : {}),
        ...(upcoming ? { upcoming } : {}),
      });
    }
    return updates;
  }

  /** /end gövdesi: boş satırlar düşer, kartın bağlandığı satırın dizini yeni listeye göre. */
  transcriptForEnd(): {
    turns: RealtimeTranscriptTurn[];
    cards: { kind: BoardCard["kind"]; title: string; body: string; afterTurn?: number }[];
  } {
    const kept = this.turns.filter((turn) => !turn.uncertain && turn.text.trim());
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
