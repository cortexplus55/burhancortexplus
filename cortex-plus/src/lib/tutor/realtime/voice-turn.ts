import {
  asksForPdfDeck, deckIssue, explanationDeckMessage, readPodcastCommand, SIMPLIFY_LAST_STEP, pdfDeckQuestion, readDeckCommand, readPdfDeckCommand, resolveDeckTopic, unclearDeckRequest, unclearPodcastRequest,
} from "@/lib/tutor/deck-intent";
import { compareSourceFacts, SLOPE_REFERENCE } from "@/lib/ai/source-disagreement";
import type { VoiceSource } from "./voice-source";
import { independentVoiceQuestion, onlySpokenNotes, selectSpokenNotes } from "./voice-note-selection";
import { readBoardCommand } from "./board-command";
import { practiceExample } from "./practice-examples";
import { voiceCommand } from "./voice-command";
import { historyLabFor } from "@/lib/lab/history-lab";
import { correctLessonTerm, newStudioRequest, voiceFocus } from "./voice-topic";
import { smallCalculation } from "./small-calculation";
import { stepArithmeticIssues } from "@/lib/solve/step-arithmetic";
import { isMicrophoneQuestion } from "@/lib/tutor/realtime/live-board";
import { checkSpokenClaim, isSpokenApproval } from "@/lib/tutor/realtime/spoken-precision";
import { readTeacherDialogue, requestsTeacherExercise } from "@/lib/teacher/dialogue-turn";
import { teacherCharacterByVoice } from "@/lib/teacher/characters";
import { identityRisk, impersonates, safeTutorText, TUTOR_IDENTITY, tutorReply } from "@/lib/teacher/tutor-behavior";
import { explicitCrisisSignal } from "@/lib/learning/message-feelings";
import { CRISIS_SPOKEN_MESSAGE } from "@/lib/safety/crisis-copy";
import { sanitizeBoardCard } from "@/lib/tutor/realtime/board-cards";
import {
  VOICE_FILLER_TEXT,
  VOICE_TTS_CONCURRENCY,
  VOICE_TTS_FORMAT,
  VOICE_TTS_TRIES,
  VOICE_TURN_ERROR_MESSAGE,
  type RealtimeVoiceId,
  type RealtimeActivityResponse,
  type VoiceTurnEvent,
  type VoiceTurnKind,
  type VoiceTurnTiming,
} from "@/lib/tutor/realtime/config";
import { classifyHeard, type HeardVerdict } from "@/lib/tutor/realtime/listen-guard";
import { SpokenTextStream } from "@/lib/tutor/realtime/spoken-text";
import {
  asksSelectedNotes,
  directVoiceExplanation,
  groundingBlock,
  planGrounding,
  runGrounding,
  type DocumentSnippet,
  type GroundingResult,
  type WebFinding,
} from "@/lib/tutor/realtime/voice-grounding";
import { speechCheck } from "@/lib/learning/speech-confirmation";
import { buildVoiceTurnPlan, type VoiceChatMessage, type VoiceHistoryTurn } from "@/lib/tutor/realtime-instructions";

/*
  Yazı tabanlı ses motorunun bir turu (4 Aralık 2026). Saf orkestrasyon: model, arama ve seslendirme bağımlılık olarak
  gelir (uçta OpenAI ve RAG; testte sahte). Olaylar `emit` ile sırayla akar (uç onları NDJSON olarak yazar).

    1. Yazıya döküm: ses parçaları aynı anda (birleşen sözler), önceki parçaların metniyle tek mesaj olur.
       Dinleme bekçisi (10 Aralık 2026, `listen-guard.ts`): her parça sınıflanır; öğretmenin kendi sesinin yankısı ve
       söz olmayan ses (kırıntı, çok düşük güvenli kısa döküm) mesaja girmez. Geriye söz kalmazsa tur burada biter:
       `stt` olayı `ignored` ile gider, model ve seslendirme çağrılmaz, hata gösterilmez.
    2. Araştırma: yalnız gerektiğinde (`planGrounding`); başlarken "araştırıyor" durumu ve tek bekleme cümlesi (yalnız
       ses, geçmişe girmez). Toplam en çok VOICE_GROUNDING_TIMEOUT_MS.
    3. Cevap: amiral gemisi metin modeli akışla. Öğretmen tanımadığı bir terim için `arastir` aracını çağırırsa (önceden
       web araması yapılmadıysa) aynı süreyle web'e bakılır ve cevap ikinci çağrıda yazılır.
    4. Cümle cümle seslendirme: cümle tamamlanır tamamlanmaz sesi başlar (aynı anda en çok VOICE_TTS_CONCURRENCY),
       sırayı istemci korur. Ses üç denemede gelmezse cümle sessiz kalır, metni görünür (sessiz başarısızlık yok).

  İptal (öğrenci araya girdi, Durdur, yeni söz): `signal` model, arama ve seslendirme isteklerinin hepsini keser.
  Hata (yazıya döküm, model): temiz `error` olayı; dakika ücreti değişmez, ek kredi yok.
*/

export type VoiceTurnInput = {
  kind: VoiceTurnKind;
  source?: VoiceSource;
  prepId?: string | null;
  deckOperationId?: string;
  priorDeckUncertain?: boolean;
  supportsSpeechCheck?: boolean;
  /** Untrusted annotation for the current user message only. */
  pointedStep?: string;
  audioParts: File[];
  /** Only a completed server-side transcription, never a client draft. */
  liveSpeech?: Awaited<ReturnType<VoiceTurnDeps["stt"]>>;
  priorText: string[];
  imageDataUrl: string | null;
  history: VoiceHistoryTurn[];
  speed: number;
  voice: RealtimeVoiceId;
  instructions: string;
  knownLevel?: boolean;
  seedHistory: VoiceHistoryTurn[];
  greeting: string;
  /** Öğretmen o sırada konuşuyorduysa az önce söylediği söz (yankı ayrımı için). */
  teacherRecent?: string | null;
  /** Öğretmen susturulduktan sonra sesin sürdüğü süre (ms). */
  afterHoldMs?: number | null;
  /**
   * İstemci akışlı sesi çalabiliyor (11 Aralık 2026, T-3): cevabın ilk cümlesinin sesi parça parça gelir, ilk parça
   * gelince çalmaya başlar. Öbür cümleler bugünkü gibi bütün gelir (ilk cümle çalarken hazır olurlar).
   */
  stream?: boolean;
};

export type UsageRow = { kind: "stt" | "llm" | "tts" | "search" | "search_call"; model: string; tokensIn: number; tokensOut: number; costUsd?: number };

export type VoiceTurnDeps = {
  /** Tek bir kesinleşmiş söz için sunucudan sabit bir anlatım önerisi. Oturuma yazılmaz. */
  teachingCue?: (question: string, signal: AbortSignal) => Promise<string>;
  /** Current paid sessions authorize generation after recognizing a real question. */
  authorizeReply?: (signal: AbortSignal, phase: "check" | "deliver") => Promise<RealtimeActivityResponse>;
  usedBackup?: () => boolean;
  prepareVoice?: (signal: AbortSignal) => void;
  verifiedOpenAI?: boolean;
  now: () => number;
  stt: (
    file: File,
    signal: AbortSignal,
  ) => Promise<{ text: string; uncertain: string[]; model: string; fallback: boolean; seconds: number; confidence?: number | null }>;
  llm: (input: {
    messages: VoiceChatMessage[];
    tools: boolean;
    signal: AbortSignal;
    onEvent: (event: { type: "text"; text: string } | { type: "tool"; id: string; name: string; args: string } | { type: "usage"; model: string; tokensIn: number; tokensOut: number }) => void;
  }) => Promise<void>;
  tts: (input: {
    text: string;
    voice: RealtimeVoiceId;
    speed: number;
    signal: AbortSignal;
    /** Akışlı seslendirme: ses parçaları geldikçe (ham PCM, 16 bit, 24 kHz, tek kanal). */
    onChunk?: (pcm24k: Buffer) => void;
  }) => Promise<{
    audio: Buffer;
    chars: number;
    /** Sesin MIME türü (10 Aralık 2026'dan beri "audio/wav"); yoksa VOICE_TTS_FORMAT. */
    mime?: string;
    /** Gerçek faturalanan birimler; yoksa karakter sayısı tek satır yazılır. */
    usage?: { model: string; tokensIn: number; tokensOut: number }[];
  }>;
  filler: (input: { text: string; voice: RealtimeVoiceId; speed: number }) => Promise<string | null>;
  searchDocuments: (query: string, signal: AbortSignal, documentIds?: string[]) => Promise<DocumentSnippet[]>;
  searchWeb: (query: string, signal: AbortSignal) => Promise<WebFinding | null>;
  ttsModel: string;
  /** Gider satırı (kredi düşmez; yanıttan sonra yazılır). */
  usage: (row: UsageRow) => void;
  log: (event: string, data: Record<string, unknown>) => void;
  /** Testte araştırma süresi kısaltılabilir. */
  groundingTimeoutMs?: number;
  /**
   * G3 (bayrak `moderation_v2`): öğrencinin sözünü denetler. Kriz ya da zararlı istekte seslendirilecek güvenli
   * cevabı döner (model çağrılmaz, araştırma yapılmaz); yoksa null. Verilmezse denetim yok (bugünkü davranış).
   */
  screen?: (text: string) => Promise<string | null>;
};

export const RESEARCH_TOOL = "arastir";

const MIME = `audio/${VOICE_TTS_FORMAT}`;

/** Birden çok sözün metni tek mesaj olur (boşlar düşer). */
export function mergeUserText(parts: readonly string[]): string {
  return parts.map((part) => part.trim()).filter(Boolean).join(" ");
}

// Check simple numeric chains only. Leave variables, units, matrices and
// unrecognised TeX to the normal renderer rather than inferring their meaning.
function badArithmetic(tex: string): boolean {
  const chain = tex.slice(1, -1).replace(/\\(?:times|cdot)(?![a-zA-Z])/gu, "×")
    .replace(/\\div(?![a-zA-Z])/gu, "÷").replace(/\\sqrt\s*\{([\d., ]+)\}/gu, "√($1)")
    .replace(/\^\{(-?\d+)\}/gu, "^($1)");
  return chain.includes("=") && /^[\d+−\-*/÷×·√²³^=.,()\s]+$/u.test(chain) &&
    stepArithmeticIssues(chain, { thousandsDots: true }).length > 0;
}

/** Sıralı tamamlanan işler için küçük eşzamanlılık sınırı. */
function limiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async function run<T>(work: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    active += 1;
    try {
      return await work();
    } finally {
      active -= 1;
      waiting.shift()?.();
    }
  };
}

export async function runVoiceTurn(
  input: VoiceTurnInput,
  deps: VoiceTurnDeps,
  emit: (event: VoiceTurnEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return;
  const character = teacherCharacterByVoice(input.voice).id;
  const started = deps.now();
  const since = () => deps.now() - started;
  const timing: VoiceTurnTiming = {
    sttMs: null,
    groundingMs: null,
    llmFirstTokenMs: null,
    firstSentenceMs: null,
    firstAudioReadyMs: null,
    totalMs: null,
    sttModel: null,
    grounded: [],
  };
  let refused = false;
  const live = () => !signal.aborted && !refused;
  const authorize = async (phase: "check" | "deliver") => {
    if (!deps.authorizeReply) return true;
    const snapshot = await deps.authorizeReply(signal, phase).catch(() => null);
    if (!live()) return false;
    if (!snapshot?.ok) {
      refused = true;
      const reason = snapshot?.code;
      const code = reason === "INSUFFICIENT_CREDITS" || reason === "quota" ? "quota"
        : reason === "spend_limit" || reason === "max_duration" || reason === "session_gone" ? reason : "busy";
      emit({ t: "error", code, message: VOICE_TURN_ERROR_MESSAGE[code], stage: "session" });
      return false;
    }
    if (phase === "deliver") emit({ t: "prepared", snapshot });
    return true;
  };
  // The model streams synchronously. Keep its first output private until
  // the ledger confirms the minute. No sentence or card means no debit.
  let approval: Promise<boolean> | undefined;
  let released = !deps.authorizeReply;
  const buffered: VoiceTurnEvent[] = [];
  const send = (event: VoiceTurnEvent) => {
    if (!live()) return;
    if (!released && (event.t === "sentence" || event.t === "card" || event.t === "deck_request")) {
      buffered.push(event);
      approval ??= authorize("deliver").then(ok => {
        if (!ok || !live()) return false;
        released = true;
        for (const item of buffered.splice(0)) emit(item);
        return true;
      });
      return;
    }
    emit(event);
  };

  // Cümle cümle seslendirme: cümle hazır olunca sesi başlar; sıra istemcide.
  const runTts = limiter(VOICE_TTS_CONCURRENCY);
  const ttsJobs: Promise<void>[] = [];
  let sentenceCount = 0;
  let ttsFailed = 0;
  const spoken: string[] = [];
  const speak = (text: string, speed = input.speed) => {
    const index = sentenceCount;
    sentenceCount += 1;
    spoken.push(text);
    if (timing.firstSentenceMs === null) timing.firstSentenceMs = since();
    send({ t: "sentence", index, text });
    // Akışlı: yalnız ilk cümle (ilk sesin süresi onunla belirlenir); öbürleri o çalarken bütün hâlde hazır olur.
    const streamed = Boolean(input.stream) && index === 0;
    let chunksSent = 0;
    const onChunk = streamed
      ? (pcm: Buffer) => {
          if (!live() || !pcm.length) return;
          if (chunksSent === 0 && timing.firstAudioReadyMs === null) timing.firstAudioReadyMs = since();
          chunksSent += 1;
          send({ t: "audio_chunk", index, pcm: pcm.toString("base64") });
        }
      : undefined;
    ttsJobs.push(
      runTts(async () => {
        if (approval && !await approval) return;
        for (let attempt = 1; attempt <= VOICE_TTS_TRIES && live(); attempt += 1) {
          try {
            const result = await deps.tts({ text, voice: input.voice, speed, signal, ...(onChunk ? { onChunk } : {}) });
            if (!live()) return;
            if (index === 0 && timing.firstAudioReadyMs === null) timing.firstAudioReadyMs = since();
            for (const row of result.usage ?? [{ model: deps.ttsModel, tokensIn: result.chars, tokensOut: 0 }]) {
              deps.usage({ kind: "tts", model: row.model, tokensIn: row.tokensIn, tokensOut: row.tokensOut });
            }
            // Parçalar gittiyse ses istemcide: yalnız bitiş işareti (aynı ses ikinci kez gönderilmez).
            if (chunksSent > 0) send({ t: "audio", index, streamed: true, mime: result.mime ?? MIME });
            else send({ t: "audio", index, audio: result.audio.toString("base64"), mime: result.mime ?? MIME });
            return;
          } catch (error) {
            if (!live()) return;
            deps.log("voice_tts_retry", { index, attempt, streamed: chunksSent > 0, cause: error instanceof Error ? error.name : "unknown" });
            // Parçaların bir kısmı çalındı: yeniden okutmak cümleyi iki kez duyururdu; kalan metin sessiz görünür.
            if (chunksSent > 0) break;
          }
        }
        if (!live()) return;
        ttsFailed += 1;
        send({ t: "audio", index, failed: true, ...(chunksSent > 0 ? { streamed: true } : {}) });
      }),
    );
  };

  let afterExplanation: Extract<VoiceTurnEvent, { t: "deck_request" }> | undefined;
  const finish = async (text: string) => {
    await Promise.all(ttsJobs);
    if (approval && !await approval) return;
    if (afterExplanation && sentenceCount > 0 && text.trim()) send(afterExplanation);
    timing.totalMs = since();
    send({ t: "timing", timing });
    send({ t: "done", text, ...(deps.usedBackup?.() ? { backup:true } : {}) });
    deps.log("voice_turn_timing", { kind: input.kind, ...timing, sentences: sentenceCount, ttsFailed });
  };

  /* --- Açılış selamı: model yok, yalnız seslendirme ------------------------------------------------------------ */
  if (input.kind === "greeting") {
    const greeting = safeTutorText(input.greeting, character);
    speak(greeting);
    await finish(greeting);
    return;
  }

  /* --- 1. Yazıya döküm --------------------------------------------------------------------------------------- */
  let userText = mergeUserText(input.priorText);
  let uncertain: string[] = [];
  let check: ReturnType<typeof speechCheck> = null;
  let deckUncertain = Boolean(input.priorDeckUncertain);
  let verifiedSubject = false;
  if (input.kind === "speech") {
    let results: Awaited<ReturnType<VoiceTurnDeps["stt"]>>[];
    try {
      results = input.liveSpeech ? [input.liveSpeech] : await Promise.all(input.audioParts.map((file) => deps.stt(file, signal)));
    } catch {
      if (!live()) return;
      timing.sttMs = since();
      send({ t: "error", code: "stt_failed", message: VOICE_TURN_ERROR_MESSAGE.stt_failed, stage: "stt" });
      deps.log("voice_turn_failed", { stage: "stt", ...timing });
      return;
    }
    if (!live()) return;
    timing.sttMs = since();
    for (const result of results) {
      deps.usage({ kind: "stt", model: result.model, tokensIn: Math.max(1, Math.round(result.seconds * 3)), tokensOut: 0 });
    }
    timing.sttModel = results.find((result) => result.fallback)?.model ?? results[0]?.model ?? null;
    // Dinleme bekçisi: yankı ve söz olmayan parçalar mesaja girmez.
    const heard = results.map((result) => ({
      result,
      verdict: classifyHeard({
        text: result.text,
        confidence: result.confidence ?? null,
        seconds: result.seconds,
        teacherRecent: input.teacherRecent,
        afterHoldMs: input.afterHoldMs,
      }),
    }));
    const kept = heard.filter((entry) => entry.verdict.verdict === "speech").map((entry) => entry.result);
    const dropped = heard.filter((entry) => entry.verdict.verdict !== "speech");
    deps.log("voice_heard", {
      parts: heard.map((entry) => ({
        verdict: entry.verdict.verdict,
        reason: entry.verdict.reason,
        echoScore: Math.round(entry.verdict.echoScore * 100) / 100,
        confidence: entry.result.confidence == null ? null : Math.round(entry.result.confidence * 100) / 100,
        seconds: Math.round(entry.result.seconds * 10) / 10,
        chars: entry.result.text.length,
      })),
      duringPlayback: Boolean(input.teacherRecent),
      afterHoldMs: input.afterHoldMs ?? null,
    });
    userText = mergeUserText([...input.priorText, ...kept.map((result) => result.text)]);
    // İstemcinin gönderdiği önceki sözler ile taslaklar kişisel not seçemez.
    verifiedSubject = !input.priorText.length && !dropped.length && kept.length > 0 &&
      kept.every(part => !part.uncertain.length && part.confidence != null && part.confidence >= 0.6 && part.confidence <= 1);
    uncertain = [...new Set(kept.flatMap((result) => result.uncertain))].slice(0, 3);
    // Komutla başlayan işlem için bir sayı ya da olumsuzluk kaçırmış olma riskini de denetle.
    if (input.deckOperationId) {
      deckUncertain ||= dropped.length > 0 || uncertain.length > 0 ||
        kept.some(({ confidence }) => confidence != null && (!Number.isFinite(confidence) || confidence < 0.6));
    }
    // Preserve all uncertainty around commands, numbers and unrelated terms.
    // The echo guard saw the original sound transcript, not the corrected one.
    if (kept.length && !input.imageDataUrl && !input.priorText.length) {
      const repaired = correctLessonTerm(userText);
      if (repaired !== userText) {
        userText = repaired;
        uncertain = uncertain.filter(word => !/^üst(?:ün(?:ü)?|lü)$/iu.test(word));
      }
    }
    const anyHeard = results.some((result) => result.text.trim());
    if (!kept.length && dropped.length && anyHeard && !userText) {
      // Söz yok: cevap verilmez. (Birleşen önceki sözün metni varsa tur o metinle sürer; gerçek söz cevapsız kalmaz.)
      const ignored: Exclude<HeardVerdict, "speech"> = dropped.some((entry) => entry.verdict.verdict === "echo") ? "echo" : "noise";
      send({ t: "stt", text: userText, uncertain: [], model: timing.sttModel ?? "", fallback: results.some((result) => result.fallback), ignored });
      timing.totalMs = since();
      send({ t: "timing", timing });
      send({ t: "done", text: "" });
      deps.log("voice_turn_ignored", { ignored, ...timing });
      return;
    }
    if (input.supportsSpeechCheck && !input.imageDataUrl && uncertain.length) {
      check = speechCheck(userText, uncertain);
    }
    if (!check) send({
      t: "stt",
      text: userText,
      uncertain,
      ...(deckUncertain ? { deckUncertain: true as const } : {}),
      model: timing.sttModel ?? "",
      fallback: results.some((result) => result.fallback),
    });
    if (!userText) {
      send({ t: "error", code: "stt_empty", message: VOICE_TURN_ERROR_MESSAGE.stt_empty, stage: "stt" });
      return;
    }
  } else if (!userText) {
    userText = "(Öğrenci bir fotoğraf paylaştı; ne gördüğünü kısaca söyle ve neyi sormak istediğini anlamaya çalış.)";
  }

  /* --- 1b. Kriz denetimi (G3): güvenli cevap seslendirilir; model ve araştırma çağrılmaz -------------------------- */
  const hasAudio = Boolean(input.liveSpeech || input.audioParts.length);
  const studentText = hasAudio || input.priorText.length ? userText : "";
  if (!live()) return;
  let screenFailed = false;
  const screened = deps.screen && studentText ? await deps.screen(studentText).catch(() => {
    screenFailed = true;
    return null;
  }) : null;
  const safeReply = screened ?? (explicitCrisisSignal(studentText) ? CRISIS_SPOKEN_MESSAGE : null);
  const pause = input.kind === "speech" && !input.imageDataUrl && !uncertain.length && userText.length <= 160 &&
    /(?:^|\s)(?:dur|bekle|ara\s+ver|mola\s+ver|bırak|birak|sonra\s+devam|pause|stop)/iu.test(userText) &&
    readTeacherDialogue(userText, [], "voice")?.cue === "pause";
  if (!live()) return;
  if (deps.authorizeReply && (safeReply || !check)) {
    // Playback controls are applied by the browser on the stt event. Never
    // charge or synthesize an acknowledgement, even if cancellation is late.
    if (!safeReply && input.kind === "speech" && !uncertain.length && !deckUncertain &&
        (voiceCommand(userText) || readBoardCommand(userText) || pause)) {
      send({ t: "done", text: "" });
      return;
    }
    if (!await authorize("check")) return;
  }
  if (safeReply) {
    if (!live()) return;
    deps.log("voice_turn_screened", { kind: input.kind });
    for (const sentence of safeReply.split(/(?<=[.!?])\s+/).filter(Boolean)) speak(sentence);
    await finish(safeReply);
    return;
  }

  /* --- 2. Araştırma (yalnız gerektiğinde) ----------------------------------------------------------------------- */
  if (!live()) return;
  // Hold the transcript outside conversation history. Never look up, assess or act on
  // the uncertain statement. Crisis screening always takes precedence.
  if (check) {
    send({ t: "speech_check", check });
    timing.totalMs = since();
    send({ t: "timing", timing });
    send({ t: "done", text: "" });
    return;
  }
  // İstemci desteği açıkça bildirir. Modelin cevabı ve geçmiş tek başına işlem başlatamaz.
  if (input.kind === "speech" && input.deckOperationId && !input.imageDataUrl) {
    const pdfDeck = readPdfDeckCommand(userText);
    const pdf = pdfDeck ?? (readPodcastCommand(userText)?.pdf ? true : null);
    const combined = !pdf && explanationDeckMessage(userText);
    const command = pdfDeck ?? readDeckCommand(combined || userText) ?? readPodcastCommand(combined || userText);
    const unclearPdf = !command && asksForPdfDeck(userText);
    const unclearPodcast = !command && unclearPodcastRequest(userText);
    if (!command && (unclearPdf || unclearPodcast || unclearDeckRequest(userText))) {
      const question = unclearPodcast ? "Podcast için tek bir PDF seçer misin veya konuyu açıkça söyler misin?" : unclearPdf ? pdfDeckQuestion(null)
        : "Kartları hangi konuda ve kaç tane hazırlayayım? İstersen doğru yanlış olarak da isteyebilirsin.";
      speak(question);
      await finish(question);
      return;
    }
    if (command) {
      // Dosya adı, hazırlık ve kimlik yalnız oturumdan gelir. Öğrenciye ait
      // tek PDF yoksa önceki konudan veya listedeki ilk belgeden kart üretme.
      const source = input.source;
      const documentId = pdf && source && source.mode !== "general" && !source.unavailable &&
        source.documentIds.length === 1 ? source.documentIds[0] : undefined;
      const selected = documentId && /\.pdf$/iu.test(source?.documentNames?.[documentId] ?? "")
        ? { documentId, ...(input.prepId ? { prepId: input.prepId } : {}) } : null;
      const history = pdf || (command.kind !== "podcast" && command.fromMistakes) ? [] : [...input.seedHistory, ...input.history].slice(-8)
        .map(({ role, text }) => ({ role, text: text.slice(0, 1000) }));
      const missingSource = pdf ? (selected ? null : pdfDeck ? pdfDeckQuestion(pdfDeck) : "Podcast için tek bir PDF seçer misin?")
        : source?.mode === "only"
          ? "Yalnızca notlarını kullanıyorum. Tek bir PDF seçip “Bu PDF’den” diyerek isteğini tekrar söyler misin?"
          : resolveDeckTopic(command, history) ? null : "Hangi konu için istediğini de ekleyerek tekrar söyler misin?";
      const clarification = screenFailed
        ? "İsteğini şu an kontrol edemedim. Biraz sonra tekrar dener misin?"
        : deckUncertain
          ? command.kind === "podcast" ? "Tam duyamadım. Podcast isteğini tekrar söyler misin?" : "Tam duyamadım. Konuyu, kart türünü ve sayısını tekrar söyler misin?"
          : command.kind === "podcast" ? missingSource : deckIssue(command) ?? missingSource;
      const request = { operationId: input.deckOperationId, message: userText, history, ...selected };
      if (combined && !clarification && !uncertain.length) {
        // Eşleştirmede tam ses dökümü kalır. Model sadece ders açıklamasını
        // yapar. Üretim için ayrı onay teklifi yanıtın sonunda gösterilir.
        afterExplanation = { t: "deck_request", request };
        userText = SIMPLIFY_LAST_STEP;
      } else {
        if (!clarification && !combined) send({ t: "deck_request", request });
        const reply = clarification ?? (combined ? "Tekrar söyler misin?" : command.kind === "podcast"
          ? "Podcast isteğini aldım. Konuyu ve ücreti kontrol edip onaylayabilirsin." : command.kind === "true_false"
          ? `${command.count} doğru yanlış sorusu istediğini anladım.`
          : `${command.count} çalışma kartı istediğini anladım.`);
        speak(reply);
        await finish(reply);
        return;
      }
    }
  }

  // Yalnız bu turdaki gerçek ses dökümünü doğrula. Donanım, izin veya
  // hoparlör hakkında çıkarım yapma. Ek soru varsa sözün tamamı işlensin.
  if (input.kind === "speech" && hasAudio && !input.priorText.length &&
      !input.imageDataUrl && !uncertain.length &&
      isMicrophoneQuestion(userText)) {
    const reply = "Bu mesajın yazıya döküldü. Doğru duyduğumu ekrandaki yazıdan kontrol edebilirsin.";
    for (const part of reply.split(/(?<=\.)\s+/u)) speak(part);
    await finish(reply);
    return;
  }

  // Pure interface requests must not trigger a new lesson or another card.
  // The browser owns actual board history, playback and microphone state.
  if (input.kind === "speech" && !input.imageDataUrl && !uncertain.length) {
    const board = readBoardCommand(userText);
    const audio = voiceCommand(userText);
    const ack = board ? "Tamam." : audio === "slow" ? "Tamam, daha yavaş ilerleyelim."
      : audio === "repeat" ? "Hangi adımı tekrar anlatayım?" : null;
    if (ack) {
      speak(ack);
      await finish(ack);
      return;
    }
  }

  // Kısa ve açık bir duraklama isteği, güvenlik denetiminden sonra yalnızca
  // onaylanır. “Bir saniye” tek başına süre sorusunun cevabı da olabilir.
  // Parçaları birleştirilmiş sözün tamamı komut olmalı, bir öneki değil.
  if (pause) {
    const reply = "Tamam, bekliyorum.";
    speak(reply);
    await finish(reply);
    return;
  }

  const previous = [...input.seedHistory, ...input.history].reverse().find((item) => item.role === "user");
  const direct = !input.imageDataUrl && tutorReply({
    text: userText, character,
    previous: previous?.text, verifiedOpenAI: deps.verifiedOpenAI,
  });
  // Ses tanıma emin değilse yanlış duyulmuş bir sözü hakaret ya da kimlik sorusu sayma.
  // Kriz denetimi yukarıda, olağan ders terimlerinin doğrulaması aşağıda kalır.
  if (direct && uncertain.some(word => word.trim())) {
    const clarify = "Seni tam duyamadım. Son söylediğini tekrar eder misin?";
    speak(clarify);
    await finish(clarify);
    return;
  }
  if (direct) {
    speak(direct.reply);
    if (!direct.remaining) {
      await finish(direct.reply);
      return;
    }
    userText = direct.remaining;
    uncertain = uncertain.filter((word) => userText.includes(word));
  }

  // Recognized practice exchanges share the normal safety, minute and audio
  // pipeline. A document, a selected line or an open conversation stays intact.
  if (process.env.NEXT_PUBLIC_BILGE_LABS === "on" && !screenFailed && !direct &&
      !input.imageDataUrl && !input.pointedStep &&
      (!input.source || input.source.mode === "general" ||
       (input.source.mode === "mixed" && !input.source.unavailable && input.source.documentIds.length === 0))) {
    const example = practiceExample([...input.seedHistory, ...input.history], userText,
      !uncertain.length && !deckUncertain && (!hasAudio || verifiedSubject));
    if (example) {
      for (const line of example) speak(line.text, line.speed);
      await finish(spoken.join(" "));
      return;
    }
  }

  let researching = false;
  const startResearch = () => {
    if (researching) return;
    researching = true;
    send({ t: "status", status: "researching" });
    if (deps.authorizeReply) return;
    void deps
      .filler({ text: VOICE_FILLER_TEXT, voice: input.voice, speed: input.speed })
      .then((audio) => {
        if (audio && sentenceCount === 0 && timing.totalMs === null) send({ t: "filler", text: VOICE_FILLER_TEXT, audio, mime: MIME });
      })
      .catch(() => undefined);
  };
  const focus = voiceFocus(userText, [...input.seedHistory, ...input.history]);
  const newActivity = !uncertain.length && newStudioRequest(userText);
  if (input.pointedStep && (focus.changed || newActivity)) input = { ...input, pointedStep: undefined };
  const plan = planGrounding({ text: userText, uncertain });
  const { source } = input;
  const askedForNotes = plan.documents;
  const requireNotes = source?.mode === "only" || Boolean(source && askedForNotes && onlySpokenNotes(userText));
  if (requireNotes || (source?.mode === "mixed" && source.documentIds.length &&
      !input.imageDataUrl && !input.pointedStep && asksSelectedNotes(userText))) plan.documents = true;
  if (source && plan.documents && (source.mode === "general" || !source.documentIds.length)) {
    speak("Bu görüşmede bir belge seçili değil. Notunu seçip tekrar sorabilir misin?");
    await finish(spoken.join(" "));
    return;
  }
  const last = input.history.at(-1) ?? input.seedHistory.at(-1);
  const lastReply = !input.imageDataUrl && last?.role === "assistant" && input.history.at(-2) === previous
    ? last.text : undefined;
  const selection = source && plan.documents ? selectSpokenNotes(userText, source, previous?.text, lastReply) : null;
  if (selection?.clarification) {
    speak(selection.clarification);
    await finish(spoken.join(" "));
    return;
  }
  const notesOnly = requireNotes || Boolean(selection?.followUp && previous && onlySpokenNotes(previous.text));
  if (notesOnly || selection?.named || (source && askedForNotes && asksSelectedNotes(userText))) plan.web = false;
  let grounding: GroundingResult | null = null;
  if (plan.documents || plan.web) {
    startResearch();
    const groundStarted = deps.now();
    grounding = await runGrounding(plan, {
      now: deps.now,
      searchWeb: deps.searchWeb,
      searchDocuments: (query, abort) => deps.searchDocuments(
        selection?.followUp && previous ? previous.text + " " + query : query, abort, selection?.ids,
      ),
    }, { query: userText, signal, timeoutMs: deps.groundingTimeoutMs });
    // A closest embedding result is not necessarily about this question.
    // Apply the same topic check to a named/only file without expanding access.
    // A mismatch in strict mode follows the existing "could not verify" path.
    if (grounding.documents.length) {
      grounding.documents = grounding.documents.filter(doc => !focus.conflicts(doc.content, doc.documentName));
      if (!grounding.documents.length && !grounding.web && !grounding.missing.length &&
          !askedForNotes && !notesOnly && !selection?.named) grounding = null;
    }
    timing.groundingMs = deps.now() - groundStarted;
    if (grounding?.documents.length) timing.grounded.push("documents");
    if (grounding?.web) timing.grounded.push("web");
    if (!live()) return;
    send({ t: "status", status: "answering" });
    // Eşleşme yoksa modelin hafızasından, web'den veya başka bir nottan
    // cevap üretip bunu belgeye atfetmesine fırsat verme.
    const missingNamed = selection?.named && selection.ids.some(id =>
      !grounding?.documents.some(doc => doc.documentId === id));
    if (source && (missingNamed || ((notesOnly || askedForNotes) && !grounding?.documents.length))) {
      speak("Seçtiğin kaynakta bunu doğrulayamadım. İlgili sayfayı söyler misin?");
      await finish(spoken.join(" "));
      return;
    }
    if (grounding && !uncertain.length && (notesOnly || source?.mode === "mixed")) {
      const result = compareSourceFacts(userText, grounding.documents, !notesOnly);
      if (result && (notesOnly || result.kind === "supplement")) {
        if (result.kind !== "clarify") {
          const quotes = result.kind === "supplement" ? [result.first] : [result.first, result.second];
          const rows = quotes.map(({ page, value }, index) => {
            const basename = page.documentName.split(/[\\/]/).pop()?.replace(/[^\p{L}\d ._-]/gu, "").trim().slice(0, 48);
            const name = basename && !impersonates(basename, character) ? basename : "Not " + (index + 1);
            return name + " · s. " + page.pageNumber + " · " + value;
          });
          if (result.kind === "supplement") rows.push(SLOPE_REFERENCE.title + " · " + SLOPE_REFERENCE.value);
          const formula = result.kind === "supplement" || result.kind === "formula";
          const title = formula ? "Eğim · Pay ve payda" : result.kind === "agreement" ? "İki notta da aynı" : "Kaynaklar farklı değerler veriyor";
          const card = sanitizeBoardCard({ kind: "concept", title, body: rows.join(formula ? " ↔ " : " / ") });
          if (card) send({ t: "card", card });
        }
        for (const sentence of result.notice.split(/(?<=\.) /u)) speak(sentence);
        await finish(result.notice);
        return;
      }
    }
  }

  /* --- 3. Cevap (akış) + 4. cümle cümle seslendirme --------------------------------------------------------------- */
  const directExplanation = !input.imageDataUrl && !grounding &&
    directVoiceExplanation(userText, last?.role === "assistant" ? last.text : undefined);
  // Kaynağı daraltınca önceki dosyanın sayıları yeni alıntının yanına taşınmasın.
  // Keep comparison and selected-document turns intact. A fresh, dated map
  // must not inherit the prior day's answer as context for the new event.
  const selectedMap = input.pointedStep &&
    /^(?:Panama Kanalı · |\d{1,2} \p{L}+ \d{4} · (?:Berlin|Potsdam|Batı Berlin|Batıdaki işgal bölgeleri) · )/u.test(input.pointedStep) &&
    /^(?:bu adımı anlamadım|burayı anlat|bu adımı açıkla)[.?!]*$/u.test(userText.toLocaleLowerCase("tr").trim());
  const datedMap = !uncertain.length && !plan.documents && !input.imageDataUrl &&
    (selectedMap || (newActivity && /\b\d{4}\b/u.test(userText) && historyLabFor(userText, "")));
  const isolate = datedMap || selection?.named || (focus.changed && !input.imageDataUrl && !input.pointedStep) || (source?.mode === "mixed" && !plan.documents &&
    (independentVoiceQuestion(userText) || /genel olarak|genel bilgi/iu.test(userText)));
  // Suppress conflicting passive prep metadata, never the safety rules or
  // restrictions set by the student's active exercise.
  const instructions = input.instructions.split("\n")
    .filter(line => !line.startsWith("PASİF BİLGİ (") || !focus.conflicts(line)).join("\n");
  const { messages, check: lessonCheck } = buildVoiceTurnPlan({
    knownLevel: input.knownLevel,
    instructions: directExplanation
      ? instructions + "\nDoğrudan yanıtla. Terimi tanımıyorsan tahmin etme, kısa bir açıklama iste."
      : instructions,
    pointedStep: input.pointedStep,
    seedHistory: isolate ? [] : input.seedHistory,
    history: selection?.followUp && previous ? [previous] : isolate ? [] : input.history,
    userText,
    uncertain,
    imageDataUrl: input.imageDataUrl,
    grounding: groundingBlock(grounding, notesOnly),
  });
  const stream = new SpokenTextStream();
  const held: string[] = [];
  // Bir ipucunu çözüme, bir testi açıklamaya çevirmemek için düzeltmeyi
  // yalnız açıklayıcı yanıtta uygula. Talep edilen alıntı ve çeviriyi koru.
  const hintRequested = readTeacherDialogue(userText, [], "voice")?.cue === "hint";
  const applyDefinitions = !uncertain.length && !input.imageDataUrl && !requestsTeacherExercise(userText) &&
    !/(?:çevir|alıntı|aynen|olduğu gibi|tekrarla|\boku(?:r|yabilir|yun|sana)?\b|yanlış örnek|hata(?:yı)? bul|yanlışı bul|doğru[\s/-]+yanlış|test et)/iu.test(userText);
  let correctedDefinition = false;
  let cardSent = false;
  // "Evet. [hatalı tanım]" akışta ayrı parçalarda gelebilir. Yalnız tek
  // başına kalan onayı beklet, normal cümlenin sesini hemen başlat.
  const approvals: string[] = [];
  // Only constrain a closing check in an explanation. Keep the first answer,
  // clarification, exercise and source flows intact. A question inside an
  // explanation ("Neden? Çünkü…") is not a closing check.
  let closingQuestion: string | null = null;
  const releaseQuestion = (final = false) => {
    if (!closingQuestion) return;
    const text = closingQuestion;
    closingQuestion = null;
    if (final) {
      const clarify = /(?:kastediyor|kastettin|hangisini|hangi (?:konu|adım|anlam|sayfa|terim)|netleştirebilir|tekrar söyler)/u.test(text.toLocaleLowerCase("tr"));
      // A streamed opening clause can be split at a comma. Count completed
      // statements, not audio pieces, before allowing a closing question.
      const example = spoken.filter(line => /[.!…]$/u.test(line)).length > 1 ||
        spoken.some(line => /(?:örneğin|mesela|örnek olarak)/u.test(line.toLocaleLowerCase("tr")));
      if (!clarify && (lessonCheck !== "once" || !example)) return;
    }
    speak(text);
  };
  const explain = (sentence: string) => {
    if (lessonCheck && spoken.length && sentence.endsWith("?")) {
      const words = sentence.toLocaleLowerCase("tr").replace(/[^\p{L}\d]+/gu, " ").trim();
      if (/^(?:(?:şimdi|peki) )?(?:anladın mı|anlaşıldı mı|devam edelim mi|buraya kadar tamam mı|hazır mısın)$/u.test(words)) return;
      closingQuestion ??= sentence;
      return;
    }
    releaseQuestion();
    speak(sentence);
  };
  const releaseApprovals = () => {
    if (approvals.length) releaseQuestion();
    for (const yes of approvals) speak(yes);
    approvals.length = 0;
  };
  const sayClaim = (sentence: string) => {
    if (correctedDefinition) return;
    if (applyDefinitions && isSpokenApproval(sentence)) {
      approvals.push(sentence);
      return;
    }
    const checked: ReturnType<typeof checkSpokenClaim> = applyDefinitions ? checkSpokenClaim(sentence) : { text: sentence };
    if (checked.stop) {
      approvals.length = 0;
      closingQuestion = null;
      correctedDefinition = true;
      const replacement = hintRequested ? checked.hint ?? "Önce verilen büyüklüklerin birimlerini karşılaştır." : checked.text;
      for (const part of replacement.split(/(?<=[.!?])\s+/u)) speak(part);
      return;
    }
    releaseApprovals();
    explain(checked.text);
  };
  const publish = (chunk: ReturnType<SpokenTextStream["push"]>) => {
    if (correctedDefinition) return;
    for (const sentence of chunk.sentences) {
      if (held.length || identityRisk(sentence)) {
        held.push(sentence);
        continue;
      }
      sayClaim(sentence);
      if (correctedDefinition) return;
    }
    for (const raw of chunk.cards) {
      if (cardSent) break;
      const card = sanitizeBoardCard(raw);
      if (!card || impersonates(card.title + " " + card.body, character)) continue;
      // In explanations the board holds the example, not a second quiz.
      if (lessonCheck && card.body.includes("?") && /^(?:soru|kontrol|sıra sende|sen dene|alıştırma)(?:\s|$)/u.test(card.title.toLocaleLowerCase("tr"))) continue;
      if (focus.conflicts(card.title + " " + card.body)) continue;
      if (applyDefinitions && card.kind === "formula" && badArithmetic(card.body)) continue;
      // Kart bazen açıklamadan önce gelir. Hatalı başlık veya tek bir
      // hatalı özet maddesi de olsa düzeltilecek tanımı ekrana taşıma.
      if (applyDefinitions && [card.title, card.body].some(field =>
        field.replace(/^\$|\$$/gu, "").split(/\n|(?<=[.!?;])\s+/u).some(part => checkSpokenClaim(part).text !== part))) continue;
      // A match is not proof that every statement in the answer is supported.
      // No model-supplied filenames or page guesses. Never expose snippets or links.
      // Birden çok dosya geldiğinde tek eşleşmeyi tüm cevabın kaynağı gibi gösterme.
      const docs = grounding?.documents ?? [];
      const doc = new Set(docs.map(item => item.documentId ?? item.documentName)).size === 1 ? docs[0] : undefined;
      const name = doc?.documentName.split(/[\\/]/).pop()?.replace(/[\p{C}]/gu, "").trim().slice(0, 80);
      const page = doc?.pageNumber;
      if (name && !impersonates(name, character)) {
        card.match = { name, page: page && Number.isSafeInteger(page) && page > 0 ? page : null };
      }
      cardSent = true;
      send({ t: "card", card });
    }
  };
  let gotText = false;
  const takeText = (text: string) => {
    if (!gotText) {
      gotText = true;
      if (timing.llmFirstTokenMs === null) timing.llmFirstTokenMs = since();
    }
    publish(stream.push(text));
  };

  const mayAdapt = verifiedSubject && !uncertain.length && !deckUncertain && !screenFailed &&
    !input.imageDataUrl && !input.pointedStep && !source?.unavailable && !notesOnly &&
    !plan.web && !plan.documents && !grounding && !hintRequested &&
    !input.instructions.includes("Bağımsız uygulama sürüyor") &&
    (directExplanation || /(?:^| )(?:nedir|öğret|öğretir misin|örnek ver)[.!?]*$/iu.test(userText));
  const ask = async (list: VoiceChatMessage[], tools: boolean) => {
    let toolCall: { id: string; name: string; args: string } | null = null;
    // Yeniden denemede izin ve konu tekrar okunur. Bir önceki denemenin önerisi
    // araştırmaya, geçmişe veya başka bir konuşmaya taşınmaz.
    const cue = mayAdapt && list === messages && deps.teachingCue
      ? await deps.teachingCue(userText, signal).catch(() => "") : "";
    if (!live()) return null;
    const first = list[0];
    const adapted: VoiceChatMessage[] = cue && first?.role === "system"
      ? [{ role: "system", content: first.content + "\n" + cue }, ...list.slice(1)]
      : list;
    await deps.llm({
      messages: adapted,
      tools: tools && !cue,
      signal,
      onEvent: (event) => {
        if (event.type === "text") takeText(event.text);
        else if (event.type === "tool") { if (!cue) toolCall ??= event; }
        else deps.usage({ kind: "llm", model: event.model, tokensIn: event.tokensIn, tokensOut: event.tokensOut });
      },
    });
    return toolCall as { id: string; name: string; args: string } | null;
  };

  // Önceden web'e bakılmadıysa öğretmen tanımadığı terim için aracı çağırabilir.
  const toolsAllowed = !input.pointedStep && !plan.web && !directExplanation && !plan.documents && !notesOnly;
  // A fresh, unambiguous calculation needs no completion. Keep the same
  // moderation, card validation, timing, TTS, cancellation and usage pipeline.
  // Existing dialogue may contain a request not to reveal a solution.
  const calculation = (source?.mode === "general" || source?.mode === "mixed") &&
    !notesOnly && !askedForNotes && !grounding && !uncertain.length && !screenFailed &&
    !direct && !input.imageDataUrl && !input.pointedStep && !previous &&
    !input.instructions.includes("Bağımsız uygulama sürüyor") ? smallCalculation(userText) : null;
  let answered = calculation !== null;
  if (calculation) {
    gotText = true;
    publish(stream.push(calculation));
  }
  for (let attempt = 1; attempt <= 2 && !answered; attempt += 1) {
    try {
      const call = await ask(messages, toolsAllowed);
      if (!live()) return;
      if (toolsAllowed && call && call.name === RESEARCH_TOOL && !gotText) {
        startResearch();
        let query = userText;
        try {
          const parsed = JSON.parse(call.args || "{}") as { sorgu?: unknown };
          if (typeof parsed.sorgu === "string" && parsed.sorgu.trim()) query = parsed.sorgu.trim();
        } catch {
          // bozuk argüman: sözün kendisiyle aranır
        }
        const groundStarted = deps.now();
        const found = await runGrounding(
          { documents: false, web: true, webQuery: query, reasons: ["tool"] },
          deps,
          { query, signal, timeoutMs: deps.groundingTimeoutMs },
        );
        timing.groundingMs = (timing.groundingMs ?? 0) + (deps.now() - groundStarted);
        if (found.web) {
          timing.grounded.push("web");
        }
        if (!live()) return;
        send({ t: "status", status: "answering" });
        const followUp: VoiceChatMessage[] = [
          ...messages,
          { role: "system", content: groundingBlock(found) ?? "ARAŞTIRMA EKSİK: bu bilgi doğrulanamadı; uydurma, doğrulayamadığını söyle." },
        ];
        await ask(followUp, false);
      }
      answered = true;
    } catch (error) {
      if (!live()) return;
      deps.log("voice_llm_retry", { attempt, gotText, cause: error instanceof Error ? error.name : "unknown" });
      // Metin akmaya başladıysa yeniden denenmez (söylenen tekrar edilmesin): eldekiyle bitirilir.
      if (gotText) answered = true;
    }
  }
  if (!live()) return;
  publish(stream.flush());
  if (held.length) {
    const joined = held.join(" ");
    if (impersonates(joined, character)) {
      approvals.length = 0;
      closingQuestion = null;
      for (const sentence of safeTutorText(joined, character).split(/(?<=[.!?])\s+/)) {
        if (!direct || sentence !== TUTOR_IDENTITY) speak(sentence);
      }
    } else {
      for (const sentence of held) sayClaim(sentence);
    }
  }
  releaseApprovals();
  releaseQuestion(true);
  if (!gotText || !spoken.length) {
    await Promise.all(ttsJobs);
    if (approval && !await approval) return;
    send({ t: "error", code: "llm_failed", message: VOICE_TURN_ERROR_MESSAGE.llm_failed, stage: "llm" });
    deps.log("voice_turn_failed", { stage: "llm", ...timing });
    return;
  }
  await finish(spoken.join(" "));
}
