/**
 * Yol etkinliği oturumunun tek yaşam döngüsü (30 Ekim 2026): açılış (düğüm başına bir kez), sürdürme, başlatma,
 * cevap kaydı, parça parça yoklama, bitirme, sonuç bekleme ve yoklama. Ekran bileşenleri yalnız çizer; aşama ve
 * istekler burada. `router.refresh()` sunucu özelliklerini yenilese de açılış yeniden koşmaz (`openedForRef`).
 */
import { forgetInterruptedLesson } from "@/lib/learning/interrupted-lesson";
import { peekInstantLesson, type LessonPreview } from "@/lib/learning/instant-lesson";
import { ANSWER_LOCK_KEY, lockedKeys } from "@/lib/learning/answer-lock";
import { mapToOptions, placeKeyOnShown, sameChoice } from "@/lib/learning/option-match";
import { useRouter } from "next/navigation";
import { LESSON_PROGRESS_POLL_MS, LESSON_PROGRESS_FAST_POLL_MS, LESSON_PROGRESS_FAST_POLLS, lessonProgressDelay } from "@/components/parity/lesson-wait";
import { takeNodeClick } from "@/lib/learning/node-open-click";
import { useEffect, useMemo, useRef, useState } from "react";
import { freeLimitReachedLine, freeReexplainBadge } from "@/lib/billing/free-meters";
import { toast } from "sonner";
import { COMPLETE_TIMEOUT_MS, SAVE_RETRY_DELAYS_MS, SAVE_TIMEOUT_MS, fetchWithRetry, isTransportFailure } from "@/lib/learning/retry-fetch";
import { answerSaveSummary, clearAttemptDraft, countAnswerKeys, diffAnswerKeys, markAttemptDraftSaved, mergeDraftIntoServer, readAttemptDraft, writeAttemptDraft } from "@/lib/learning/attempt-draft";
import { describeGenerationFailure, generationFailureCode, type GenerationFailure } from "@/lib/learning/generation-failure";
import { useIsFounder, useStudentShellAccount } from "@/lib/student/student-shell-context";
import { creditGateCopy } from "@/lib/billing/free-reach";
import { announceStarsEarned } from "@/lib/stars/events";
import type { CoachMessage } from "@/components/parity/exam-node-coach";
import type { RevisitItem } from "@/lib/learning/lesson-revisit";
import { readPlayLessonV3 } from "@/lib/learning/lesson-play-v3";
import type { CheckGradeVariant, GradeCheckResult, LessonCheckAnswer } from "@/lib/learning/lesson-play";
import { awaitPodcastCheck, podcastCheckPending } from "@/lib/learning/podcast-check";
import { AUTO_RETRY_CODES, AUTO_RETRY_DELAY_MS, BUSY_CODE, BUSY_MAX_RETRIES, BUSY_RETRY_DELAY_MS, postJsonWithRetry } from "@/lib/learning/generation-retry";
import { topicGainWorthShowing, type TopicGain } from "@/components/parity/topic-gain-card";
import { parsePathChange, type PathChange } from "@/lib/learning/path-change";
import { unscoredResult } from "@/lib/learning/node-result";
import type { PublicQuizQuestion } from "@/lib/learning/exam-quiz";
import { activityTally, tallyScore } from "@/lib/learning/answer-tally";
import { ALL_TOPICS_LABEL, PREP_WIDE_TARGET_KINDS } from "@/lib/learning/prep-wide-target";
import { mergeStreamedQuestions } from "@/lib/learning/quiz-delivery";
import type { ReadinessScreen } from "@/lib/learning/readiness-screen";
import type { WrittenExamReview } from "@/lib/learning/written-exam-review";
import type { OralTopicRow } from "@/components/parity/oral-exam-flow";
import { DEFAULT_ORAL_TEACHER_MOOD, oralVoicePercent, oralVoiceTopicLabel, oralWrittenPercent, reviewItemsFromQuestions, reviewItemsFromTranscript, type OralMessage, type OralTeacherMoodId } from "@/lib/learning/oral-exam-chrome";
import { ORAL_ALL_TOPICS, oralReviewItemFromGrade, oralScoreFraction, type OralExamReport, type OralLength, type OralProbeKind } from "@/lib/learning/oral-exam";
import { PLAN_NODE_META, type PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { topicLabelsMatch } from "@/lib/learning/study-tools";
import { normalizeChapters } from "@/lib/learning/podcast-script";
import { DEFAULT_FAMILIARITY, DEFAULT_MOOD, parseMood, type Familiarity, type Mood } from "@/lib/learning/session-signals";
import type { LevelHint } from "@/lib/learning/prep-level";
import { onGenerationSucceeded } from "@/lib/credits/spendable";
import { difficultyFromFamiliarity, openingStage, readSavedSignals, signalsSkippedToday, stepAfterMood } from "@/lib/learning/lesson-open";
import { useLearningTimer } from "@/components/learning/use-learning-timer";
import type { LearningSurface } from "@/lib/learning/learning-time";
import { finalRetries, missedCards, spacedRetry } from "@/lib/learning/flashcard-round";
import { elapsedMinutes } from "@/lib/learning/activity-duration";
import type { NodeSource } from "@/components/parity/node-sources";
import { DEFAULT_PODCAST_LENGTH, type PodcastLength } from "@/lib/learning/podcast-formats";
import { LESSON_PODCAST_GATE, nodeGateForCode, type NodeGate } from "./gates";
import { isReviewWin, noteLearningWin } from "@/lib/platform/native-review";
import { markProgressStale } from "@/lib/learning/progress-freshness";
import type { PreviousSet } from "@/lib/learning/regenerate-copy";

/** Önceki set yoksa her çizimde aynı dizi (bağımlılık listeleri yeniden koşmasın). */
const EMPTY_PREVIOUS_SETS: PreviousSet[] = [];
import { announceInsufficientCredits, insufficientCreditsDetail, isInsufficientCreditsCode, stepCreditCost, stepEstimateLabel } from "@/lib/learning/path-step-access";
import { useRunningJobs } from "@/components/learning/use-running-jobs";
import { examPrepNodeHref, examPrepPreviousSetHref } from "@/lib/learning/exam-prep-hrefs";

/** Kalıcı arka plan işiyle açılan uzun adımlar (3 Aralık 2026); yazılı deneme ve video kendi işlerinde. */
const BACKGROUND_STEP_KINDS: ReadonlySet<string> = new Set(["podcast"]);
/** Kalıcı işin yoklama aralığı (ms). */
const BACKGROUND_POLL_MS = 3_000;

/** Öbür sekmenin üretimini bekleme: 3 sn'de bir, en çok ~3 dk (ders yazımı tavanı). */
const SHARED_WAIT_MS = 3_000;
const SHARED_WAIT_TRIES = 60;

/** Aktif süre hangi başlıkta sayılır: ders, test ya da sınav. */
export function learningSurface(kind: PlanNodeKind): LearningSurface {
  if (kind === "lesson" || kind === "podcast" || kind === "flashcards") return "lesson";
  if (kind === "written_exam" || kind === "oral" || kind === "readiness") return "exam";
  return "quiz";
}

export type Difficulty = "kolay" | "orta" | "ileri";

type PracticeView = import("@/lib/learning/local-practice/types").PracticeView;

export type Payload = {
  type?: string;
  title?: string;
  contentMd?: string;
  /** Yapısal ders; yoksa contentMd'ye düşülür (eski kayıtlar). */
  lesson?: unknown;
  // Podcast senaryosu satır bazlı; biçim lib/learning/podcast-script.ts
  // tarafından normalleştiriliyor, eski script biçimi de kabul ediliyor.
  chapters?: unknown[];
  length?: string;
  /** Podcast'in dinleme kontrolü (20 Ekim 2026); yoksa podcast kontrolsüz biter. */
  check?: PublicQuizQuestion[];
  questions?: {
    text?: string;
    prompt?: string;
    options?: string[];
    multi?: boolean;
    correct?: string[];
    explanation?: string;
    optionWhy?: string[];
    steps?: string[];
    misconceptionTag?: string;
    hint?: string;
    expectedPoints?: string[];
    probeKind?: OralProbeKind;
    /** Bildirilip hatalı bulunan soru (Paket J2 #10): tam puan; anahtar düzeltildiyse `keyFixed`. */
    voided?: boolean;
    keyFixed?: boolean;
  }[];
  /** Faz 2 (madde 7.3): items/questions anahtarsız geldi; "Kontrol et" sunucuda (`answer-check`). */
  answerCheck?: "server";
  items?: { text: string; correct?: boolean; explanation?: string; correctedStatement?: string }[];
  cards?: { front: string; back: string }[];
  practice?: string;
  mockReview?: import("../exam-review-practice").DeferredReview;
  reused?: boolean;
  /** Kilitli araç (Bilgi boşlukları, Tekrar): tamamla düğmesi yok. */
  locked?: boolean;
  /** Senaryo üretiminde düşen kredi. Önbellek 0, yeni senaryo fiyat tablosundaki değer. */
  scriptCredits?: number;
  uncoveredTopics?: string[];
  message?: string;
  screen?: ReadinessScreen;
  /** Parça parça açılan ders: sonraki kavramlar yazılıyor (18 Ekim 2026). */
  building?: boolean;
  /** Söz verilen soru sayısı. Kısa liste bitmiş test sayılmaz. */
  promised?: number;
  /** Yazım söz verilen sayıya varmadan kapandı. */
  generationFailed?: boolean;
  /** Henüz gelmemiş kavramların adları (giriş kartı planı). */
  upcoming?: string[];
  /** Yazarın ekran planı; yazım sürerken sayacın paydası. */
  plannedScreens?: number;
  /** Ana yazım bitti; kalan yalnız isteğe bağlı ekler. */
  writingDone?: boolean;
  /** Notta yanlış yazılmış evrensel formüller (Paket J3 #13); okuma `readNoteWarnings` ile. */
  noteWarnings?: unknown;
  /** Kaynak düzeltme uyarısı (Faz 1-A §2.1); okuma `readSourceCorrectionWarning` ile. */
  sourceCorrectionWarning?: unknown;
};

export { LESSON_PROGRESS_POLL_MS, LESSON_PROGRESS_FAST_POLL_MS, LESSON_PROGRESS_FAST_POLLS, lessonProgressDelay };
export const NODE_URL = "/api/learning/exam-prep/node";

/** Sözlü kalan sorular arkada yazılıyorsa hedef sayı (t260u); yoksa null. */
export function oralPendingTarget(payload: Record<string, unknown>): number | null {
  const pending = payload.oralPending as { target?: unknown } | undefined;
  return typeof pending?.target === "number" ? pending.target : null;
}
/** Seçimli cevap (şık, doğru/yanlış, kart): kısa bekleme, arada gelenler tek istekte. */
export const SAVE_DEBOUNCE_MS = 400;
/**
 * Yazılı cevap her tuşta kayıt açmasın: son tuştan bu kadar sonra tek istek. Yazarken yenilenen
 * sayfayı tarayıcı taslağı kurtarır; sunucu kaydı başka cihaz içindir. Rota kişi başına dakikada
 * 16 istekle sınırlı — sık kayıt hız sınırına takılıp asıl cevapları geciktiriyordu.
 */
export const SAVE_TYPING_DEBOUNCE_MS = 4_000;
/** Etkin kayıt bu kadar sürdüyse (askıda ya da yeniden denemede) yeni küme onu bekletmez, iptal eder. */
export const SAVE_SUPERSEDE_AFTER_MS = 3_000;
/** Hız sınırına takılan kayıt: en son küme bu kadar sonra kendiliğinden yeniden gönderilir. */
export const SAVE_RATE_LIMIT_RETRY_MS = 15_000;

/** Bitirme yanıtı gelmeyince (zaman aşımı, ağ, sunucuda sözlü notlandırma) kaydın durumu bu aralıkla sorulur. */
export const RESULT_POLL_MS = 3_000;
/**
 * Yoklama aralığı: ilk beş yoklama 3 sn (sözlü notu çoğunlukla bu sürede biter), sonra 6 sn, iki
 * dakikadan sonra 10 sn. Sabit 3 sn dakikada 20 istek eder; rota kişi başına 16'da keser ve kötüye
 * kullanım kaydı yazar.
 */
export function resultPollDelay(polls: number): number {
  if (polls < 5) return RESULT_POLL_MS;
  if (polls < 20) return 6_000;
  return 10_000;
}
/** Bu kadar süre sonuç gelmezse "uzun sürüyor" satırı ve "Yeniden dene" çıkar; yoklama sürer. */
export const RESULT_LATE_MS = 2 * 60_000;
/**
 * Yoklama "kayıt açık, notlanmıyor" derse bitirme sunucuya ulaşmamıştır (sunucu sahiplenmeyi
 * notlandırmadan önce yazar): son bitirme isteği bittikten bu kadar sonra aynı kimlikle yeniden gider.
 */
export const RECOMPLETE_MIN_GAP_MS = 15_000;

export function jsonPost(body: Record<string, unknown>): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

/** Tarayıcı deposu: gizli pencerede ya da engellenmiş site verisinde erişim fırlatabilir. */
export function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Sıradaki kayıt işi: en son cevap kümesi; arada gelenler buna katlanır (coalesce). */
export type SaveJob = {
  attempt: string;
  generation: string;
  answers: Record<string, unknown>;
  cursor: number;
  settlers: { resolve: () => void; reject: (error: unknown) => void }[];
};


/** `ExamNodeSession` özellikleri. */
export type ExamNodeSessionProps = {
  sampleOwner?: string;
  /** Yalnız kurulumda, ilk sorudan önce sunulan ücretsiz tekrar veya atlama. */
  reviewOffer?: React.ReactNode;
  /** Yalnız yerel E2E oynatıcısı. Kayıt ve bitiş gerçek uçlara gitmez. */
  preview?: { toolbar?: React.ReactNode; finish: () => void; close: () => void };
  /** Kavram birimli derste dersin kendi adı; kurulum ekranları bunu gösterir. */
  unitTitle?: string | null;
  /**
   * Adımın ayırt edici tür adı (1 Aralık 2026, `pathStepLabel`): aynı konudaki ikinci test "Pekiştirme testi",
   * bölünmüş ünitenin dersi "Ders 2/3". Yalnız türün sabit adından farklıysa verilir; kurulum başlığı onu yazar.
   */
  stepLabel?: string | null;
  /** Aynı hazırlıkta sıradaki etkin adımın açık bir ders olduğu doğrulandıysa kimliği. */
  readyLessonId?: string | null;
  /** Düğüm daha önce bitirildiyse hazırlık ekranı kendiliğinden yeniden kaydedilmez. */
  nodeDone?: boolean;
  /** Faz 4: bitmiş adımda açık yeni üretim (`?yeni=1`, "Yeni 8 Kart Üret (8 Kredi)"). */
  regenerate?: boolean;
  /** Bitmiş adımın yeni set adresi (`?yeni=1`): "Yeni Sorularla Üret · 4 Kredi" (`regenerate-copy.ts`). */
  regenerateHref?: string | null;
  /** "Önceki setler" (3 Aralık 2026, kural D): bu adımın eski setleri, her biri 0 Kredi ile açılır. */
  previousSets?: PreviousSet[];
  /** "Önceki setler"den açılan set (`?incele=1&set=`): kayıttan, 0 Kredi. */
  reviewAttemptId?: string | null;
  /** Faz 4 "Yolu Yeniden Çalış (Ücretsiz)": sıradaki bitmiş adımın kayıtlı açılışı; yol bittiyse karne. */
  restudyNextHref?: string | null;
  /** Yol kartındaki süre. Kapı ve ders çubuğu aynı sayıyı gösterir. */
  activityMinutes?: number | null;
  prepId: string;
  nodeId: string;
  kind: PlanNodeKind;
  prepTitle: string;
  topicLabel: string | null;
  /** Ders oluşturma merkezinden gelen konu. Üretim bu etiketi kullanır. */
  requestedTopic?: string | null;
  /** Sesli tekrar bu konunun dersinden türetiliyor. */
  topicId?: string | null;
  /** Konuya daha önce girildiyse beyan edilen aşinalık — varsayılan olarak gelir. */
  initialFamiliarity?: Familiarity | null;
  /** Bugün (Türkiye günü) verilmiş ruh hali; varsa kart sorulmaz (19 Ekim 2026). */
  todayMood?: Mood | null;
  /** Sonuç sayfasından "Dersi tekrarla" (?tekrar=1): aynı ders yeniden açılır. */
  replayLesson?: boolean;
  /** Yoldan "Tekrar incele" (?incele=1) ya da bitmiş dersin düz adresi: kayıtlı gövde, kredi yok. */
  reviewSaved?: boolean;
  /** "Farklı anlat" (ders): yeni anlatım açık seçimle bu adreste yazılır (30 Ekim 2026). */
  rewriteHref?: string | null;
  /** "Farklı anlat" adresiyle açıldı (?farkli=1): başlatma isteği yeni anlatım ister. */
  rewriteLesson?: boolean;
  /** Kurulum kartı olmadan doğrudan açılış (havuz dersi ya da "Farklı anlat"); bkz. shouldAutoOpenLesson. */
  autoOpenLesson?: boolean;
  /**
   * Yoldan `Aç ({X} Kredi)` ile gelindi (`?ac=1`, 3 Aralık 2026): öğrenci açmayı zaten seçti; kurulum kartı beklemeden
   * üretim başlar ve ortak bekleme kartı görünür. Sözlü (konu seçimi), yazılı deneme ve "Hazırsın" bunu yok sayar.
   */
  autoStart?: boolean;
  /** Doğrudan açılan havuz dersinin sunucuda okunan ilk ekranı (loading önizlemesiyle aynı metin). */
  initialLessonPreview?: LessonPreview | null;
  /** Stage 8 — pdf_learning_v2: restore attempt + debounce + save answers. */
  resumeEnabled?: boolean;
  /**
   * Sunucu bu düğümde açık oturum (ya da yazılı denemede inceleme) olabileceğini söylüyor. Değilse
   * "kaldığın yer" sorgusu ve ekranı atlanır: 20 Ekim 2026'da hiç açılmamış derste her açılışta
   * ~5 sn "Kaldığın yer açılıyor… Kaydedilmiş cevapların yükleniyor" yazıyordu.
   */
  openAttempt?: boolean;
  /**
   * Sunucu çiziminde okunmuş "resume" yanıtı (3 Kasım 2026, havuz dersi/testi anında açılış): varsa istemci ayrı
   * resume POST'u atmaz, kayıtlı oturum ilk çizimle açılır. Yoksa (okuma düştü) eski yol: istemci sorar.
   */
  initialResume?: Record<string, unknown> | null;
  /** Sunucu çiziminin süresi (ms) — yalnız açılış telemetrisi için. */
  serverRenderMs?: number | null;
  /** Hazırlık bir belgeye bağlıysa dosya adı — üretim ekranında gösterilir. */
  sourceName?: string | null;
  /**
   * Hakkın ne zaman yenileneceği — "12 Eylül 2026 03:00".
   *
   * Hakkı biten öğrenciye yalnızca "yükselt" demek eksik cevap: beklemek de
   * çözüyor ve bunu saklamak doğru olmaz.
   */
  resetsAtLabel?: string | null;
  /** Sözlü deneme konu listesi. Boşsa düğümün kendi konusu tek satır olur. */
  oralTopics?: OralTopicRow[];
  /** Hazırlık dili — ders sonu tekrarı bu dilde kurulur. */
  language?: "tr" | "en";
  listenFirst?: boolean;
  /** Hazırlığın dersi ("Matematik"); Aktivitelerim'deki en sevilen dersler. */
  subject?: string | null;
  /** Hazırlığın materyalleri — çalışma ekranında "N kaynak". */
  sources?: NodeSource[];
};

export function useNodeLifecycle(props: ExamNodeSessionProps) {
  const { dropRunningJob, settleRunningJob, trackRunningJob } = useRunningJobs();
  const {
    prepId,
    nodeId,
    kind,
    prepTitle,
    topicLabel: initialTopicLabel,
    requestedTopic = null,
    topicId = null,
    initialFamiliarity,
    todayMood = null,
    replayLesson = false,
    reviewSaved = false,
    rewriteHref = null,
    rewriteLesson = false,
    autoOpenLesson: autoOpenLessonProp = false,
    autoStart = false,
    initialLessonPreview = null,
    resumeEnabled = false,
    openAttempt = true,
    initialResume = null,
    serverRenderMs = null,
    sourceName = null,
    resetsAtLabel = null,
    oralTopics = [],
    language = "tr",
    subject = null,
    sources = [],
    unitTitle = null,
    nodeDone = false,
    activityMinutes = null,
    regenerate = false,
    regenerateHref = null,
    previousSets = EMPTY_PREVIOUS_SETS,
    reviewAttemptId = null,
    restudyNextHref = null,
    stepLabel = null,
  } = props;
  const router = useRouter();
  const preview = process.env.NODE_ENV === "development" ? props.preview : undefined;
  const endpoint = preview ? "/api/e2e/fotosentez" : NODE_URL;
  const isAdmin = useIsFounder();
  // `Aç ({X} Kredi)` (3 Aralık 2026): yoldan açılan adım doğrudan üretilir; kayıtlı içerik ve tekrar kendi yolundan.
  const autoStartNow = autoStart && !reviewSaved && !replayLesson && !rewriteLesson && !nodeDone && kind !== "oral" && kind !== "readiness" && kind !== "written_exam";
  const autoOpenLesson = autoOpenLessonProp || autoStartNow;
  /**
   * Ekrandaki konu (30 Ekim 2026, Paket I #8): zayıf konuya yönelen hazırlık geneli adımda (zayıf nokta, odaklı
   * pratik, son kartlar) sunucu konuyu açılışta seçer; oturum ve sonuç başlığı onu yazar. Önceden sayfanın
   * okuduğu devralınmış 1. konu kalıyordu: etiket bir konu, sorular başka konu.
   */
  const [topicLabel, setTopicLabel] = useState<string | null>(initialTopicLabel);
  // Kredi kapısının cümlesi: ücretsiz hakkı aşan işte (podcast, sözlü) "doldu" denmez (free-reach.ts).
  const shellAccount = useStudentShellAccount();
  const gateCopy = creditGateCopy(kind, shellAccount?.isPremium ?? false);
  // Ayırt edici adım adı (1 Aralık 2026): yol ve "Sıradaki" kartı "Pekiştirme testi" derken kurulum "Testler" demesin.
  const meta = useMemo(
    () => (stepLabel?.trim() ? { ...PLAN_NODE_META[kind], setupLabel: stepLabel.trim() } : PLAN_NODE_META[kind]),
    [kind, stepLabel],
  );
  // Referans üründeki sıra: aşinalık → ruh hali → kurulum. İkisi de zorunlu değil;
  // "setup"tan geri dönülebilsin diye aynı stage makinesinde tutuluyorlar.
  const isOral = kind === "oral";
  const opensReadiness = kind === "readiness";
  // Aşinalık kurulumda bir kez sorulur (18 Ekim 2026); konunun düzeyi biliniyorsa açılış
  // doğrudan ruh haline geçer. Önceden yazılan içerik bu düzeyle yazıldı.
  // Ruh hali günde bir kez (19 Ekim 2026): bugün verildiyse kart atlanır.
  const signalStage = openingStage(kind, { familiarityKnown: Boolean(initialFamiliarity), moodToday: Boolean(todayMood) });
  const [stage, setStage] = useState<
    | "familiarity"
    | "mood"
    | "recommend"
    | "setup"
    | "play"
    | "result"
    | "restoring"
    /** Bitirme gönderildi, sonuç bekleniyor: sunucu notluyor ya da yanıt ulaşmadı (30 Ekim 2026). */
    | "grading"
    | "oral-topics"
    | "oral-customize"
    | "oral-review-time"
    | "oral-review"
  >(resumeEnabled && openAttempt ? "restoring" : reviewSaved || opensReadiness || autoOpenLesson ? "setup" : isOral ? "oral-topics" : signalStage);
  // Doğrudan açılış sürerken kurulum kartı çizilmez (önizleme/ilerleme görünür); başlatma düşerse kart geri gelir.
  const [autoOpening, setAutoOpening] = useState(Boolean(autoOpenLesson && !(resumeEnabled && openAttempt)));
  /**
   * Bu etkinlik daha önce başlanmış mı (28 Kasım 2026, dersin önsözü): kaldığı yerden açılış, "Tekrar incele" ve
   * "Dersi tekrarla". Önsöz ("Bu Derste Ne Öğreneceğiz?") yalnız ilk açılışta kendiliğinden gelir.
   */
  const [startedBefore, setStartedBefore] = useState(Boolean(reviewSaved || (kind === "lesson" && replayLesson)));
  // Doğrudan açılışın ilk ekranı: sunucunun önizlemesi, yoksa yol sayfasının belleğe yazdığı ilk ekran.
  const [instantLesson, setInstantLesson] = useState<LessonPreview | null>(initialLessonPreview);
  useEffect(() => {
    if (!instantLesson && autoOpening) setInstantLesson(peekInstantLesson(prepId, nodeId));
    // yalnız açılışta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // "Farklı anlat" yerinde başlar (3 Kasım 2026, canlı: ilk tık yalnız URL'yi ?farkli=1 yapıyordu). Aynı rotada
  // router.push ekranı yeniden kurmaz: useState ilk değerleri (sonuç ekranı) kalır, akış hiç başlamazdı. Kip
  // durumda tutulur; adres History API ile güncellenir (yenilemede aynı akış), sunucu çizimi beklenmez.
  const [rewriteMode, setRewriteMode] = useState(rewriteLesson);
  // "Yeni Sorularla Üret" (3 Aralık 2026, kural D): sonuç ekranından yerinde yeni set; adres `?yeni=1` olur.
  const [regenerateMode, setRegenerateMode] = useState(regenerate);
  const [regeneratePending, setRegeneratePending] = useState(false);
  // "Farklı anlat" tıkı hemen görünür; gezinme olmazsa 4 sn sonra düğme yeniden açılır.
  const [rewritePending, setRewritePending] = useState(false);
  useEffect(() => {
    if (!rewritePending) return;
    const timer = window.setTimeout(() => setRewritePending(false), 4_000);
    return () => window.clearTimeout(timer);
  }, [rewritePending]);
  // "Kaldığın yer açılıyor" yalnız açılış 300 ms'yi geçerse (3 Kasım 2026): kayıt sunucu çiziminden geldiğinde
  // ekran hiç görünmez, istemci sormak zorunda kalırsa kısa bekleyişte de yanıltıcı kart çıkmaz.
  const [restoringVisible, setRestoringVisible] = useState(false);
  useEffect(() => {
    if (stage !== "restoring") {
      setRestoringVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setRestoringVisible(true), RESTORING_SCREEN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [stage]);
  const [familiarity, setFamiliarity] = useState<Familiarity>(
    initialFamiliarity ?? DEFAULT_FAMILIARITY,
  );
  const [mood, setMood] = useState<Mood>(todayMood ?? DEFAULT_MOOD);
  // Yalnızca çalışırken sayılır; kurulum ve sonuç ekranı değil.
  useLearningTimer(
    learningSurface(kind),
    subject,
    !preview && (stage === "play" || stage === "oral-review"),
  );
  // Aşinalık kurulumdan geldiyse zorluk da ondan başlar; önceden yazılan test bu zorlukla yazıldı.
  const [difficulty, setDifficulty] = useState<Difficulty>(
    initialFamiliarity ? difficultyFromFamiliarity(initialFamiliarity) : "orta",
  );
  const [podcastLength, setPodcastLength] = useState<PodcastLength>(DEFAULT_PODCAST_LENGTH);
  // Merkezi Kredi (3 Aralık 2026): sesli modun paket kilidi yok; her sesli tur kredi ister (VOICE_TURN), kredi
  // yetmezse sunucu 402 döner ve ortak "Yetersiz Kredi" penceresi açılır.
  const voiceLocked = false;
  const [voiceMode, setVoiceMode] = useState(kind === "oral" && meta.voice && !voiceLocked);
  // Seçicide başta düğümün kendi konusu seçili (kimlikle, 30 Ekim 2026); `?konu=` geldiyse o konu.
  const [oralSelected, setOralSelected] = useState<string[]>(() => {
    const hit = requestedTopic
      ? oralTopics.find((topic) => topicLabelsMatch(requestedTopic, topic.label))
      : oralTopics.find((topic) => Boolean(topicId) && topic.id === topicId);
    return hit ? [hit.id] : [];
  });
  const [oralMoodId, setOralMoodId] = useState<OralTeacherMoodId>(DEFAULT_ORAL_TEACHER_MOOD);
  const [oralLength, setOralLength] = useState<OralLength>(3);
  const [oralReport, setOralReport] = useState<OralExamReport | null>(null);
  const [oralPreflight, setOralPreflight] = useState(false);
  const [oralTranscript, setOralTranscript] = useState<OralMessage[]>([]);
  const [oralReviewIndex, setOralReviewIndex] = useState(0);
  const [oralReviewTab, setOralReviewTab] = useState<"ai" | "you">("ai");
  const [loading, setLoading] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  /** Üretim yuvaları dolu: hazırlanıyor ekranında "sıradasın" notu (19 Ekim 2026, Faz 3.2). */
  const [queueNote, setQueueNote] = useState(false);
  /**
   * Hatanın kendisi, yalnızca metni değil.
   *
   * `canRetryNow` hesaplanıyordu ama arayüz onu hiç okumuyordu: hakkı biten
   * öğrenciye de, üretimi süren öğrenciye de çalışmayan bir "Ders oluştur"
   * düğmesi gösteriliyordu.
   */
  const [generationFailure, setGenerationFailure] = useState<GenerationFailure | null>(null);
  const [paywall, setPaywall] = useState(false);
  /** 402'nin kodundan gelen kapı; yoksa etkinliğin varsayılanı (`gateCopy`). */
  const [paywallGate, setPaywallGate] = useState<NodeGate | null>(null);
  /** Uzun adımın kalıcı işi sürüyor (podcast): kayıt kimliği ve başlangıç. */
  const [backgroundWait, setBackgroundWait] = useState<{ attemptId: string; startedAt: number } | null>(null);
  /** Kalıcı iş düştü: motor krediyi iade etti ("Kredin iade edildi"). */
  const [backgroundFailed, setBackgroundFailed] = useState(false);
  const isPremiumAccount = shellAccount?.isPremium ?? false;
  const [practice, setPractice] = useState<PracticeView | null>(null);
  const [payload, setPayload] = useState<Payload>({});
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [generationId, setGenerationId] = useState<string | null>(null);
  const [contentVersion, setContentVersion] = useState(1);
  const [clientRequestId, setClientRequestId] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [tutorMessages, setTutorMessages] = useState<CoachMessage[]>([]);
  // "Eğitmene Sor" çekmecesi (29 Kasım 2026): açık/kapalı burada; sohbet kapatılıp açılınca da soruya bağlı kalır.
  const [coachOpen, setCoachOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [flipped, setFlipped] = useState(false);
  /** Cevabı en az bir kez görülen kartın sırası — değerlendirme ancak ondan sonra açılır. */
  const [revealedCard, setRevealedCard] = useState(-1);
  /** İlk turun sonunda "Hayır" denen kartlar: tekrar turu teklifi. */
  const [cardOffer, setCardOffer] = useState<number[] | null>(null);
  /** Tekrar turu: sıradaki kartlar, konum ve bu turda bilinenler. */
  const [cardRepeat, setCardRepeat] = useState<{ list: number[]; pos: number; known: number[]; resumeAt?: number } | null>(null);
  /** Kart sonucu "Bildiğin kartlar N/M" — kayıttaki puan katılım puanı. */
  const [cardSummary, setCardSummary] = useState<{ known: number; partial: number; total: number; repeated: number } | null>(null);
  const [lessonRevisitItems, setLessonRevisitItems] = useState<RevisitItem[]>([]);
  const [readyLessonId, setReadyLessonId] = useState<string | null>(null);
  const [score, setScore] = useState({ score: 0, total: 1, retried: 0 });
  /** Bu etkinlikle kazanılan yıldız (kıyas ürünü: sonuç ekranında "+17 yıldız"). */
  const [starsEarned, setStarsEarned] = useState(0);
  const [playStartedAt, setPlayStartedAt] = useState<number | null>(null);
  // Harcanan zaman oturumun başından (P1-7): oynatma başlangıcı yazılmayan yolda (hazır ders, devralınan
  // yazım) fark 0 çıkıp her etkinlik "1 dk" görünüyordu; sayfanın açılışı yedek başlangıçtır.
  const openedAtRef = useRef(Date.now());
  const spentMinutes = () => elapsedMinutes(playStartedAt ?? openedAtRef.current);
  const [oralGrade, setOralGrade] = useState<{
    items: { index: number; correct: boolean; gap: string | null }[];
    scoreRationale?: string;
  } | null>(null);
  const [writtenReview, setWrittenReview] = useState<WrittenExamReview | null>(null);
  const [nextHref, setNextHref] = useState(`/deneme-sinavlari/${prepId}`);
  /** kıyas ürününün sonuç sonrası düzey önerisi; bitirişte sunucu söyler. */
  const [levelHint, setLevelHint] = useState<LevelHint | null>(null);
  /** Sonuçtan sonra "+%X kazandın" (19 Ekim 2026); yalnız konu hâkimiyeti arttıysa. */
  const [topicGain, setTopicGain] = useState<TopicGain | null>(null);
  /** Sonuca göre yol (20 Ekim 2026): araya giren odaklı pratik ya da kalkan ek testler. */
  const [pathChange, setPathChange] = useState<PathChange | null>(null);
  /** Günü gelen tekrar (20 Ekim 2026): bu etkinlikten yarına yazılan yanlış sayısı. */
  const [reviewScheduled, setReviewScheduled] = useState(0);
  const [gainOpen, setGainOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    headline: string;
    note: string;
    gaps: string[];
    nextFocus: string[];
  } | null>(null);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [tfRevealed, setTfRevealed] = useState(false);
  const [podcastLoading, setPodcastLoading] = useState(false);
  /** Podcast bitti, dinleme kontrolü açık (aşama yine "play": süre sayılmaya devam eder). */
  const [podcastCheckOpen, setPodcastCheckOpen] = useState(false);
  const [lessonPodcast, setLessonPodcast] = useState<{
    title: string;
    chapters: unknown[];
  } | null>(null);
  /**
   * Ders sonu "Şimdi dinle" durum adımları (19 Kasım 2026, Faz 1-A §4.2): istek kimliği sunucudaki adımı okur
   * (sıraya alındı → senaryo → ses); ilk bölümün sesi hazır olunca "Dinlemeye hazır".
   */
  const [lessonPodcastStatusId, setLessonPodcastStatusId] = useState<string | null>(null);
  const [lessonPodcastAudioReady, setLessonPodcastAudioReady] = useState(false);
  /**
   * Stage 6: cevaplanmadan önce eğitmenden yardım alınan sorular. 20 Ekim 2026'ya kadar her
   * çizimde boş bir nesneydi ve hiç doldurulmuyordu: eğitmenle çözülen soru bağımsız doğru
   * sayılıyordu. Yalnız bellekte; sayfa yenilenirse kaybolur (eski davranış).
   */
  const hintsUsedRef = useRef<Record<string, boolean>>({});
  /** Testte "Kontrol et" ile kilitlenen sorular: sonrasındaki eğitmen açıklaması ipucu değil. */
  const revealedRef = useRef<Set<string>>(new Set());
  /** Açılışta (kayıttan) zaten kilitli gelen sorular: bu oturumda değil, daha önce cevaplanmış. */
  const restoredLocksRef = useRef<Set<string>>(new Set());
  /** Kilit listelerinin ait olduğu deneme: deneme değişti etkisi aynı denemenin kayıttan gelen kilitlerini silmesin. */
  const locksForRef = useRef<string | null>(null);
  const startInFlight = useRef(false);
  const completeInFlight = useRef(false);
  const completeRequestIdRef = useRef<string | null>(null);
  /**
   * Kayıt kuyruğu (30 Ekim 2026): tek etkin istek, en çok bir bekleyen iş. Yeni cevap gelince
   * bekleyen işin cevap kümesi yenisiyle değişir (arada gelenler katlanır); etkin istek askıdaysa
   * iptal edilip en son küme gönderilir. Eski sıralı kuyruk askıdaki isteğin arkasında birikiyordu.
   */
  const saveRef = useRef<{ queued: SaveJob | null; active: AbortController | null; running: boolean; startedAt: number }>({
    queued: null,
    active: null,
    running: false,
    startedAt: 0,
  });
  const saveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save429TimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Kayıtta gönderilen en ileri soru sırası. */
  const saveCursorRef = useRef(0);
  /** Son onaydan beri yanıtı belirsiz kalan (zaman aşımı, iptal) bir kayıt isteği oldu mu. */
  const saveUncertainRef = useRef(false);
  /** Kayıt kimlikleri senkron okunur: açılışta taslak birleştirmesi state güncellenmeden kaydeder. */
  const attemptIdRef = useRef<string | null>(null);
  const generationIdRef = useRef<string | null>(null);
  /** Sunucunun onayladığı son cevap kümesi; çıkış özeti ve beforeunload bundan sayar. */
  const savedAnswersRef = useRef<Record<string, unknown>>({});
  const [pendingSaves, setPendingSaves] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveConflict, setSaveConflict] = useState(false);
  /** Sunucuda olmayan cevap sayısı; yalnız bu varken sayfadan çıkış uyarılır. */
  const [unsavedCount, setUnsavedCount] = useState(0);
  /** Açılışta taslaktan geri yüklenen cevap sayısı (bilgi satırı). */
  const [draftRestored, setDraftRestored] = useState(0);
  /** × basıldı ama kaydedilmemiş cevap var: özet ve seçenekler. */
  const [exitPrompt, setExitPrompt] = useState(false);
  /** Sonuç bekleme: ne zamandan beri; geç kaldıysa "Yeniden dene" çıkar. */
  const [gradingSince, setGradingSince] = useState<number | null>(null);
  const [gradingLate, setGradingLate] = useState(false);
  /** Arka plan yoklaması (sonucu anında gösterilen test/doğru-yanlışta ekran değişmez). */
  const [resultPolling, setResultPolling] = useState<{ moveStage: boolean } | null>(null);
  const lastCompleteSettledRef = useRef(0);
  const contentVersionRef = useRef(1);
  const answersRef = useRef<Record<string, unknown>>({});

  const isTimedExam = kind === "written_exam";
  const [timeLeft, setTimeLeft] = useState(15 * 60);

  // Sayfadan çıkış uyarısı yalnız gerçekten kaydedilmemiş cevap varken (30 Ekim 2026): kayıt süren
  // ya da düşen cevaplar. Sonuç beklenirken cevaplar sunucuda, uyarı yok.
  // Test sürerken de (31 Ekim 2026, ürün sahibinin kararı): konu testi ve yazılı denemede en az bir
  // cevap verilip bitirilmemişse geri tuşu / yenileme sorulur. Cevaplar kayıtlı olsa da yarım test
  // yanlışlıkla bırakılmasın; bitirince (sonuç, bekleme) uyarı kalkar.
  const testInProgress = stage === "play" && payload.type === "quiz" && countAnswerKeys(answers) > 0;
  useEffect(() => {
    if (!(pendingSaves > 0 || unsavedCount > 0 || testInProgress) || stage === "grading" || stage === "result") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pendingSaves, unsavedCount, stage, testInProgress]);

  useEffect(() => {
    contentVersionRef.current = contentVersion;
  }, [contentVersion]);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  // Yeni deneme, yeni ipucu kaydı.
  useEffect(() => {
    hintsUsedRef.current = {};
    /*
      Kayıttan gelen kilitler bu denemenindir (28 Kasım 2026, P0'ın canlıda bulunan kök nedeni): kaldığı yerden açılışta
      `applyStartPayload` kilitli soruları yazıp deneme kimliğini (null → kimlik) değiştiriyordu; bu etki hemen ardından
      listeyi boşaltıyordu. İstemci kilitleri unutuyor, kilitli soru eski şıkkı seçili ama AÇIK görünüyordu; öğrenci B'ye
      dokunup "Kontrol et" deyince sunucu kayıttaki kilidi (A) döndürüyor, ekran "A kırmızı, B yeşil, Yanlış" gösteriyordu.
      Liste yalnız gerçekten başka bir denemeye geçilince boşalır.
    */
    if (attemptId && locksForRef.current === attemptId) return;
    revealedRef.current = new Set();
    restoredLocksRef.current = new Set();
  }, [attemptId]);

  // Açılış düğüm başına BİR KEZ (30 Ekim 2026, canlı tur): ders bitince ya da kredi düşünce `router.refresh()` sunucu
  // özelliklerini yeniler; `openAttempt` (açık oturum var mı) ve bitmiş dersin düz adresinde `reviewSaved` değişince
  // bu etki yeniden koşuyor, "Tekrar incele" sonunda ders sonuç ekranı yerine 1. adımdan yeniden açılıyordu. Yarıda
  // kesilen açılış (bağımlılık açılış sürerken değişti) yeniden koşabilir; tamamlanan açılış bir daha koşmaz.
  // Next geri/ileri önbelleği ilk açılışın eski sunucu yanıtını geri verebilir.
  const visitKey = "cp:visit:" + prepId + ":" + nodeId;
  const [resumeFailed, setResumeFailed] = useState(false);
  const [resumeRetry, setResumeRetry] = useState(0);
  const openedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!resumeEnabled) return;
    const openKey = `${prepId}:${nodeId}`;
    if (openedForRef.current === openKey) return;
    openedForRef.current = openKey;
    let cancelled = false;
    let settled = false;
    void (async () => {
      let revisit = false;
      try { revisit = !!sessionStorage.getItem(visitKey); } catch { /* Depolama kapalı. */ }
      if (!openAttempt && !revisit) {
        // Açık oturum yok: doğrudan açılış (tekrar isteği de burada başlar).
        if (reviewSaved || (kind === "lesson" && replayLesson)) {
          setStage("setup");
          void start(reviewSaved ? { review: true } : { replay: true });
        } else if (autoOpenLesson) {
          setStage("setup");
          void start();
        }
        return;
      }
      try {
        // Sunucu çizimi kaydı zaten okuduysa ikinci istek yok (3 Kasım 2026: ayrı resume POST'u ~1-2 sn ekliyordu).
        const res = initialResume && ((!revisit && !resumeRetry) || (preview && kind === "lesson"))
          ? { ok: true, json: async () => initialResume }
          : await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ prepId, nodeId, action: "resume", lessonFormat: 3 }),
            });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data: any = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) throw new Error("resume_failed");
        if (data.resumed && data.attemptId && data.payload) {
          applyStartPayload(data);
          setStartedBefore(true);
          setPlayStartedAt(Date.now());
          setStage("play");
          reportNodeOpen(kind, serverRenderMs, Boolean(initialResume));
          return;
        }
        // Bitirme gönderilmiş, sunucu hâlâ notluyor (sözlü): sorulara dönülmez, sonuç beklenir.
        // Eskiden açık kayıt "kaldığı yer" diye son sorudan açılıyor, ikinci bir bitirme gidiyordu.
        if (res.ok && data.grading === true && typeof data.attemptId === "string") {
          attemptIdRef.current = data.attemptId;
          setAttemptId(data.attemptId);
          enterGradingWait(true);
          return;
        }
        if (kind === "written_exam") {
          const reviewRes = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prepId, nodeId, action: "review", lessonFormat: 3 }),
          });
          const reviewData = await reviewRes.json().catch(() => ({}));
          if (!cancelled && reviewRes.ok && reviewData.review) {
            setWrittenReview(reviewData.review);
            setScore({
              score: reviewData.score ?? reviewData.review.score ?? 0,
              total: reviewData.total ?? reviewData.review.total ?? 1,
              retried: reviewData.retried ?? 0,
            });
            setStage("result");
            return;
          }
        }
      } catch {
        if (!cancelled) setResumeFailed(true);
        return;
      }
      if (!cancelled) {
        if (reviewSaved) {
          setStage("setup");
          void start({ review: true });
        } else if (kind === "lesson" && replayLesson) {
          // Sonuç sayfasından "Dersi tekrarla": soru kartları olmadan aynı ders.
          setStage("setup");
          void start({ replay: true });
        } else if (autoOpenLesson) {
          setStage("setup");
          void start();
        } else {
          setStage(kind === "oral" ? "oral-topics" : kind === "readiness" ? "setup" : signalStage);
        }
      }
    })().finally(() => {
      settled = true;
    });
    return () => {
      cancelled = true;
      if (!settled) openedForRef.current = null;
    };
    // start her render'da yeni; yalnız açılışta, kayıtlı oturum yoksa bir kez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeEnabled, openAttempt, prepId, nodeId, kind, signalStage, replayLesson, reviewSaved, resumeRetry]);

  // Özellik kapalıyken de kayıtlı içerik açılsın; kurulum kartı üretim başlatmasın. Yine düğüm başına bir kez: ders
  // bitince bitmiş dersin düz adresi `reviewSaved` olur, sonuç ekranı kayıtlı derse dönmesin.
  useEffect(() => {
    if (resumeEnabled) return;
    const openKey = `${prepId}:${nodeId}`;
    if (openedForRef.current === openKey) return;
    openedForRef.current = openKey;
    if (reviewSaved) {
      setStage("setup");
      void start({ review: true });
    } else if (autoOpenLesson) {
      setStage("setup");
      void start();
    }
    // start her render'da yeni; yalnız açılışta bir kez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewSaved, resumeEnabled]);

  // Kalıcı işin yoklaması (3 Aralık 2026): kayıt açık (hazır) olunca aynı istek kimliğiyle açılır (0 Kredi, kayıt
  // sunucuda), düşerse hata ve "Kredin iade edildi". Sayfa açık kaldıkça birkaç saniyede bir sorulur.
  useEffect(() => {
    if (!backgroundWait) return;
    let alive = true;
    const jobId = `node:${nodeId}`;
    const tick = async () => {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prepId, nodeId, action: "resume", attemptId: backgroundWait.attemptId, lessonFormat: 3 }),
        });
        const data = (await res.json().catch(() => ({}))) as { active?: unknown; completed?: unknown; generation?: unknown; found?: unknown };
        if (!alive || !res.ok) return;
        if (data.active === true || data.completed === true) {
          setBackgroundWait(null);
          dropRunningJob(jobId);
          startInFlight.current = false;
          void start();
          return;
        }
        if (data.generation === "failed" || data.found === false) {
          setBackgroundWait(null);
          setBackgroundFailed(true);
          settleRunningJob(jobId, "failed");
          clearClientRequestId();
        }
      } catch {
        // ağ koptu: bir sonraki turda yeniden sorulur
      }
    };
    const timer = window.setInterval(() => void tick(), BACKGROUND_POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
    // start her render'da yeni; yalnız iş değişince.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backgroundWait?.attemptId, prepId, nodeId]);

  // Bugün bu hazırlıkta seçim yapıldıysa (Paket 1b) kart yeniden çıkmaz: seçim uygulanır, kurulum kartı özetini gösterir.
  // Ruh hali bugün verildiyse kart sorulmaz (3 Kasım 2026). localStorage sunucuda yok: ilk çizimden sonra.
  useEffect(() => {
    if (stage !== "mood" && stage !== "familiarity") return;
    const saved = readSavedSignals(window.localStorage, prepId);
    if (saved?.familiarity && stage === "familiarity") {
      setFamiliarity(saved.familiarity);
      setDifficulty(difficultyFromFamiliarity(saved.familiarity));
    }
    if (saved?.mood) setMood(parseMood(saved.mood));
    // Ruh hali derste sorulmaz (30 Kasım 2026): aşinalık bilindiyse doğrudan kurulum.
    const familiarityDone = stage === "mood" || Boolean(saved?.familiarity);
    if (signalsSkippedToday(window.localStorage) || familiarityDone) setStage(stepAfterMood(kind));
    // yalnız açılışta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Doğrudan açılış düştüyse (hak, ağ, kuyruk) kurulum kartı hatayla görünür; ilk ekran gelince bayrak iner.
  useEffect(() => {
    if (!autoOpening) return;
    if (stage !== "setup" || (!loading && (generationError || generationFailure))) setAutoOpening(false);
  }, [autoOpening, stage, loading, generationError, generationFailure]);

  // `?ac=1` tek kullanımlık: yenilemede ikinci üretim başlamasın (kayıt varsa sunucu onu açar).
  useEffect(() => {
    if (!autoStart || typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has("ac")) return;
      url.searchParams.delete("ac");
      window.history.replaceState(window.history.state, "", url.toString());
    } catch {
      // adres güncellenemese de akış sürer
    }
    // yalnız açılışta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (kind !== "readiness" || stage !== "setup" || startInFlight.current) return;
    void start();
    // start her render'da yeni; yalnız hazırlık ekranı kuruluma düşünce bir kez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, stage]);

  // Hazırlık ekranı görüntülenince adım tamamlanır: yol %100'e ulaşabilsin (düğme beklenmez).
  const readinessAutoDone = useRef(false);
  useEffect(() => {
    if (kind !== "readiness" || nodeDone || readinessAutoDone.current) return;
    if (stage !== "play" || payload.type !== "readiness" || !payload.screen || loading) return;
    readinessAutoDone.current = true;
    void finish();
    // finish her render'da yeni; ekran ilk kez göründüğünde bir kez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, nodeDone, stage, payload, loading]);

  // Sonuç yoklaması (30 Ekim 2026, Paket I): bitirmenin yanıtı gelmediyse ya da sunucu sözlüyü arka
  // planda notluyorsa kayıt 3 sn'de bir sorulur (sonra seyrelir, `resultPollDelay`). Açık kalmış ve
  // notlanmayan kayıt, bitirmenin sunucuya hiç ulaşmadığını söyler: bitirme aynı kimlikle yeniden
  // gönderilir (sunucu çift notlamaz).
  const pollMode = stage === "grading" ? "screen" : resultPolling ? "background" : null;
  useEffect(() => {
    if (!pollMode || !attemptId) return;
    const moveStage = pollMode === "screen";
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let polls = 0;
    const poll = async () => {
      polls += 1;
      try {
        const res = await fetchWithRetry(
          endpoint,
          jsonPost({ prepId, nodeId, action: "resume", attemptId, lessonFormat: 3 }),
          { timeoutMs: SAVE_TIMEOUT_MS, retryDelaysMs: [] },
        );
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (stopped) return;
        if (res.ok && data.completed === true) {
          applyComplete(data, moveStage);
          router.refresh();
          return;
        }
        if (res.ok && data.found === false) {
          // Kayıt yok (başka sekmede silinmiş ya da yenilenmiş): beklemek bir şey değiştirmez.
          if (moveStage) setGradingLate(true);
          else setResultPolling(null);
          return;
        }
        const resend =
          res.ok &&
          data.active === true &&
          data.grading !== true &&
          !completeInFlight.current &&
          Date.now() - lastCompleteSettledRef.current >= RECOMPLETE_MIN_GAP_MS;
        if (resend) {
          completeInFlight.current = true;
          let posted: Awaited<ReturnType<typeof postCompleteOutcome>>;
          try {
            posted = await postCompleteOutcome(answersRef.current);
          } finally {
            completeInFlight.current = false;
          }
          if (stopped) return;
          if (posted.kind === "done") {
            applyComplete(posted.data, moveStage);
            router.refresh();
            return;
          }
          if (posted.kind === "error") {
            if (moveStage) {
              toast.error(typeof posted.data.error === "string" ? posted.data.error : "Kaydedilemedi.");
              setGradingLate(true);
            } else {
              setResultPolling(null);
            }
            return;
          }
        }
      } catch {
        // Yoklama düştü: bir sonraki turda yeniden sorulur.
      }
      if (!stopped) timer = setTimeout(poll, resultPollDelay(polls));
    };
    timer = setTimeout(poll, resultPollDelay(polls));
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
    // applyComplete ve postCompleteOutcome her çizimde yeni; yalnız ref ve sabit kimlikler okunur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollMode, attemptId, prepId, nodeId]);

  // Bekleme uzadıysa "uzun sürüyor" satırı ve "Yeniden dene" (yoklama sürer).
  useEffect(() => {
    if (gradingSince === null || gradingLate) return;
    const timer = setTimeout(() => setGradingLate(true), Math.max(0, RESULT_LATE_MS - (Date.now() - gradingSince)));
    return () => clearTimeout(timer);
  }, [gradingSince, gradingLate]);

  // Sayfadan çıkarken bekleyen kayıt hemen gider; gitmezse taslak bir sonraki açılışta yüklenir.
  useEffect(
    () => () => {
      if (save429TimerRef.current) clearTimeout(save429TimerRef.current);
      if (saveDebounceRef.current) {
        clearTimeout(saveDebounceRef.current);
        saveDebounceRef.current = null;
        void persistAnswers(answersRef.current, saveCursorRef.current).catch(() => undefined);
      }
    },
    // Yalnız ayrılırken; kayıt kimlikleri ref'ten okunur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (stage !== "play" || !attemptId) return;
    const flush = () => {
      if (saveDebounceRef.current) void persistAnswers(answersRef.current, saveCursorRef.current).catch(() => undefined);
    };
    const hide = () => { if (document.visibilityState === "hidden") flush(); };
    const retry = () => {
      if (saveError && !saveConflict && !saveRef.current.running) void persistAnswers(answersRef.current, saveCursorRef.current).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", flush);
    window.addEventListener("online", retry);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("online", retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, attemptId, saveError, saveConflict]);

  // Testte kaldığı soru (31 Ekim 2026): "Sonraki soru" yalnız ekranı değiştiriyordu, kayıt ancak yeni
  // cevapla gidiyordu; yenilenen test cevaplanmış önceki soruda açılıyordu. Soru ilerleyince taslak
  // hemen, sunucu kısa beklemeyle aynı cevaplar ve yeni soruyla yazılır.
  useEffect(() => {
    if (stage !== "play" || payload.type !== "quiz" || index <= saveCursorRef.current) return;
    scheduleSave(answersRef.current, index);
    // Yalnız soru değişince; kayıt işlevleri güncel durumu ref'ten okur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, stage, payload.type]);

  useEffect(() => {
    if (stage !== "play" || !isTimedExam) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [stage, isTimedExam]);

  useEffect(() => {
    if (stage !== "play" || !isTimedExam || timeLeft > 0) return;
    toast.message("Süre doldu — cevapların gönderiliyor.");
    void finish();
    // finish her render'da yeni; yalnızca süre 0'a inince bir kez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, stage, isTimedExam]);

  function storageKey() {
    return `exam-node-req:${prepId}:${nodeId}`;
  }

  function getOrCreateClientRequestId() {
    if (typeof window === "undefined") return crypto.randomUUID();
    const existing = sessionStorage.getItem(storageKey());
    if (existing) return existing;
    const id = crypto.randomUUID();
    sessionStorage.setItem(storageKey(), id);
    return id;
  }

  function clearClientRequestId() {
    if (typeof window === "undefined") return;
    sessionStorage.removeItem(storageKey());
  }

  function applyStartPayload(data: {
    practice?: PracticeView;
    attemptId?: string;
    generationId?: string;
    clientRequestId?: string;
    contentVersion?: number;
    payload?: Payload;
    answers?: Record<string, unknown>;
    cursorIndex?: number;
    voiceMode?: boolean;
    expiresAt?: string | null;
    timeLeftSec?: number;
    /** Sunucu kaydının son yazımı; tarayıcı taslağı bundan yeniyse taslak üstün. */
    updatedAt?: string | null;
    /** Sunucunun bu oturum için seçtiği konu. */
    topicLabel?: string | null;
  }) {
    if (data.attemptId && resumeEnabled && !reviewSaved && (data.payload?.type === "quiz" || data.payload?.type === "lesson")) {
      try { sessionStorage.setItem(visitKey, data.attemptId); } catch { /* İsteğe bağlı. */ }
    }
    setPractice(data.practice ?? null);
    setPayload(data.payload ?? {});
    setLessonRevisitItems([]);
    // Sorulan konu: içeriğin taşıdığı ad (`testedTopic`), yoksa sunucunun döndürdüğü etiket. Yalnız konuya
    // yönelen hazırlık geneli adımda; konuya bağlı adım kendi konusunu zaten gösteriyor.
    if (PREP_WIDE_TARGET_KINDS.has(kind) && !requestedTopic) {
      const tested = (data.payload as { testedTopic?: unknown } | undefined)?.testedTopic;
      const chosen = typeof tested === "string" && tested.trim() ? tested.trim() : data.topicLabel?.trim();
      if (chosen) setTopicLabel(chosen);
    }
    setAttemptId(data.attemptId ?? null);
    attemptIdRef.current = data.attemptId ?? null;
    setGenerationId(data.generationId ?? null);
    generationIdRef.current = data.generationId ?? null;
    if (data.clientRequestId) setClientRequestId(data.clientRequestId);
    const ver = data.contentVersion ?? 1;
    setContentVersion(ver);
    contentVersionRef.current = ver;
    const serverAnswers =
      data.answers && typeof data.answers === "object" ? (data.answers as Record<string, unknown>) : {};
    savedAnswersRef.current = serverAnswers;
    let nextAnswers = serverAnswers;
    let nextCursor = typeof data.cursorIndex === "number" ? data.cursorIndex : 0;
    let cursorFromDraft = false;
    // Tarayıcı taslağı (30 Ekim 2026): kayıt isteği askıda kalıp sayfa yenilendiyse cevaplar burada.
    // Sunucu kaydı taslaktan eskiyse taslağın anahtarları üstün gelir ve hemen kaydedilir.
    if (resumeEnabled && data.attemptId) {
      const merged = mergeDraftIntoServer(
        { answers: serverAnswers, cursor: nextCursor, updatedAt: data.updatedAt ?? null, generationId: data.generationId, version: ver },
        readAttemptDraft(browserStorage(), data.attemptId),
      );
      if (merged.restored.length) {
        nextAnswers = merged.answers;
        nextCursor = merged.cursor;
        setDraftRestored(merged.restored.filter((key) => /^\d+$/.test(key)).length || merged.restored.length);
      } else if (data.payload?.type === "quiz" && merged.cursor > nextCursor) {
        // Testte yalnız soru ilerlemiş (31 Ekim 2026): yenilenen test kaldığı soruda açılır.
        nextCursor = merged.cursor;
        cursorFromDraft = true;
      }
    }
    saveCursorRef.current = nextCursor;
    saveUncertainRef.current = false;
    setAnswers(nextAnswers);
    answersRef.current = nextAnswers;
    refreshUnsaved(nextAnswers);
    revealedRef.current = new Set(lockedKeys(nextAnswers));
    // Önceki bir oturumda kilitlenmiş sorular (28 Kasım 2026, P0): kaldığı yerden açılan testte bu soru eski sonucuyla
    // gelir; ekran bunun önceden verilmiş bir cevap olduğunu söyler (canlıda 11 gün önceki kilit "az önce B'yi seçtim,
    // A kırmızı oldu" diye okundu).
    restoredLocksRef.current = new Set(lockedKeys(nextAnswers));
    locksForRef.current = data.attemptId ?? null;
    // Faz 2 (madde 7.3): paket anahtarsız gelir; yenilenen sayfada kilitli (D/Y'de cevaplanmış) soruların anahtarı
    // sunucudan geri alınır.
    if (data.attemptId && data.payload?.answerCheck === "server") {
      const reveal =
        data.payload.type === "true_false"
          ? Object.keys(nextAnswers).filter((key) => /^\d+$/.test(key) && typeof nextAnswers[key] === "boolean")
          : lockedKeys(nextAnswers);
      if (reveal.length) {
        const questions = data.payload.type === "quiz" ? (data.payload.questions as { text?: string }[] | undefined) : undefined;
        void revealCheckedAnswers(data.attemptId, reveal.map(Number), { answers: nextAnswers, questions });
      }
    }
    if (data.payload?.type === "quiz") {
      const last = Math.max(0, (data.payload.questions?.length ?? 1) - 1);
      nextCursor = Number.isSafeInteger(nextCursor) ? Math.max(0, Math.min(last, nextCursor)) : 0;
      saveCursorRef.current = nextCursor;
      setIndex(nextCursor);
    } else if (typeof data.cursorIndex === "number" || nextAnswers !== serverAnswers) {
      setIndex((current) => Math.max(current, nextCursor));
    }
    if (nextAnswers !== serverAnswers || cursorFromDraft) {
      void persistAnswers(nextAnswers, nextCursor).catch(() => undefined);
    }
    if (typeof data.voiceMode === "boolean") setVoiceMode(data.voiceMode);
    if (typeof data.timeLeftSec === "number") {
      setTimeLeft(data.timeLeftSec);
    } else if (data.expiresAt) {
      const end = new Date(data.expiresAt).getTime();
      if (!Number.isNaN(end)) {
        setTimeLeft(Math.max(0, Math.floor((end - Date.now()) / 1000)));
      }
    }
  }

  /** Sunucuya kaydedilecek bir kayıt var mı (özellik kapalıyken ya da kimliksiz kayıtta hiçbir şey gitmez). */
  function savesEnabled() {
    return Boolean(resumeEnabled && attemptIdRef.current && generationIdRef.current);
  }

  /** Sunucuda olmayan cevapların sayısı: çıkış uyarısı ve özet buna bakar. */
  function refreshUnsaved(current: Record<string, unknown> = answersRef.current) {
    setUnsavedCount(savesEnabled() ? diffAnswerKeys(current, savedAnswersRef.current).length : 0);
  }

  function syncPendingSaves() {
    const state = saveRef.current;
    setPendingSaves((state.running ? 1 : 0) + (state.queued ? 1 : 0));
  }

  function cancelSaveDebounce() {
    if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
    saveDebounceRef.current = null;
  }

  /**
   * Cevap değişti: taslak hemen tarayıcıya yazılır, sunucu kaydı kısa bir beklemeden sonra gider
   * (yazılı cevap her tuşta istek açmasın; rota dakikada 16 istekle sınırlı).
   */
  function scheduleSave(nextAnswers: Record<string, unknown>, cursor: number, delayMs = SAVE_DEBOUNCE_MS) {
    if (!savesEnabled()) return;
    saveCursorRef.current = Math.max(saveCursorRef.current, cursor);
    writeAttemptDraft(browserStorage(), attemptIdRef.current as string, {
      answers: nextAnswers, cursor: saveCursorRef.current, generationId: generationIdRef.current ?? undefined,
      baseVersion: contentVersionRef.current, baseAnswers: savedAnswersRef.current,
    });
    refreshUnsaved(nextAnswers);
    cancelSaveDebounce();
    saveDebounceRef.current = setTimeout(() => {
      saveDebounceRef.current = null;
      void persistAnswers(answersRef.current, saveCursorRef.current).catch(() => undefined);
    }, delayMs);
  }

  /**
   * Kaydı kuyruğa koyar. Bekleyen iş varsa cevap kümesi en yenisiyle değişir (arada gelenler
   * katlanır); etkin istek uzun süredir askıdaysa iptal edilir ve en son küme gönderilir. Her
   * terminal sonuçta (başarı, 4xx, üç denemeden sonra düşüş) bekleyen sayısı düşer.
   */
  function persistAnswers(nextAnswers: Record<string, unknown>, cursor: number): Promise<void> {
    if (!savesEnabled()) return Promise.resolve();
    cancelSaveDebounce();
    if (save429TimerRef.current) clearTimeout(save429TimerRef.current);
    save429TimerRef.current = null;
    return new Promise<void>((resolve, reject) => {
      const state = saveRef.current;
      const attempt = attemptIdRef.current!;
      const generation = generationIdRef.current!;
      if (state.queued && (state.queued.attempt !== attempt || state.queued.generation !== generation)) {
        state.queued.settlers.forEach((settler) => settler.reject(new Error("stale_generation")));
        state.queued = null;
      }
      if (state.queued) {
        state.queued.answers = nextAnswers;
        state.queued.cursor = Math.max(state.queued.cursor, cursor);
        state.queued.settlers.push({ resolve, reject });
      } else {
        state.queued = { attempt, generation, answers: nextAnswers, cursor, settlers: [{ resolve, reject }] };
      }
      if (state.running && state.active && Date.now() - state.startedAt > SAVE_SUPERSEDE_AFTER_MS) {
        state.active.abort();
      }
      syncPendingSaves();
      void pumpSaves();
    });
  }

  async function pumpSaves() {
    const state = saveRef.current;
    if (state.running || !state.queued) return;
    const job = state.queued;
    state.queued = null;
    const controller = new AbortController();
    state.active = controller;
    state.running = true;
    state.startedAt = Date.now();
    syncPendingSaves();
    try {
      await sendSave(job, controller.signal);
      job.settlers.forEach((settler) => settler.resolve());
      if (job.attempt === attemptIdRef.current && !saveRef.current.queued) {
        setSaveError(null);
        setSaveConflict(false);
        refreshUnsaved();
      }
    } catch (error) {
      if (job.attempt !== attemptIdRef.current || job.generation !== generationIdRef.current) {
        job.settlers.forEach((settler) => settler.reject(error));
      } else if (controller.signal.aborted && saveRef.current.queued) {
        // Yenisiyle değiştirildi: bu işi bekleyenler en son kümenin sonucunu alır.
        saveRef.current.queued.settlers.push(...job.settlers);
      } else if (controller.signal.aborted) {
        job.settlers.forEach((settler) => settler.resolve());
      } else {
        const code = (error as { code?: unknown } | null)?.code;
        refreshUnsaved();
        if (code === "http_429") {
          // Hız sınırı sınavın ortasında kırmızı uyarı açmaz: cevaplar tarayıcı taslağında, en son
          // küme bir süre sonra kendiliğinden yeniden gönderilir (çıkış uyarısı yine korur).
          save429TimerRef.current = setTimeout(() => {
            save429TimerRef.current = null;
            void persistAnswers(answersRef.current, saveCursorRef.current).catch(() => undefined);
          }, SAVE_RATE_LIMIT_RETRY_MS);
        } else {
          setSaveConflict(code === "stale_version" || code === "stale_generation");
          setSaveError(error instanceof Error ? error.message : "Cevapların kaydedilemedi.");
        }
        job.settlers.forEach((settler) => settler.reject(error));
      }
    } finally {
      state.active = null;
      state.running = false;
      syncPendingSaves();
      if (state.queued) void pumpSaves();
    }
  }

  function saveFailureMessage(code: string | null, status: number) {
    if (code === "stale_version" || code === "stale_generation") {
      return "Dersin kaydı değişti. Devam etmeden güncel kaydı aç.";
    }
    if (status === 429) return "Kayıt şu an yoğun. Cevapların bu cihazda saklı, birazdan yeniden gönderilir.";
    const draft = readAttemptDraft(browserStorage(), attemptIdRef.current ?? "");
    const retained = draft && !diffAnswerKeys(answersRef.current, draft.answers).length;
    return "Cevapların kaydedilemedi. " + (retained ? "Cevapların bu cihazda saklı. " : "") +
      "Bağlantını kontrol edip kaydı yeniden dene.";
  }

  /** Sunucudaki güncel sürüm (yoklama). "closed": kayıt bitmiş ya da notlanıyor. */
  async function readAttemptVersion(signal: AbortSignal, job: SaveJob): Promise<number | "closed" | null> {
    try {
      const res = await fetchWithRetry(
        endpoint,
        jsonPost({ prepId, nodeId, action: "resume", attemptId: attemptIdRef.current, lessonFormat: 3 }),
        { timeoutMs: SAVE_TIMEOUT_MS, retryDelaysMs: [], signal },
      );
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) return null;
      if (data.completed === true || data.grading === true) return "closed";
      if (data.active !== true || data.generationId !== generationIdRef.current) return null;
      if (data.attemptId !== job.attempt || data.generationId !== job.generation) return null;
      // Yanıtı kaybolan isteği yalnız sunucuda çelişen yeni cevap yoksa yinele.
      if (!data.answers || typeof data.answers !== "object") return null;
      const remote = data.answers as Record<string, unknown>;
      const changed = new Set(diffAnswerKeys(remote, savedAnswersRef.current));
      if (diffAnswerKeys(remote, job.answers).some((key) => {
        if (!changed.has(key)) return false;
        // Kontrol et, normal kayıtla aynı anda tamamlanabilir. Aynı şıkkın
        // sunucudaki yazımı ve bizde de kilitli olan önceki sorular çelişki değildir.
        if (payload.type !== "quiz") return true;
        if (key === ANSWER_LOCK_KEY) {
          const locks = new Set(lockedKeys(job.answers));
          return !Array.isArray(remote[key]) || lockedKeys(remote).length !== remote[key].length ||
            lockedKeys(remote).some((id) => !locks.has(id) || !(id in job.answers) || !sameChoice(remote[id], job.answers[id]));
        }
        return !/^\d+$/.test(key) || !(key in job.answers) || !sameChoice(remote[key], job.answers[key]);
      })) return null;
      if (diffAnswerKeys(savedAnswersRef.current, remote).some((key) => !(key in remote))) return null;
      if (typeof data.cursorIndex === "number" && data.cursorIndex > job.cursor) return null;
      return typeof data.contentVersion === "number" ? data.contentVersion : null;
    } catch {
      return null;
    }
  }

  async function sendSave(job: SaveJob, signal: AbortSignal): Promise<void> {
    const { attempt, generation } = job;
    const current = () => attempt === attemptIdRef.current && generation === generationIdRef.current;
    if (!current()) throw new Error("stale_generation");
    for (let round = 0; ; round += 1) {
      let retried = false;
      let res: Response;
      try {
        res = await fetchWithRetry(
          endpoint,
          jsonPost({
            prepId,
            nodeId,
            action: "save",
            attemptId: attempt,
            generationId: generation,
            contentVersion: contentVersionRef.current,
            answers: job.answers,
            cursorIndex: job.cursor,
          }),
          {
            timeoutMs: SAVE_TIMEOUT_MS,
            retryDelaysMs: SAVE_RETRY_DELAYS_MS,
            signal,
            onRetry: () => {
              retried = true;
            },
          },
        );
      } catch (error) {
        // Zaman aşımı ya da iptal: istek sunucuya ulaşmış olabilir; sürüm belirsiz.
        saveUncertainRef.current = true;
        throw Object.assign(
          new Error(saveFailureMessage(null, 0)),
          { code: isTransportFailure(error) ? "transport" : "superseded" },
        );
      }
      if (!current() || signal.aborted) throw new Error("stale_generation");
      if (retried) saveUncertainRef.current = true;
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!current() || signal.aborted) throw new Error("stale_generation");
      if (res.ok && typeof data.contentVersion === "number") {
        if (data.contentVersion < contentVersionRef.current) return;
        contentVersionRef.current = data.contentVersion;
        setContentVersion(data.contentVersion);
        saveUncertainRef.current = false;
        savedAnswersRef.current = job.answers;
        markAttemptDraftSaved(browserStorage(), attempt, job.answers, Date.now(), { cursor: job.cursor, generationId: generation, version: data.contentVersion });
        return;
      }
      // Hız sınırının gövdesi kod değil cümle taşır; durumdan okunur.
      const code = res.status === 429 ? "http_429" : typeof data.code === "string" ? data.code : typeof data.error === "string" ? data.error : null;
      // Kayıt kapandı (bitirme aldı ya da notlanıyor): cevaplar bitirmeyle gitti, hata değil.
      if (code === "attempt_not_active" && completeInFlight.current) return;
      // Düşen kendi isteğimiz sunucuya ulaşmışsa sürüm ilerlemiştir: güncel sürümle bir kez daha.
      // Soru kilidi de sürümü ilerletir. Çelişen başka sekmenin cevabı üzerine yazılmaz.
      if (code === "stale_version" && round === 0 && (saveUncertainRef.current || payload.type === "quiz" || payload.type === "true_false" || kind === "qa")) {
        const fresh = await readAttemptVersion(signal, job);
        if (!current() || signal.aborted) throw new Error("stale_generation");
        if (fresh === "closed") return;
        if (typeof fresh === "number") {
          contentVersionRef.current = fresh;
          setContentVersion(fresh);
          continue;
        }
      }
      throw Object.assign(new Error(saveFailureMessage(code, res.status)), { code: code ?? `http_${res.status}` });
    }
  }

  /** Yetersiz kredi (merkezi kredi, 3 Aralık 2026): ekran kaybolmadan Yetersiz Kredi penceresi olayla açılır. */
  function announceShortfall(data: { code?: unknown; required?: unknown; available?: unknown; deficit?: unknown }) {
    if (isInsufficientCreditsCode(data?.code)) announceInsufficientCredits(insufficientCreditsDetail(data, stepCreditCost(kind)));
  }

  /**
   * Uzun adımın kalıcı işi (3 Aralık 2026): sunucu "hazırlanıyor" kaydını açtı, üretim yanıttan sonra sürüyor. Ekran
   * bekleme kartında kalır ve kaydı yoklar; öğrenci başka sayfaya geçebilir (köşedeki gösterge izler).
   */
  function beginBackgroundWait(attemptId: string) {
    setBackgroundFailed(false);
    setBackgroundWait({ attemptId, startedAt: Date.now() });
    trackRunningJob({
      id: `node:${nodeId}`,
      label: meta.setupLabel,
      href: examPrepNodeHref(prepId, nodeId),
      estimate: stepEstimateLabel(kind),
      poll: { type: "node", prepId, nodeId, attemptId },
    });
  }

  /** "Farklı anlat": tık anında bekleme ekranı + istek; gezinme yok (bkz. rewriteMode). */
  function beginRewrite(href: string | null) {
    setRewriteMode(true);
    setRewritePending(true);
    setInstantLesson(null);
    if (href && typeof window !== "undefined") {
      try {
        window.history.replaceState(window.history.state, "", href);
      } catch {
        // adres güncellenemese de akış sürer
      }
    }
    return start({ rewrite: true }).finally(() => setRewritePending(false));
  }

  /**
   * "Yeni Sorularla Üret · X Kredi" (3 Aralık 2026, kural D): bitmiş adımın yeni seti tık anında istenir; eski set
   * silinmez ("Önceki setler"de 0 Kredi). Kredi sunucuda, türün tarifesiyle düşer.
   */
  function beginRegenerate(href: string | null) {
    setRegenerateMode(true);
    setRegeneratePending(true);
    clearClientRequestId();
    if (href && typeof window !== "undefined") {
      try {
        window.history.replaceState(window.history.state, "", href);
      } catch {
        // adres güncellenemese de akış sürer
      }
    }
    return start({ regenerate: true }).finally(() => setRegeneratePending(false));
  }

  function formatTimer(sec: number) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }

  function showUnverifiedCards() {
    const message = "Kartların kaydı doğrulanamadı. Yeni bir işlem başlatmadan önce kredi hareketlerini kontrol et.";
    setGenerationFailure({ message, retryMintsNewId: false, canRetryNow: false,
      action: { href: "/krediler", label: "Kredi hareketleri" } });
    setGenerationError(message);
  }

  async function start(overrides?: {
    difficulty?: Difficulty;
    voiceMode?: boolean;
    mood?: Mood;
    /** "Dersi tekrarla": son ders yeniden açılır, yeniden yazılmaz. */
    replay?: boolean;
    /** Kayıtlı gövdeyi kredi düşmeden aç. */
    review?: boolean;
    /** Sunucu düşünce ekranın kendi kendine yaptığı ikinci deneme (bir kez). */
    autoRetried?: boolean;
    /** Üretim yuvaları doluyken ("sıradasın") yapılan bekleme denemelerinin sayısı. */
    busyTries?: number;
    /** Öbür sekmenin süren üretimini bekleme sayısı (Paket J2 #9). */
    sharedTries?: number;
    /** "Farklı anlat" yerinde başladı: durum güncellemesi bu çağrıya yetişmez. */
    rewrite?: boolean;
    /** "Yeni Sorularla Üret" yerinde başladı (kural D): durum güncellemesi bu çağrıya yetişmez. */
    regenerate?: boolean;
  }) {
    if (startInFlight.current || loading) return;
    startInFlight.current = true;
    // Kayıtlı içeriğin yeniden açılışı daha önce başlanmış sayılır (önsöz kendiliğinden gelmez); "Farklı anlat" yeni derstir.
    if (overrides?.review || overrides?.replay) setStartedBefore(true);
    else if (overrides?.rewrite) setStartedBefore(false);
    const clickedAt = overrides?.busyTries || overrides?.autoRetried || overrides?.sharedTries ? null : performance.now();
    setGenerationFailure(null);
    setLoading(true);
    setGenerationError(null);
    let cardJob: string | null = null;
    let reqId: string | undefined;
    try {
      reqId = resumeEnabled ? getOrCreateClientRequestId() : undefined;
      if (kind === "flashcards" && !overrides?.review && !overrides?.replay) {
        cardJob = `cards:${nodeId}:${reqId ?? "legacy"}`;
        if (clickedAt !== null || overrides?.autoRetried) trackRunningJob({
          id: cardJob, label: meta.setupLabel, href: examPrepNodeHref(prepId, nodeId),
          estimate: stepEstimateLabel(kind),
          poll: { type: "cards", request: reqId ? { prepId, nodeId, clientRequestId: reqId } : undefined },
        });
      }
      if (reqId) setClientRequestId(reqId);
      const requestStartedAt = performance.now();
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prepId,
          nodeId,
          action: "start",
          // Bu ekran LessonV3 (ekran → blok) okuyor; eski sekme göndermez, V2 alır.
          lessonFormat: 3,
          // Ders parça parça açılır: ilk denetlenmiş kavram gelince ekran açılır (18 Ekim 2026).
          ...(kind === "lesson" && !overrides?.review ? { lessonStream: true } : {}),
          ...(kind === "lesson" && overrides?.replay ? { replay: true } : {}),
          ...(kind === "lesson" && (overrides?.rewrite ?? rewriteMode) && !overrides?.replay && !overrides?.review ? { rewrite: true } : {}),
          ...((overrides?.sharedTries ?? 0) > 0 ? { twin: true } : {}),
          ...(overrides?.review ? { review: true } : {}),
          // "Önceki setler" (kural D): belirli eski set, kayıttan ve 0 Kredi.
          ...(overrides?.review && reviewAttemptId ? { fromAttemptId: reviewAttemptId } : {}),
          // Faz 4: bitmiş adımda yeni üretim yalnız açık istekle; yoksa sunucu kaydı ücretsiz açar.
          ...((overrides?.regenerate ?? regenerateMode) && !overrides?.review && !overrides?.replay ? { regenerate: true } : {}),
          difficulty: overrides?.difficulty ?? difficulty,
          voiceMode: overrides?.voiceMode ?? voiceMode,
          familiarity,
          mood: overrides?.mood ?? mood,
          ...(isOral
            ? {
                oralQuestionCount: oralLength,
                oralScope: oralSelected.includes(ORAL_ALL_TOPICS) ? "all" : "topic",
                oralTopicLabel: (oralSelected.includes(ORAL_ALL_TOPICS)
                  ? (oralTopics.length ? oralTopics : [{ label: topicLabel || prepTitle }])
                      .map((topic) => topic.label)
                      .join(", ")
                  : oralTopics
                      .filter((topic) => oralSelected.includes(topic.id))
                      .map((topic) => topic.label)
                      .join(", ") || topicLabel || prepTitle
                ).slice(0, 400),
                // Seçilen konular kimlikle (30 Ekim 2026): sunucu üretimi, sonuç başlığını ve kaydı aynı konuya bağlar.
                oralTopicIds: oralSelected.includes(ORAL_ALL_TOPICS)
                  ? []
                  : oralTopics.filter((topic) => oralSelected.includes(topic.id)).map((topic) => topic.id),
              }
            : {}),
          ...(requestedTopic && !isOral ? { activityTopicLabel: requestedTopic.slice(0, 400) } : {}),
          // Uzun adım kalıcı arka plan işi (3 Aralık 2026): sunucu kaydı açar, üretim yanıttan sonra sürer.
          ...(kind === "podcast" ? { podcastLength, ...(BACKGROUND_STEP_KINDS.has(kind) && reqId ? { background: true } : {}) } : {}),
          ...(reqId ? { clientRequestId: reqId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 402) {
        if (cardJob) dropRunningJob(cardJob);
        announceShortfall(data);
        setPaywallGate(nodeGateForCode(data.code, gateCopy, isPremiumAccount, data));
        setPaywall(true);
        return;
      }
      if (res.status === 202 && data.pending === true && typeof data.attemptId === "string") {
        if (cardJob) dropRunningJob(cardJob);
        beginBackgroundWait(data.attemptId);
        return;
      }
      if (!res.ok) {
        // Kimlik HER gerçek hatada yenileniyor. Eskiden yalnızca
        // "generation_failed_retry" kodunda yenileniyordu; gerçek bir
        // hatadan (503) sonra ilk iki tıklama hiçbir şey yapmıyor,
        // üçüncüsü deniyordu. Öğrenci için bu "düğme bozuk" demekti.
        //
        // Üretim hâlâ sürüyorsa yenilenmiyor: yenilemek ikinci bir üretim
        // başlatır ve öğrenci iki kez ödeyebilir.
        const code = generationFailureCode(data);
        // Çift sekme / çift tıklama (31 Ekim 2026, Paket J2 #9): aynı adım başka bir sekmede yazılıyor. Hata değil:
        // hazırlanıyor ekranı açık kalır, birkaç saniyede bir sorulur; öbür sekme bitirince bu sekme aynı kaydı açar
        // (ikinci kredi kesilmez, ikinci üretim başlamaz). İstek kimliği yenilenmez.
        if (code === "generation_in_progress" && data.shared === true && (overrides?.sharedTries ?? 0) < SHARED_WAIT_TRIES) {
          await new Promise((resolve) => setTimeout(resolve, SHARED_WAIT_MS));
          startInFlight.current = false;
          await start({ ...overrides, sharedTries: (overrides?.sharedTries ?? 0) + 1 });
          return;
        }
        // Yuvalar dolu (Faz 3.2): hata değil, sıra. Hazırlanıyor ekranı açık kalır, birkaç saniyede bir
        // yeniden sorulur; sunucu her denemede yer açılmasını ayrıca bekliyor.
        if (code === BUSY_CODE && (overrides?.busyTries ?? 0) < BUSY_MAX_RETRIES) {
          setQueueNote(true);
          await new Promise((resolve) => setTimeout(resolve, BUSY_RETRY_DELAY_MS));
          startInFlight.current = false;
          await start({ ...overrides, busyTries: (overrides?.busyTries ?? 0) + 1 });
          return;
        }
        setQueueNote(false);
        // 19 Ekim 2026 (ürün sahibi: "oluşturulamadı gibi uyarılar olmasın"): üretim düşünce
        // ekran bir kez kendiliğinden yeniden dener; hazırlanıyor ekranı kapanmaz. Hak, paket
        // ve kaynak hataları yeniden denemekle geçmez, onlar hemen söylenir.
        // Kesinti sonrası tahsilatı belirsiz kart için yeni anahtar üretme.
        // Aynı anahtarın durumu salt okunur yoldan doğrulanabilir.
        const uncertainCard = cardJob && reqId && res.status >= 500 && code !== BUSY_CODE &&
          data.refunded !== true && data.settlement !== "not_charged" && code !== "source_unavailable";
        if (uncertainCard) {
          showUnverifiedCards();
          return;
        }
        if (typeof code === "string" && AUTO_RETRY_CODES.has(code) && !overrides?.autoRetried) {
          if (cardJob) dropRunningJob(cardJob);
          clearClientRequestId();
          await new Promise((resolve) => setTimeout(resolve, AUTO_RETRY_DELAY_MS));
          startInFlight.current = false;
          await start({ ...overrides, autoRetried: true });
          return;
        }
        const failure = describeGenerationFailure(
          code,
          resetsAtLabel ?? undefined,
          kind,
          {
            isAdmin,
            refunded: data.refunded === true,
            reason: typeof data.reason === "string" ? data.reason : undefined,
          },
        );
        if (cardJob && (data.refunded === true || (res.status < 500 && code !== "generation_in_progress"))) {
          settleRunningJob(cardJob, "failed");
        }
        if (failure.retryMintsNewId) clearClientRequestId();
        setGenerationFailure(failure);
        setGenerationError(failure.message);
        return;
      }
      if (cardJob && (data.payload?.type !== "cards" || !data.payload.cards?.length)) {
        showUnverifiedCards();
        return;
      }
      setQueueNote(false);
      applyStartPayload(data);
      if (cardJob) settleRunningJob(cardJob, "done", data.attemptId ? examPrepPreviousSetHref(prepId, nodeId, data.attemptId) : undefined);
      if (typeof data.balance === "number") {
        window.dispatchEvent(new CustomEvent("cortex-balance", { detail: data.balance }));
      }
      setPlayStartedAt(Date.now());
      setStage("play");
      if (clickedAt !== null) reportClickToScreen(kind, clickedAt, requestStartedAt, Boolean(overrides?.review));
      onGenerationSucceeded(() => router.refresh());
    } catch {
      // Bağlantı ders yazılırken koptuysa sunucu çoğu zaman yazmayı bitiriyor
      // (16 Ekim 2026: hata çıktı, sayfa yenilenince ders oradaydı). Önce bir kez bak.
      const recovered = resumeEnabled && await resumeAfterLostStart(cardJob ? reqId : undefined);
      if (recovered) {
        if (cardJob) settleRunningJob(cardJob, "done", examPrepPreviousSetHref(prepId, nodeId, recovered));
        return;
      }
      if (cardJob && reqId) showUnverifiedCards();
      else setGenerationError("Hazırlanıyor. Yeniden dene.");
    } finally {
      if (cardJob && !reqId) dropRunningJob(cardJob);
      setLoading(false);
      startInFlight.current = false;
    }
  }

  async function resumeAfterLostStart(expectedRequest?: string): Promise<string | false> {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId, nodeId, action: "resume", lessonFormat: 3 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.resumed || !data.attemptId || !data.payload) return false;
      if (expectedRequest && (data.clientRequestId !== expectedRequest || data.payload.type !== "cards" || !data.payload.cards?.length)) return false;
      applyStartPayload(data);
      setPlayStartedAt(Date.now());
      setStage("play");
      return data.attemptId;
    } catch {
      return false;
    }
  }

  /** Sunucunun notuyla aynı sayım (`answer-tally.ts`, 30 Ekim 2026): ekrandaki işaretler ve x/y ayrışmaz. */
  function localOptimisticScore(base: Record<string, unknown>): { score: number; total: number } | null {
    if (payload.building) return null;
    if (payload.type === "quiz") {
      const questions = payload.questions ?? [];
      if (!questions.length || questions.some((question) => !question.correct?.length)) return null;
      return tallyScore(activityTally(payload, base));
    }
    if (payload.type === "true_false") {
      const items = payload.items ?? [];
      // Anahtarı henüz gelmemiş önerme varsa tahmini sayım yok (not sunucudan gelir).
      if (!items.length || items.some((item) => typeof item.correct !== "boolean")) return null;
      return tallyScore(activityTally(payload, base));
    }
    return null;
  }

  function applyComplete(data: Record<string, unknown>, moveStage: boolean) {
    // İlerleme önbelleği (1 Aralık 2026): bitişin her yolu (yanıt, yoklama, yeniden dene) buradan geçer; hazırlık
    // sayfası ve /ilerleme açılırken bayat çizimi sunucudan yeniler. Ardındaki `router.refresh()` önbelleği boşaltır.
    if (attemptIdRef.current && generationIdRef.current) {
      forgetInterruptedLesson("cp:lesson:v1:" + attemptIdRef.current + ":" + generationIdRef.current);
    }
    try {
      if (sessionStorage.getItem(visitKey) === attemptIdRef.current) sessionStorage.removeItem(visitKey);
      if (attemptIdRef.current && generationIdRef.current) {
        const id = attemptIdRef.current + ":" + generationIdRef.current;
        sessionStorage.removeItem("cp:lesson:" + id);
        const key = "cp:lesson:v1:" + id;
        sessionStorage.removeItem(key);
        sessionStorage.removeItem(key + ":opener");
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const item = sessionStorage.key(i);
          if (item?.startsWith(key + ":voice:")) sessionStorage.removeItem(item);
        }
      }
    } catch { /* Depolama kapalı. */ }
    markProgressStale(prepId);
    clearClientRequestId();
    setSaveError(null);
    completeRequestIdRef.current = null;
    // Kayıt bitti: cevaplar sunucuda, taslak ve bekleyen kayıtlar gereksiz (30 Ekim 2026).
    cancelSaveDebounce();
    if (attemptIdRef.current) clearAttemptDraft(browserStorage(), attemptIdRef.current);
    savedAnswersRef.current = answersRef.current;
    setUnsavedCount(0);
    setExitPrompt(false);
    setGradingSince(null);
    setGradingLate(false);
    setResultPolling(null);
    // `total: 0` = çözülen soru 0 (1 Aralık 2026): puansız sonuç, "Soru çözülmedi". Eskiden `|| 1` onu 1'e çeviriyordu.
    const reportedTotal = typeof data.total === "number" ? data.total : Number.NaN;
    setScore({
      score: Number(data.score) || 0,
      total: Number.isFinite(reportedTotal) && reportedTotal >= 0 ? reportedTotal : 1,
      retried: Number(data.retried) || 0,
    });
    const earned = Number(data.stars) || 0;
    setStarsEarned(earned);
    // Kutlama katmanı (5 Aralık 2026): ses, titreşim; seviye ya da günlük hedef geçildiyse küçük kart.
    announceStarsEarned(earned);
    const graded = data.oralGrade as { items?: { index: number; correct: boolean; gap: string | null }[]; scoreRationale?: string } | null;
    setOralGrade(graded && Array.isArray(graded.items) ? { items: graded.items, scoreRationale: graded.scoreRationale } : null);
    if (data.review) setWrittenReview(data.review as WrittenExamReview);
    if (data.oralReview) setOralReport(data.oralReview as OralExamReport);
    setNextHref(typeof data.nextHref === "string" ? data.nextHref : `/deneme-sinavlari/${prepId}`);
    setReadyLessonId(typeof data.readyLessonId === "string" ? data.readyLessonId : null);
    setLevelHint(data.levelHint === "too_hard" || data.levelHint === "too_easy" ? data.levelHint : null);
    setTopicGain(topicGainWorthShowing(data.topicGain) ? data.topicGain : null);
    setPathChange(parsePathChange(data.pathChange));
    setReviewScheduled(Number(data.reviewScheduled) || 0);
    setGainOpen(false);
    setFeedback(null);
    if (moveStage) setStage(kind === "oral" ? "oral-review-time" : "result");
    if (typeof data.balance === "number") {
      window.dispatchEvent(new CustomEvent("cortex-balance", { detail: data.balance }));
    }
  }

  /**
   * Bitirme isteği: 60 sn tavan, yeniden deneme yok (ikinci gönderim yoklamadan, aynı kimlikle).
   * Bitirme bütün cevapları taşır ve sunucu kayıtlılarla birleştirir: önce kayıt beklenmez —
   * askıdaki bir kayıt bitirmeyi bekletmesin (30 Ekim 2026; eskiden kayıt düşerse bitirme hiç gitmiyordu).
   */
  async function postComplete(base: Record<string, unknown>) {
    cancelSaveDebounce();
    if (!completeRequestIdRef.current) {
      completeRequestIdRef.current = crypto.randomUUID();
    }
    try {
      const res = await fetchWithRetry(
        endpoint,
        jsonPost({
          prepId,
          nodeId,
          action: "complete",
          lessonFormat: 3,
          attemptId: attemptIdRef.current ?? attemptId ?? undefined,
          generationId: generationIdRef.current ?? generationId ?? undefined,
          clientRequestId: clientRequestId ?? undefined,
          completeRequestId: resumeEnabled
            ? completeRequestIdRef.current
            : undefined,
          // Sonuç yoklanabiliyor: sözlü notu yanıttan sonra, ekran "Değerlendiriliyor…" der.
          ...(resumeEnabled ? { gradingAsync: true } : {}),
          answers: {
            ...base,
            __meta: { hintsUsed: hintsUsedRef.current },
          },
        }),
        { timeoutMs: COMPLETE_TIMEOUT_MS, retryDelaysMs: [] },
      );
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: res.ok, status: res.status, data };
    } finally {
      lastCompleteSettledRef.current = Date.now();
    }
  }

  /** Bitirmenin sonucu: bitti, sunucu notluyor, yanıt ulaşmadı ya da kesin hata. */
  async function postCompleteOutcome(
    base: Record<string, unknown>,
  ): Promise<{ kind: "done"; data: Record<string, unknown> } | { kind: "grading" } | { kind: "lost" } | { kind: "error"; data: Record<string, unknown> }> {
    try {
      const posted = await postComplete(base);
      if (posted.ok && posted.data.grading === true) return { kind: "grading" };
      if (posted.ok) return { kind: "done", data: posted.data };
      // 5xx: sunucu düştü; kayıt yoklanır, açık kalmışsa bitirme yeniden gönderilir.
      if (posted.status >= 500) return { kind: "lost" };
      return { kind: "error", data: posted.data };
    } catch (error) {
      return isTransportFailure(error) ? { kind: "lost" } : { kind: "error", data: {} };
    }
  }

  /**
   * Sonuç bekleme (30 Ekim 2026): bitirme zaman aşımına düştü, ağ koptu ya da sunucu sözlüyü arka
   * planda notluyor. Ekran "Değerlendiriliyor…" der ve kaydı 3 sn'de bir yoklar.
   */
  function enterGradingWait(moveStage: boolean) {
    if (!resumeEnabled) {
      // Yoklama ucu kapalı (özellik bayrağı): eski davranış, öğrenci yeniden dener.
      toast.error("Bağlantı hatası. Yeniden dene.");
      return;
    }
    setGradingSince((current) => current ?? Date.now());
    setGradingLate(false);
    setExitPrompt(false);
    if (moveStage) setStage("grading");
    else setResultPolling({ moveStage: false });
  }

  async function finish(nextAnswers?: Record<string, unknown>) {
    if (preview) return preview.finish();
    // Bitirme sürerken "Sınavı bitir": bekleme ekranına geçilir, süren istek sonucu getirir.
    if (completeInFlight.current) {
      if (stage === "play") enterGradingWait(true);
      return;
    }
    if (loading || stage === "grading") return;
    const base = nextAnswers ?? answersRef.current;
    const local =
      payload.type === "quiz" || payload.type === "true_false" ? localOptimisticScore(base) : null;
    if (local) {
      completeInFlight.current = true;
      setScore({ score: local.score, total: local.total, retried: 0 });
      setStage("result");
      void (async () => {
        try {
          let posted = await postCompleteOutcome(base);
          if (posted.kind === "error") posted = await postCompleteOutcome(base);
          if (posted.kind === "done") {
            applyComplete(posted.data, false);
            router.refresh();
            return;
          }
          // Sonuç ekranı zaten açık: kayıt arkada yoklanır, gelince yıldız ve yol bilgisi eklenir.
          if (posted.kind === "grading" || posted.kind === "lost") enterGradingWait(false);
        } finally {
          completeInFlight.current = false;
        }
      })();
      return;
    }
    completeInFlight.current = true;
    setLoading(true);
    try {
      const posted = await postCompleteOutcome(base);
      if (posted.kind === "done") {
        applyComplete(posted.data, true);
        router.refresh();
        return;
      }
      if (posted.kind === "grading" || posted.kind === "lost") {
        enterGradingWait(true);
        return;
      }
      toast.error(typeof posted.data.error === "string" ? posted.data.error : "Kaydedilemedi.");
    } finally {
      setLoading(false);
      completeInFlight.current = false;
    }
  }

  /** "Yeniden dene" (bekleme uzadıysa): aynı kimlikle bitirme; sunucu çift notlamaz. */
  async function retryGradingNow() {
    if (completeInFlight.current) return;
    completeInFlight.current = true;
    setGradingLate(false);
    setGradingSince(Date.now());
    try {
      const posted = await postCompleteOutcome(answersRef.current);
      if (posted.kind === "done") {
        applyComplete(posted.data, true);
        router.refresh();
      } else if (posted.kind === "error") {
        toast.error(typeof posted.data.error === "string" ? posted.data.error : "Kaydedilemedi.");
      }
    } finally {
      completeInFlight.current = false;
    }
  }

  /**
   * × her durumda çalışır (30 Ekim 2026). Kaydedilmemiş cevap varsa önce özet: kaç cevap sunucuda,
   * kaçı yalnız bu cihazda. Öğrenci yine de çıkabilir; taslak geri dönüşte yüklenir.
   */
  function requestExit() {
    if (preview) return preview.close();
    const home = `/deneme-sinavlari/${prepId}`;
    if (stage === "play" && savesEnabled() && diffAnswerKeys(answersRef.current, savedAnswersRef.current).length) {
      setExitPrompt(true);
      return;
    }
    router.push(home);
  }

  /** "Kontrol et": soru kilitlenir; kilit cevap kümesiyle kaydedilir, yenilemede açıklama açık gelir. */
  function lockAnswer(key: string) {
    if (revealedRef.current.has(key)) {
      if (answerCheckError) void checkAnswerOnServer(Number(key), answersRef.current[key]);
      return;
    }
    revealedRef.current.add(key);
    updateAnswer(ANSWER_LOCK_KEY, [...revealedRef.current]);
    // Faz 2 (madde 7.3): anahtar pakette yok; cevap sunucuda kilitlenir ve bu sorunun anahtarı o an gelir.
    if (payload.answerCheck === "server" && !isTimedExam) void checkAnswerOnServer(Number(key), answersRef.current[key] ?? "");
  }

  const [answerCheckError, setAnswerCheckError] = useState<string | null>(null);

  async function postAnswerCheck(body: Record<string, unknown>) {
    const forAttempt = attemptIdRef.current;
    const version = contentVersionRef.current;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prepId, nodeId, attemptId: attemptIdRef.current, action: "answer-check", ...body }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      contentVersion?: number;
      question?: Record<string, unknown>;
      item?: Record<string, unknown>;
      answer?: unknown;
      revealed?: Record<string, Record<string, unknown>>;
      error?: string;
    };
    if (!res.ok || !data.ok || forAttempt !== attemptIdRef.current) throw new Error(data.error ?? "answer_check_failed");
    // Yalnız bizim yazdığımız tek sürümü benimse. Diğer farklarda kayıt yolu cevapları karşılaştırır.
    if (data.contentVersion === version + 1 && contentVersionRef.current === version) {
      contentVersionRef.current = data.contentVersion;
      setContentVersion(data.contentVersion);
    }
    return data;
  }

  /**
   * Sunucunun döndürdüğü anahtarı pakette o soruya ekler (ekran geri bildirimi bununla açılır).
   *
   * 28 Kasım 2026 (P0, "B'yi işaretledim, A kırmızı oldu"): eskiden sunucunun sorusu ekrandakinin ÜSTÜNE yazılıyordu:
   * kök, şık metinleri ve şık SIRASI değişebiliyordu. Artık ekrandaki soru olduğu gibi kalır; yalnız doğru şık(lar)
   * ekrandaki metinlere çevrilerek ve gerekçeler ekrandaki sıraya dizilerek eklenir. Kök tutmuyorsa birleştirilmez.
   */
  function mergeAnswerKeys(byIndex: Record<string, Record<string, unknown>>) {
    setPayload((current) => {
      if (current.type === "quiz" && current.questions) {
        return {
          ...current,
          questions: current.questions.map((row, i) => {
            const server = byIndex[String(i)];
            if (!server) return row;
            const placed = placeKeyOnShown(row as { text?: string; options?: string[] }, server as Parameters<typeof placeKeyOnShown>[1]);
            if (!placed) {
              console.warn("answer_check_merge_skipped", { index: i });
              return row;
            }
            return placed as typeof row;
          }),
        };
      }
      if (current.type === "true_false" && current.items) {
        return {
          ...current,
          items: current.items.map((row, i) => (byIndex[String(i)] ? { ...row, ...byIndex[String(i)] } : row)),
        };
      }
      return current;
    });
  }

  async function checkAnswerOnServer(index: number, answer: unknown): Promise<boolean> {
    setAnswerCheckError(null);
    const shown = payload.type === "quiz" ? payload.questions?.[index] : undefined;
    try {
      const data = await postAnswerCheck({
        questionIndex: index,
        answer,
        // Ekranın gördüğü kök: sunucu bu sıradaki soru o kök değilse başka soruyu notlamaz (28 Kasım 2026, P0).
        ...(shown?.text ? { questionText: shown.text } : {}),
      });
      const key = data.question ?? data.item;
      if (key) mergeAnswerKeys({ [String(index)]: key });
      const current = answersRef.current[String(index)];
      if (payload.type === "quiz") {
        // Sunucu kilitli cevabı şıkkın kendi metniyle döner. Ekrandaki seçim yalnız gerçekten BAŞKA bir şıksa değişir
        // (önceden başka sekmede kilitlenmiş soru); görünüm farkı seçimi silmez ve öğrencinin dokunduğu şık kaymaz.
        if (data.answer !== undefined && !sameChoice(data.answer, current)) {
          const options = shown?.options ?? [];
          const mapped = mapToOptions(options, data.answer);
          if (mapped.length) {
            // Soru bu sekmenin bilmediği önceki bir çalışmada kilitlenmiş: ekran bunu söyler (`answeredBefore`).
            restoredLocksRef.current.add(String(index));
            updateAnswer(String(index), shown?.multi ? mapped : mapped[0]!);
          }
        }
      } else if (data.answer !== undefined && data.answer !== current) {
        // D/Y: kilitli cevap (doğru/yanlış) kayıttakiyle aynı olsun.
        updateAnswer(String(index), data.answer);
      }
      return true;
    } catch {
      setAnswerCheckError("Cevabın kontrol edilemedi. Bağlantını kontrol edip tekrar dene.");
      return false;
    }
  }

  async function revealCheckedAnswers(
    forAttempt: string,
    indexes: number[],
    opened: { answers: Record<string, unknown>; questions?: readonly { text?: string }[] } = { answers: {} },
  ) {
    let revealed: Record<string, Record<string, unknown>> = {};
    try {
      const data = await postAnswerCheck({ attemptId: forAttempt, revealIndexes: indexes.slice(0, 60) });
      revealed = data.revealed ?? {};
      if (Object.keys(revealed).length) mergeAnswerKeys(revealed);
    } catch {
      if (attemptIdRef.current === forAttempt) setAnswerCheckError("Cevabın kontrol edilemedi.");
      return;
    }
    // 29 Kasım 2026 (canlı denetim, serbest tekrar): cevaplanıp "Kontrol et"e basılan soruda sayfa yenilenince tarayıcı
    // taslağı kilidi getiriyor ama kontrol isteği sunucuya ulaşmadan kesildiği için sunucuda kilit yok; sunucu yalnız
    // kendi kilitlediği sorunun anahtarını verdiğinden ekran "Kontrol ediliyor…" ile "Devam et" arasında kalıyordu.
    // Taslaktaki aynı cevap sunucuda kilitlenir ve anahtar o an gelir; kilitlenemezse soru yeniden cevaplanabilir.
    for (const index of indexes) {
      const key = String(index);
      if (revealed[key] !== undefined || attemptIdRef.current !== forAttempt) continue;
      const answer = opened.answers[key];
      if (answer === undefined || answer === null || answer === "" || (Array.isArray(answer) && !answer.length)) continue;
      const questionText = opened.questions?.[index]?.text;
      try {
        const data = await postAnswerCheck({ questionIndex: index, answer, ...(questionText ? { questionText } : {}) });
        const answerKey = data.question ?? data.item;
        if (answerKey) mergeAnswerKeys({ [key]: answerKey });
      } catch {
        if (attemptIdRef.current === forAttempt) setAnswerCheckError("Cevabın kontrol edilemedi.");
      }
    }
  }

  /** D/Y: önerme seçilince cevap sunucuda kilitlenir, doğrusu gelince kart açılır. */
  async function pickTrueFalse(index: number, value: boolean) {
    updateAnswer(String(index), value);
    if (payload.answerCheck !== "server") {
      setTfRevealed(true);
      return;
    }
    const ok = await checkAnswerOnServer(index, value);
    if (ok) setTfRevealed(true);
    else {
      const next = { ...answersRef.current };
      delete next[String(index)];
      answersRef.current = next;
      setAnswers(next);
    }
  }

  function updateAnswer(key: string, value: unknown, options?: { typing?: boolean }) {
    const next = { ...answersRef.current, [key]: value };
    answersRef.current = next;
    setAnswers(next);
    const parsed = /^\d+$/.test(key) ? Number(key) : index;
    scheduleSave(next, Math.max(parsed, index), options?.typing ? SAVE_TYPING_DEBOUNCE_MS : SAVE_DEBOUNCE_MS);
  }

  function finishCards(base: Record<string, unknown>) {
    // Tam sayı (30 Ekim 2026, Paket I #7): "Bildim" sayısı / kart; "Zorlandım" ayrı satırda, puana girmez.
    // Önceden ağırlıklı kredi (Zorlandım 0,6) "6.6/8" yazıyordu.
    const tally = activityTally({ type: "cards", cards }, base);
    setCardSummary({
      known: tally.correct,
      partial: tally.partial,
      total: Math.max(1, tally.total),
      repeated: missedCards(base, cards.length).length,
    });
    void finish(base);
  }

  /**
   * Kartı değerlendir. Bildim tam, Zorlandım kısmi, Bilemedim sıfır kredi.
   * Bilinmeyen kart iki başka karttan sonra ya da sonda bir kez daha gelir; tekrar turu skoru değiştirmez.
   */
  function rateCard(quality: 1 | 3 | 5) {
    setFlipped(false);
    setRevealedCard(-1);
    if (cardRepeat) {
      if (cardRepeat.resumeAt != null) {
        setIndex(cardRepeat.resumeAt);
        setCardRepeat(null);
        return;
      }
      if (cardRepeat.pos + 1 < cardRepeat.list.length) {
        setCardRepeat({ ...cardRepeat, pos: cardRepeat.pos + 1 });
      } else {
        finishCards(answersRef.current);
      }
      return;
    }
    const nextAnswers = { ...answersRef.current, [String(index)]: quality };
    updateAnswer(String(index), quality);
    const retry = spacedRetry(nextAnswers, index, cards.length);
    if (retry !== null) {
      setCardRepeat({ list: [retry], pos: 0, known: [], resumeAt: index + 1 });
      return;
    }
    if (index + 1 < cards.length) {
      setIndex(index + 1);
      return;
    }
    const missed = finalRetries(nextAnswers, cards.length);
    if (missed.length) setCardOffer(missed);
    else finishCards(nextAnswers);
  }

  async function loadLessonPodcast() {
    if (!topicId) return;
    setPodcastLoading(true);
    // Bir dinleme isteği, bir durum kimliği: kendiliğinden yeniden denemede de aynı satır ilerler.
    const statusId = crypto.randomUUID();
    setLessonPodcastStatusId(statusId);
    setLessonPodcastAudioReady(false);
    try {
      // 30 Ekim 2026 (Paket I #9): hazırlık podcast'iyle aynı hat; düşerse bir kez kendiliğinden, her denemede yeni
      // istek kimliğiyle (aynı kimlik "işlem tamamlandı" döner).
      const { res, data } = await postJsonWithRetry<{ code?: string; title?: string; chapters?: unknown }>(
        "/api/learning/exam-prep/lesson-podcast",
        () => ({ prepId, topicId, clientRequestId: crypto.randomUUID(), statusId }),
      );
      if (res.status === 402) {
        announceShortfall(data);
        // Ücretsiz hesapta sesli tekrar Plus'ta: kapı "doldu" demez, Pazartesi'ye geri saymaz.
        setPaywallGate(data.code === "premium_required" ? LESSON_PODCAST_GATE : gateCopy);
        setPaywall(true);
        return;
      }
      if (!res.ok || !Array.isArray(data.chapters)) {
        toast.error("Sesli tekrar bu sefer gelmedi. Yeniden dene.");
        return;
      }
      setLessonPodcast({ title: data.title ?? topicLabel ?? "Sesli tekrar", chapters: data.chapters as unknown[] });
    } catch {
      toast.error("Sesli tekrar bu sefer gelmedi. Yeniden dene.");
    } finally {
      setPodcastLoading(false);
    }
  }

  async function loadFeedback() {
    setFeedbackLoading(true);
    try {
      const res = await fetch("/api/learning/exam-prep/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId, nodeId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 402) {
        announceShortfall(data);
        // Eğitmen notu ders içi yardım: ücretsizde derse dahil, dolan günlük adım sınırı.
        setPaywallGate(nodeGateForCode(data.code, gateCopy, isPremiumAccount));
        setPaywall(true);
        return;
      }
      if (!res.ok) {
        toast.error(data.error ?? "Geri bildirim alınamadı.");
        return;
      }
      setFeedback(data.feedback ?? null);
    } catch {
      toast.error("Bağlantı hatası.");
    } finally {
      setFeedbackLoading(false);
    }
  }

  const questions = payload.questions ?? [];
  const items = payload.items ?? [];
  const cards = payload.cards ?? [];
  const chapters = payload.chapters ?? [];
  // Şema tutmazsa düz markdown'a düşülür; ders hiç açılmamasındansa
  // biçimsiz açılsın.
  const structuredLesson = useMemo(() => (payload.lesson ? readPlayLessonV3(payload.lesson) : null), [payload.lesson]);
  const lessonBuilding = payload.type === "lesson" && payload.building === true;

  // Parça parça açılan ders: yazım sürerken yeni kavramlar kayıttan okunur. Öğrenci ilk
  // kavramı okurken sonrakiler denetlenip eklenir; bitince bayrak kalkar.
  useEffect(() => {
    if (!lessonBuilding || !attemptId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Tek bir yanıtsız okuma sonraki kavramları süresiz engellemesin.
    let reading: AbortController | undefined;
    // Değişmeyen cevapla ekran yeniden çizilmesin.
    let last = "";
    let polls = 0;
    const poll = async () => {
      polls += 1;
      const controller = new AbortController();
      reading = controller;
      const timeout = setTimeout(() => controller.abort(), 8_000);
      try {
        const res = await fetch(endpoint, {
          signal: controller.signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prepId, nodeId, attemptId, action: "progress", lessonFormat: 3 }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; payload?: Payload };
        if (!stopped && res.ok && data.payload) {
          const seen = JSON.stringify(data.payload);
          if (seen !== last) {
            last = seen;
            setPayload(data.payload);
          }
          if (data.payload.building !== true) return;
        }
      } catch {
        // Yalnız ilerleme okuması yinelenir. Başlatma ve puanlama burada çalışmaz.
      } finally {
        clearTimeout(timeout);
      }
      if (!stopped) timer = setTimeout(poll, lessonProgressDelay(polls));
    };
    timer = setTimeout(poll, lessonProgressDelay(0));
    return () => {
      stopped = true;
      reading?.abort();
      if (timer) clearTimeout(timer);
    };
  }, [lessonBuilding, attemptId, prepId, nodeId, endpoint]);

  const quizBuilding = payload.type === "quiz" && payload.building === true;
  useEffect(() => {
    if (!quizBuilding || !attemptId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last = "";
    const poll = async () => {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prepId, nodeId, attemptId, action: "progress", lessonFormat: 3 }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; payload?: Payload };
        if (!stopped && res.ok && data.payload) {
          if (data.payload.generationFailed) {
            setPayload({ ...data.payload, type: "quiz", questions: [], building: false, generationFailed: true });
            setGenerationError("Hazırlanıyor. Yeniden dene.");
            setStage("setup");
            return;
          }
          let building = data.payload.building === true;
          setPayload((current) => {
            const incoming = data.payload!;
            const next =
              incoming.type === "quiz" && current.type === "quiz"
                ? {
                    ...incoming,
                    questions: mergeStreamedQuestions(current.questions ?? [], incoming.questions ?? []),
                  }
                : incoming;
            building = next.building === true;
            const seen = JSON.stringify(next);
            if (seen === last) return current;
            last = seen;
            return next;
          });
          if (!building) return;
        }
      } catch {
        // Bağlantı anlık koptu: bir sonraki turda yeniden sorulur.
      }
      if (!stopped) timer = setTimeout(poll, LESSON_PROGRESS_POLL_MS);
    };
    timer = setTimeout(poll, LESSON_PROGRESS_POLL_MS);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [quizBuilding, attemptId, prepId, nodeId, endpoint]);
  const cardIndex = cardRepeat ? (cardRepeat.list[cardRepeat.pos] ?? index) : index;
  const cardsPlaying = stage === "play" && payload.type === "cards" && !cardOffer;
  const coachItem =
    payload.type === "quiz"
      ? questions[index]?.text
      : payload.type === "true_false"
        ? items[index]?.text
        : payload.type === "cards"
          ? cards[cardIndex]?.front
          : payload.type === "oral"
            ? questions[index]?.prompt
            : payload.type === "lesson"
              ? payload.title
              : null;
  const cinematicLesson =
    stage === "play" && payload.type === "lesson" && Boolean(structuredLesson);
  const podcastCheck =
    payload.type === "podcast" && Array.isArray(payload.check)
      ? payload.check.filter((question) => typeof question?.text === "string" && Array.isArray(question.options))
      : [];
  // Dinleme kontrolü testteki gibi oturum çubuğuyla (tek çıkış ×) açılır; oynatıcı kendi çıkışını taşır.
  const cinematicPodcast =
    stage === "play" &&
    payload.type === "podcast" &&
    !podcastCheckOpen &&
    normalizeChapters(chapters).length > 0;
  const cinematicLoading = stage === "setup" && loading && kind !== "readiness";
  const oralRows: OralTopicRow[] = oralTopics.length
    ? oralTopics
    : topicLabel
      ? [{ id: "current", label: topicLabel, pct: 0 }]
      : [{ id: "current", label: prepTitle, pct: 0 }];
  const selectedOralLabels = oralRows
    .filter((topic) => oralSelected.includes(topic.id))
    .map((topic) => topic.label);
  // "Tüm sınav" seçildiyse başlık düğümün konusu değil (Paket I #8): sorular bütün konulardan gelirken sonuç
  // "Diziler" yazıyordu.
  const oralTopicLabel = oralSelected.includes(ORAL_ALL_TOPICS)
    ? ALL_TOPICS_LABEL
    : selectedOralLabels.join(", ") || topicLabel || prepTitle;
  const oralVoiceLabel = oralVoiceTopicLabel(
    isOral ? selectedOralLabels : [topicLabel ?? prepTitle],
    topicLabel || prepTitle,
  );
  const oralReviewItems = oralReport?.items?.length
    ? oralReport.items.map((item) => oralReviewItemFromGrade(item))
    : payload.type === "oral"
      ? reviewItemsFromQuestions(questions, answers)
      : reviewItemsFromTranscript(oralTranscript);
  const oralFraction = oralReport?.items?.length ? oralScoreFraction(oralReport) : null;
  const oralPct =
    oralReport?.pct ??
    (payload.type === "oral"
      ? oralWrittenPercent(score.score, score.total)
      : oralVoicePercent(oralTranscript));
  // Sonuç beklenirken de tek çıkış × görünür (sözlü kurulum ekranları kendi çıkışını taşır).
  const oralOwnsChrome =
    isOral && stage !== "restoring" && stage !== "grading" && !(stage === "play" && payload.type === "oral");
  /** × özetinin sayıları: kaç cevap sunucuda, kaçı yalnız bu cihazda (taslakta). */
  const exitSummary = exitPrompt ? answerSaveSummary(answersRef.current, savedAnswersRef.current) : null;
  // Boşluk tuşu kartı çevirir (kıyas ürünü). Odak bir düğmedeyse tarayıcı zaten
  // o düğmeye basıyor; ikinci kez çevirmeyelim.
  useEffect(() => {
    if (!cardsPlaying) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== " " || event.repeat) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("button, a, input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      setFlipped((value) => !value);
      setRevealedCard(cardIndex);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cardsPlaying, cardIndex]);

  // Podcast puanlanmaz (19 Ekim 2026, canlı): soru yokken sonuç "Doğru cevaplar 1/1 · Doğruluk %100"
  // diyordu. Dinleme kontrolü cevaplandıysa (20 Ekim 2026) "2/3" gösterilir; atlandıysa yine puansız.
  // Sonuç sayfasıyla aynı kural (`unscoredResult`).
  const unscored = unscoredResult(kind, score.total);
  const heroScore = payload.type === "cards" && cardSummary ? cardSummary.known : score.score;
  const heroTotal = payload.type === "cards" && cardSummary ? cardSummary.total : score.total;

  // Mobil uygulama (26 Kasım 2026): puanlı etkinlik %80 ve üstüyle bitince mağaza değerlendirmesinin şartı sayılır
  // (`native-review.ts`; pencereyi mağaza açar, web'de hiçbir şey yapmaz). Deneme başına bir kez.
  const reviewNotedRef = useRef<string | null>(null);
  // 4 Aralık 2026: biten ders de sayılır (ikinci dersten sonra).
  useEffect(() => {
    if (stage !== "result" || isTimedExam) return;
    const key = attemptId ?? "node";
    if (reviewNotedRef.current === key) return;
    if (kind === "lesson") {
      reviewNotedRef.current = key;
      void noteLearningWin("lesson");
      return;
    }
    if (unscored || !isReviewWin(heroScore, heroTotal)) return;
    reviewNotedRef.current = key;
    void noteLearningWin("score");
  }, [stage, unscored, isTimedExam, attemptId, heroScore, heroTotal, kind]);
  const showCoach =
    stage === "play" &&
    Boolean(coachItem) &&
    !isTimedExam &&
    payload.type !== "voice" &&
    payload.type !== "podcast" &&
    !cinematicLesson;
  /** Eğitmenin baktığı soru (kartlarda tekrar sırası) ve o sorunun konuşması var mı (düğmedeki etkinlik noktası). */
  const coachQuestion = payload.type === "cards" ? cardIndex : index;
  const coachHasThread = tutorMessages.some(
    (message) => message.role !== "marker" && (typeof message.q === "number" ? message.q : 0) === coachQuestion,
  );
  // Eğitmen bu aşamada yoksa (sonuç ekranı, süreli deneme) çekmece kapanır.
  useEffect(() => {
    if (!showCoach) setCoachOpen(false);
  }, [showCoach]);

  /**
   * Eğitmen cevap verdi: soru henüz kilitlenmediyse bu soru ipuçlu sayılır (20 Ekim 2026). Testte
   * kilit "Kontrol et", doğru/yanlışta seçim; sözlüde cevap ilerleyince sonraki soruya geçilir.
   * Cevaptan sonraki açıklama ipucu değil.
   */
  function markHint() {
    if (payload.type !== "quiz" && payload.type !== "true_false" && payload.type !== "oral") return;
    const key = String(index);
    const locked =
      payload.type === "quiz"
        ? revealedRef.current.has(key)
        : payload.type === "true_false"
          ? answersRef.current[key] !== undefined
          : false;
    if (locked) return;
    hintsUsedRef.current = { ...hintsUsedRef.current, [key]: true };
  }

  /** Ders içi tek soru sunucuda notlanır (`action: "grade-check"`); cevap anahtarı istemciye notlanmadan gitmez. */
  async function gradeLessonCheck(sectionIndex: number, answer: LessonCheckAnswer, variant: CheckGradeVariant = "primary") {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prepId,
        nodeId,
        attemptId,
        action: "grade-check",
        generationId: generationId ?? undefined,
        sectionIndex,
        variant,
        checkAnswer: answer,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as GradeCheckResult & {
      ok?: boolean;
      error?: string;
    };
    if (!res.ok || data?.ok !== true || typeof data.correct !== "boolean") {
      throw new Error(data?.error ?? "grade_failed");
    }
    return data;
  }

  /**
   * Ders adımını farklı anlat (10 Kasım 2026): ders içi yardım ucu. Hata öğrenciye kısa bir cümleyle döner;
   * ders akışı etkilenmez. Faz 4: ücretsiz hesapta toplam 10 deneme; rozet "Ücretsiz deneme: X/10" sunucunun
   * sayacından (`freeTrial`) okunur, abonede rozet yok.
   */
  const [reexplainTrial, setReexplainTrial] = useState<{ used: number; limit: number } | null>(null);
  const lessonOnScreen = stage === "play" && payload.type === "lesson";
  useEffect(() => {
    if (!lessonOnScreen) return;
    let stopped = false;
    void fetch("/api/learning/exam-prep/reexplain", { method: "GET" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { freeTrial?: { used: number; limit: number } | null } | null) => {
        if (!stopped && data) setReexplainTrial(data.freeTrial ?? null);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [lessonOnScreen]);

  async function reexplainStep(input: { heading: string; text: string; previous: string[] }): Promise<{ reply: string } | { error: string }> {
    try {
      const res = await fetch("/api/learning/exam-prep/reexplain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId, nodeId, heading: input.heading, text: input.text, previous: input.previous.slice(-4) }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
        freeTrial?: { used: number; limit: number } | null;
      };
      if (data && "freeTrial" in data) setReexplainTrial(data.freeTrial ?? null);
      if (res.status === 402) {
        if (data.error === "free_reexplain_limit") return { error: freeLimitReachedLine("reexplain") };
        return { error: "Bu iş için hakkın yetmiyor." };
      }
      if (res.status === 429) return { error: "Biraz hızlı gittik; birkaç saniye sonra tekrar dene." };
      if (!res.ok || !data.reply) return { error: "Bu sefer anlatılamadı. Tekrar dene." };
      return { reply: data.reply };
    } catch {
      return { error: "Şu an ulaşılamadı. İnternetini kontrol edip tekrar dene." };
    }
  }
  const reexplainBadge = reexplainTrial ? freeReexplainBadge(reexplainTrial.used) : null;

  // Sözlü sıradaki soru henüz yazılmadıysa (t260u): kayıttan yoklanır; 90 sn'de gelmezse sınav eldeki
  // sorularla biter (öğrenci takılmaz).
  const oralWaiting =
    stage === "play" && payload.type === "oral" && !questions[index] && (oralPendingTarget(payload) ?? 0) > index;
  useEffect(() => {
    if (!oralWaiting || !attemptId) return;
    let stopped = false;
    const startedAt = Date.now();
    void (async () => {
      while (!stopped && Date.now() - startedAt < 90_000) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (stopped) return;
        const res = await fetch(endpoint, jsonPost({ prepId, nodeId, attemptId, action: "progress" })).catch(() => null);
        const data = (res && res.ok ? await res.json().catch(() => ({})) : {}) as { payload?: Payload };
        if (data.payload && oralPendingTarget(data.payload as Record<string, unknown>) === null) {
          if (!stopped) setPayload(data.payload);
          return;
        }
      }
      if (!stopped) void finish({ ...answersRef.current });
    })();
    return () => {
      stopped = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oralWaiting, attemptId]);

  /**
   * Podcast bitti. Kontrol varsa önce sorular (atlanabilir), sonra tamamlama (20 Ekim 2026). Kontrol yayımdan sonra
   * yazıldıysa (30 Ekim 2026, `checkPending`) kayıttan yoklanır; gelmezse podcast kontrolsüz biter.
   */
  function finishPodcast() {
    if (podcastCheck.length) return setPodcastCheckOpen(true);
    if (!podcastCheckPending(payload) || !attemptId) return void finish();
    setLoading(true);
    void awaitPodcastCheck(async () => {
      const res = await fetch(endpoint, jsonPost({ prepId, nodeId, attemptId, action: "progress", lessonFormat: 3 }));
      const data = (await res.json().catch(() => ({}))) as { payload?: Payload };
      return res.ok && data.payload ? data.payload : null;
    }).then((ready) => {
      setLoading(false);
      if (!ready) return void finish();
      setPayload(ready);
      setPodcastCheckOpen(true);
    });
  }

  return {
    preview,
    practice,
    gradeLessonCheck,
    reexplainStep,
    reexplainBadge,
    regenerateHref,
    beginRegenerate,
    regeneratePending,
    previousSets,
    restudyNextHref,
    finishPodcast,
    prepId,
    nodeId,
    kind,
    prepTitle,
    topicId,
    todayMood,
    reviewSaved,
    startedBefore,
    rewriteHref,
    rewriteLesson: rewriteMode,
    beginRewrite,
    autoOpening,
    backgroundWait,
    backgroundFailed,
    setBackgroundFailed,
    initialLessonPreview,
    instantLesson,
    rewritePending,
    setRewritePending,
    resumeEnabled,
    sourceName,
    language,
    sources,
    unitTitle,
    activityMinutes,
    router,
    topicLabel,
    gateCopy,
    meta,
    isOral,
    signalStage,
    stage,
    restoringVisible,
    setStage,
    familiarity,
    setFamiliarity,
    mood,
    setMood,
    difficulty,
    setDifficulty,
    podcastLength,
    setPodcastLength,
    voiceLocked,
    voiceMode,
    setVoiceMode,
    oralSelected,
    setOralSelected,
    oralMoodId,
    setOralMoodId,
    oralLength,
    setOralLength,
    oralReport,
    setOralReport,
    oralPreflight,
    setOralPreflight,
    setOralTranscript,
    oralReviewIndex,
    setOralReviewIndex,
    oralReviewTab,
    setOralReviewTab,
    loading,
    setLoading,
    generationError,
    queueNote,
    generationFailure,
    paywall,
    setPaywall,
    paywallGate,
    setPaywallGate,
    payload,
    setPayload,
    attemptId,
    generationId,
    index,
    setIndex,
    tutorMessages,
    setTutorMessages,
    answers,
    setAnswers,
    flipped,
    setFlipped,
    revealedCard,
    setRevealedCard,
    cardOffer,
    setCardOffer,
    cardRepeat,
    setCardRepeat,
    cardSummary,
    setCardSummary,
    score,
    setScore,
    starsEarned,
    spentMinutes,
    oralGrade,
    writtenReview,
    setWrittenReview,
    nextHref,
    // İlk sonuçta bitiş yanıtı, sunucu yenilenince güncel yol geçerli.
    readyLessonId: props.nodeDone ? props.readyLessonId : readyLessonId,
    levelHint,
    topicGain,
    pathChange,
    reviewScheduled,
    gainOpen,
    setGainOpen,
    feedback,
    setFeedback,
    feedbackLoading,
    tfRevealed,
    setTfRevealed,
    pickTrueFalse,
    answerCheckError,
    podcastLoading,
    podcastCheckOpen,
    setPodcastCheckOpen,
    lessonPodcast,
    setLessonPodcast,
    lessonPodcastStatusId,
    lessonPodcastAudioReady,
    setLessonPodcastAudioReady,
    revealedRef,
    restoredLocksRef,
    lockAnswer,
    saveCursorRef,
    resumeFailed,
    retryResume: () => {
      openedForRef.current = null;
      setResumeFailed(false);
      setResumeRetry((value) => value + 1);
    },
    unsavedCount,
    pendingSaves,
    saveError,
    saveConflict,
    draftRestored,
    setExitPrompt,
    gradingLate,
    answersRef,
    isTimedExam,
    timeLeft,
    persistAnswers,
    formatTimer,
    start,
    finish,
    retryGradingNow,
    requestExit,
    updateAnswer,
    finishCards,
    rateCard,
    loadLessonPodcast,
    loadFeedback,
    questions,
    items,
    cards,
    chapters,
    structuredLesson,
    lessonRevisitItems,
    setLessonRevisitItems,
    lessonBuilding,
    quizBuilding,
    cardIndex,
    cardsPlaying,
    coachItem,
    cinematicLesson,
    podcastCheck,
    cinematicPodcast,
    cinematicLoading,
    oralRows,
    oralTopicLabel,
    oralVoiceLabel,
    oralReviewItems,
    oralFraction,
    oralPct,
    oralOwnsChrome,
    exitSummary,
    unscored,
    heroScore,
    heroTotal,
    showCoach,
    coachOpen,
    setCoachOpen,
    coachQuestion,
    coachHasThread,
    markHint,
  };
}

/** Ekran bileşenlerinin okuduğu oturum durumu ve işlemleri. */
export const RESTORING_SCREEN_DELAY_MS = 300;

export type NodeLifecycle = ReturnType<typeof useNodeLifecycle>;

/**
 * İstemci tarafı açılış süresi (3 Kasım 2026): tıklama → ilk ekranın boyanması (çift rAF). Retry zincirinde ilk tıklamadan
 * ölçülür; sessiz, ders etkilenmez.
 */
function reportClickToScreen(kind: string, clickedAt: number, requestStartedAt: number, review: boolean): void {
  const requestMs = Math.round(performance.now() - requestStartedAt);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const clickToScreenMs = Math.round(performance.now() - clickedAt);
      void fetch("/api/learning/lesson-timing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({ kind, clickToScreenMs, requestMs, savedReopen: review }),
      }).catch(() => undefined);
    }),
  );
}

/**
 * Düğüm açılış süresi (3 Kasım 2026): yoldaki son tıklama (`node-open-click`) → kayıtlı ders/testin ilk ekranı (çift
 * rAF). Tıklama kaydı yoksa sayfa yüklemesinin başı (tam yükleme). lesson_timings: kind 'node_lesson' / 'node_quiz' …,
 * path 'client', meta.route 'node_open'. Sessiz; ders etkilenmez.
 */
function reportNodeOpen(kind: string, serverRenderMs: number | null, ssrResume: boolean): void {
  const click = takeNodeClick();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const nowEpoch = Date.now();
      const clickToScreenMs = Math.round(click !== null ? nowEpoch - click : performance.now());
      if (!(clickToScreenMs >= 0 && clickToScreenMs < 120_000)) return;
      void fetch("/api/learning/lesson-timing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          kind: `node_${kind}`.slice(0, 32),
          clickToScreenMs,
          requestMs: serverRenderMs ?? undefined,
          route: "node_open",
          fromClick: click !== null,
          ssrResume,
        }),
      }).catch(() => undefined);
    }),
  );
}
