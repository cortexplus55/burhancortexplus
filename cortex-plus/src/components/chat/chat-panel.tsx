"use client";

import { useLessonReturn } from "./use-lesson-return";
import { OfflineReview } from "@/components/chat/offline-review";

import { studioScreen } from "@/lib/studio-screen";
import { duringChat, INCOMPLETE_REPLY, readChatReply } from "@/lib/chat/read-chat-reply";
import { dropSourceLabels } from "@/lib/ai/chat-answer-settle";
import { ONE_MOVE_MAX_CHIPS } from "@/lib/ai/teacher-v2";
import { useCallback, useContext, useRef, useState, useEffect, useSyncExternalStore, type ComponentProps } from "react";
import { createPortal, flushSync } from "react-dom";
import { useLearningTimer } from "@/components/learning/use-learning-timer";
import { isProblemQuestion, solvedLabel } from "@/lib/learning/solved-card";
import {
  PREFS_EVENT,
  prefsFromProfile,
  readLearningPrefs,
  writeLearningPrefs,
} from "@/lib/client/learning-prefs-store";
import { DEFAULT_DAILY_GOAL } from "@/lib/student/learning-prefs";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { CreditGate } from "@/components/paywall/credit-gate";
import { CortexMark } from "@/components/brand/cortex-mark";

import {
  ArrowLeft,
  ArrowUp,
  AudioLines,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  EllipsisVertical,
  ImageIcon,
  LayoutGrid,
  Loader2,
  Mic,
  Paperclip,
  PenLine,
  Plus,
  Send,
  Zap,
  Lightbulb,
  Smile,
  SlidersHorizontal,
  Brush,
  Square,
  Atom,
  Sparkles,
  Presentation,
  X,
} from "lucide-react";
import { PeriyodikTablo } from "@/components/lab/tools/periyodik-tablo";
import { CHAT_MOOD_KEY, displayUserText, istanbulDay, todayMoodFrom } from "@/lib/chat/chat-display";
import { DEFAULT_MOOD, MOOD_OPTIONS, type Mood } from "@/lib/learning/session-signals";
import { cn } from "@/lib/utils";
import { createRecognizer, speakTurkish, stopSpeech } from "@/lib/learning/studio-speech";
import { EXAM_QUICK_COMMANDS } from "@/lib/learning/exam-chat-chrome";
import {
  isRecordingSupported,
  mergeTranscript,
  startRecording,
  transcribe,
  type Recorder,
} from "@/lib/learning/voice-recorder";
import { SHARE_DRAFT_EVENT } from "@/lib/platform/native-share-inbox";
import { subscribeComposerAttach } from "@/lib/student/composer-bridge";
import { StartHub } from "@/components/parity/start-hub";
import { SubjectModal } from "@/components/parity/subject-modal";
import { UploadModal } from "@/components/parity/upload-modal";
import { MathKeyboard } from "@/components/parity/math-keyboard";
import { takeQuestion } from "@/lib/solve/solve-handoff";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { HOME_SEND_EVENT, HOME_START_EVENT, HOME_VOICE_EVENT, TUTOR_HISTORY_EVENT, type HomeSendDetail, type TutorHistoryDetail } from "@/lib/ui/home-events";
import { MessageActions, type Rating } from "@/components/chat/message-actions";
import { AiNotice } from "@/components/legal/ai-notice";
import { TutorReplyView } from "@/components/chat/tutor-reply-view";
import {
  HomeSelectionContext,
  useSelectCockpitPrep,
  useSelectedCockpitPrepId,
  useSelectedCockpitPrepTitle,
} from "@/components/parity/home-selection";
import { TeacherContextStrip } from "@/components/mobile/teacher-context-strip";
import { resolveContextPrepId, resolveVoiceSource, teacherContextOptions } from "@/lib/mobile/teacher-context";
import { BOARD_COPY, boardHref } from "@/lib/board/copy";
import { primeBoardAudio } from "@/lib/board/audio-loader";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { SourceModePill } from "@/components/chat/source-mode-pill";
import { TutorModeSwitcher } from "@/components/chat/tutor-mode-switcher";
import { TeacherDossierPanel } from "@/components/chat/teacher-dossier-panel";
import { TeacherV3Bar } from "@/components/chat/teacher-v3/teacher-v3-bar";
import { TeacherV3Composer } from "@/components/chat/teacher-v3/teacher-v3-composer";
import { TeacherV3Recap } from "@/components/chat/teacher-v3/teacher-v3-recap";
import { TeacherV3Status } from "@/components/chat/teacher-v3/teacher-v3-thinking";
import { TeacherV3Welcome } from "@/components/chat/teacher-v3/teacher-v3-welcome";
// Sesli öğretmenin çubuğu ve tahta kartı tembel (4 Aralık 2026, ilk açılış ağırlığı): sayfa açıldıktan sonra boşta.
import { loadRealtimeParts, preloadRealtimeParts, useRealtimeParts } from "@/components/chat/realtime/realtime-lazy";
import { TeacherDeck } from "@/components/chat/realtime/teacher-deck";
import { useTeacherDeck } from "@/lib/tutor/use-teacher-deck";
import { asksForPdfDeck, deckIssue, declinesStudyOffer, explanationDeckMessage, readPodcastCommand, resolveDeckTopic, SIMPLIFY_LAST_STEP, pdfDeckQuestion, readDeckCommand, readPdfDeckCommand, unclearDeckRequest, unclearPodcastRequest } from "@/lib/tutor/deck-intent";
import type { DeckRequest } from "@/lib/tutor/deck-types";
import { PodcastOffer, usePodcastSession } from "./realtime/podcast-offer";
import { VoiceDeckOffer } from "./realtime/voice-deck-offer";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { subscribeCredits, getCreditState } from "@/lib/credits/wallet-store";
import { asksForExplanation } from "@/lib/tutor/realtime/live-board";
import { VoiceRecapChips } from "@/components/chat/realtime/voice-recap-chips";
import {
  appendBoardCard,
  applyTranscriptUpdate,
  liveEntriesToMessages,
  type LiveEntry,
} from "@/lib/tutor/realtime/live-entries";
import type { RealtimeEndResult } from "@/lib/tutor/realtime/use-realtime-tutor";
import { useVoiceGiftEligible } from "@/lib/tutor/realtime/voice-gift-client";
import { VOICE_GIFT_BADGE } from "@/lib/tutor/realtime/voice-gift-rules";
import { playTutorVoice, primeTutorVoice, stopTutorVoice, type TutorVoiceProblem } from "@/lib/teacher/tutor-voice";
import { splitFinalQuestion } from "@/lib/learning/question-bubble";
import {
  DEFAULT_TUTOR_STYLE,
  TEACH_MODE_SUMMARY,
  TEACH_MODE_TUTOR,
  isTeachModeV2,
  parseTutorStyle,
  type TeachModeV2,
  type TutorStyle,
} from "@/lib/learning/tutor-style";
import { PdfSource } from "./pdf-source";
import { pdfSourceLabel } from "@/lib/teacher/pdf-intro";
import { v3PlainText } from "@/lib/teacher/v3-reply";
import { lessonRecapItems } from "@/lib/teacher/lesson-recap";
import { AUTO_SPEAK_GATE_NAME, readAutoSpeak, writeAutoSpeak } from "@/lib/teacher/auto-speak";
import type { ResumeOffer } from "@/lib/teacher/welcome";
import { CHAT_UPLOAD_ACCEPT } from "@/lib/documents/upload-accept";
import { freeLimitReachedLine, type FreeMeter } from "@/lib/billing/free-meters";
import { beyondFreeMessage } from "@/lib/billing/free-reach";
import type { ActionCode } from "@/lib/env";
import { SolutionView } from "@/components/learning/question-solver";
import {
  confirmSolveBatch,
  detectSolveQuestions,
  releaseSolveBatch,
  requestSolve,
  SOLVE_STAGE_LABEL,
  solvePhaseAfter,
  type SolveDetectResult,
  type SolveDone,
  type SolvePhase,
} from "@/lib/solve/solve-client";
import { solutionMarkdown } from "@/lib/solve/solution-markdown";
import { maskStreamingMarkdown } from "@/lib/chat/stream-markdown-mask";
import { useScreenAwake } from "@/lib/documents/use-universal-upload";
import { useOpenFromRefusal, useQuotaNotice } from "@/components/entitlements/entitlement-ui";
import { MessageQuota } from "@/components/entitlements/message-quota";
import { Gate } from "@/components/entitlements/gate";
import { gateFromRefusal } from "@/lib/entitlements/gate";
import { useAutoGrow } from "@/lib/ui/use-auto-grow";
import { createSendLock } from "@/lib/ui/send-lock";
import "@/styles/parity-sor.css";
import "@/styles/parity-shell.css";
import "@/styles/teacher-v2-sohbet.css";
import "@/styles/teacher-v3.css";
import { DailyMoodBubble } from "@/components/companion/daily-mood-bubble";
import { DAILY_MOOD_EVENT, parseDailyMood, storedFromDailyMood, type DailyMood } from "@/lib/companion/daily-mood";
import { rememberDailyMood } from "@/lib/companion/daily-mood-store";
import { V3SequenceOffer } from "@/components/chat/teacher-v3/teacher-v3-cards";
import { onLessonPrivacy, onVoiceErase } from "@/lib/auth/lesson-privacy";
import { TeacherV3Messages, type V3LocalCard } from "@/components/chat/teacher-v3/teacher-v3-messages";
import { TeacherFace, TeacherIdentity } from "@/components/chat/teacher-v3/teacher-face";
import { englishOpening, lessonRecommendation } from "@/lib/teacher/lesson-recommendation";
import { teacherCharacter, type TeacherCharacterId } from "@/lib/teacher/characters";
import { V3_COMPOSER_PLACEHOLDER } from "@/components/chat/teacher-v3/teacher-v3-composer";
import type { PlusMenuActions } from "@/components/chat/teacher-v3/teacher-v3-plus";
import { AttachmentLessonDialog } from "./attachment-lesson-dialog";
import type { PdfAttachment } from "@/components/parity/general-pdf-upload";
import { GENERAL_PDF_PROMPT, noExamRequested, lessonPathAction, lessonPathCardText, lessonPathRequested } from "@/lib/teacher/lesson-path";
import {
  looksLikeQuestionSet,
  namedQuestionNumber,
  questionNote,
  remainingQuestionNumbers,
  sequenceLabel,
  sequenceOfferLine,
  sequentialSolveRequested,
  splitNumberedQuestions,
} from "@/lib/solve/multi-question";

/**
 * İsteğin anlatım alanı (`tutorStyle`): bayrak kapalıyken ya da hazırlık sohbetinde bugünkü üç stil. Bayrak açıkken ana
 * sohbette hep "Adım Adım Öğret" (öğretmen v3, 21 Kasım 2026: seçici yok, profil ne olursa olsun).
 */
type TeachStyle = TutorStyle | TeachModeV2;

type Message = {
  voiceHistory?: boolean;
  teacherId?: TeacherCharacterId;
  pdfSource?: string;
  role: "user" | "assistant";
  content: string;
  isError?: boolean;
  // Yeniden denemede içerik, kapsam ve işlem kimliği aynı kalmalı.
  deckRequest?: DeckRequest;
  /** Kaydedilmiş yanıtın satır kimliği; oylama bunsuz yapılamıyor. */
  id?: string;
  rating?: Rating;
  /** Bu oturumda gelen hesap cevabının süresi; "Problem N saniyede çözüldü". */
  solvedMs?: number;
  /** Fotoğraftan çözüm (23 Ekim 2026): kart olarak çizilir; `content` sohbete kaydedilen metin. */
  solve?: SolveDone;
  solveKey?: string;
  /** Faz 11 (teacher.v2): çözülen fotoğrafın önizlemesi; çözüm kontrolü kartının küçük resmi. */
  solveImage?: string;
  /**
   * Öğretmenin ilk sözü (8 Kasım 2026): "Başla"ya basınca model çağrısı olmadan yazılan karşılama. Kaydedilmez,
   * oylanmaz, devam önerisi çıkarmaz; öğrenci yazınca asıl sohbet başlar.
   */
  local?: boolean;
  /** Öğretmen v3: bu oturumda akan yanıt (kelime kelime açılır). Kayıtlı mesajda yok. */
  streamed?: boolean;
  /** Öğretmen v3: gönderimden ilk parçaya geçen gerçek süre (ekranda gösterilmez; yalnız bu oturumda). */
  thoughtMs?: number;
  /** Çok sorulu sayfada çözüm kartının sırası ("Soru 2/3 · 2. soru"; 30 Kasım 2026). */
  solveLabel?: string;
  /** Yalnız ekranda duran kart (kaydedilmez, modele gitmez): ders yolu onayı ya da çok sorulu sayfa teklifi. */
  card?: LocalCard;
};

/** Soru çözücüye giden kaynak: bilgisayardan seçilen dosya ya da telefondan gelen belge. */
type SolveSource = File | { documentId: string; fileName: string };

type LocalCard = V3LocalCard;

/** Çok sorulu sayfanın sırası (istemcide, ekran kapanınca biter). */
type SequenceState = {
  total: number;
  solved: number;
  queue: { n: string; text?: string }[];
  source: SolveSource | null;
  textMode: boolean;
};

/** Toplu onayın kimliği ve sorunun numarası: kredisi onayda düştü, çözücü yeniden kesmez. */
type SolveBatchRef = { batchId: string; question: string };

/** Soru PDF'inin okunmasını en çok bu kadar bekleriz; sonra belge sohbete gider. */
const DOCUMENT_QUESTIONS_WAIT_MS = 90_000;
/** "Özetle ve test et" niyetinin mesajı (öğrenci bir şey yazdıysa onunki gider). */
const SUMMARIZE_AND_QUIZ_PROMPT = "Bu dosyayı kısaca özetle, sonra beni 3 soruluk mini bir testle yokla.";
/** "+" menüsündeki anlatım tarzının bu tarayıcıdaki kaydı. */
const TEACH_MODE_STORAGE_KEY = "cp:ogretmen:anlatim";
/** Sohbetin sonuna bu kadar yakınken (px) yeni söz gelince ekran kendiliğinden sona iner; uzaklaşınca durur. */
export const AUTO_SCROLL_THRESHOLD_PX = 80;
/** Öğretmen v3'te sona dönüş düğmesinin adı (canlı sesli derste ve yazılı yanıt akarken). */
export const JUMP_TO_END_LABEL = "En alta in";

function isImageName(name: string): boolean {
  return /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(name);
}

function SorTypingDots({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2">
      {label ? (
        <span className="text-xs text-[var(--cs-muted)]">{label}</span>
      ) : null}
      <div className="cs-sor-typing" role="status" aria-label={label ?? "Yanıt hazırlanıyor"}>
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

/**
 * Hata balonunda öğrenciye ne yazılacağı. Sunucudan gelen kısa Türkçe
 * mesajlar (ör. "Belgene şu an erişilemiyor.") aynen geçer; teknik görünen
 * ("fetch failed", "Unexpected token", kod adı) her şey tek dost cümleye
 * düşer. Ham 500 metni ekrana çıkmıyor.
 */
const FRIENDLY_ERROR = "Yanıt alınamadı. Bağlantını kontrol edip tekrar dene.";

function assistantErrorContent(error: unknown) {
  if (!(error instanceof Error) || !error.message) return FRIENDLY_ERROR;
  const text = error.message.trim();
  const technical =
    /(fetch|failed|error|exception|econn|timeout|token|undefined|null|status|_|\{|\})/i.test(text) ||
    !/[ .]/.test(text) ||
    text.length > 160;
  return technical ? FRIENDLY_ERROR : text;
}

async function refreshChatStreak() {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch("/api/streak", { signal: controller.signal });
    if (!response.ok) return;
    const payload = await response.json();
    if (typeof payload.streak === "number") localStorage.setItem("cortex-streak-days", String(payload.streak));
  } catch {
    // Bağlantı veya depolama sorunu varsa daha önce kaydedilen değer korunur.
  } finally {
    window.clearTimeout(timer);
  }
}

function plainForSpeech(content: string) {
  return content
    .replace(/```[\s\S]*?```/g, " ")
    // Kutu simgeleri ve kilit bilgi işareti sesli okunmaz (8 Kasım 2026).
    .replace(/📌|⚠️?|💡|🧠|✅|🤔/gu, " ")
    .replace(/==/g, "")
    .replace(/[*_`#>|[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Sohbetteki kredi kapısı, 402'nin koduna göre (24 Ekim 2026). Ücretsiz hesapta mesaj ve fotoğraf ayrı
 * sayaç: fotoğraf hakkı dolunca kapı "sohbet mesajı hakkın bitti" diyordu, mesaj hakkı dururken.
 */
export function chatGateProps(
  code: string | null,
  isPremium: boolean,
  /** Kredi isteyen işin adı (öğretmen v3: "Yanıtları sesli okuma"); verilmezse "Bu iş". */
  workName?: string | null,
): { message: string; meter?: FreeMeter; action?: ActionCode; beyondFreeDaily?: boolean } {
  if (isPremium) return { message: "Kullanım hakkın doldu. Çalışman kayıtlı kalır." };
  if (code === "free_photo_limit") {
    return { message: freeLimitReachedLine("photo"), meter: "photo", action: "IMAGE_SOLUTION" };
  }
  // Merkezi Kredi (3 Aralık 2026): adı verilen iş kredi istiyor (paket kilidi yok); beklemek çözmez, geri sayım yok.
  // Eski sekmenin "premium_required"ı da aynı cümle.
  if (code === "premium_required" || ((code === "INSUFFICIENT_CREDITS" || code === "insufficient_credits") && workName)) {
    return { message: beyondFreeMessage(workName || "Bu iş"), beyondFreeDaily: true };
  }
  return { message: freeLimitReachedLine("chat"), meter: "chat", action: "AI_CHAT_STANDARD" };
}

/** Sesli sohbet düğmesinin etiketi: ne olduğunu ve nasıl kapatılacağını söyler. */
export function voiceModeLabel(
  active: boolean,
  state: { talking: boolean; listening: boolean; loading: boolean; idle: string },
): string {
  if (!active) return state.idle;
  if (state.talking) return "Konuşuyor · Bitir";
  if (state.listening) return "Dinliyor · Bitir";
  if (state.loading) return "Düşünüyor · Bitir";
  return "Bitir";
}

function DrawSquiggle({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M4 15c1.8-5 3.2 4.5 5.2-.2 1.6-3.8 3 4.8 5 .4 1.4-3 2.2-4.2 5.6-.8" />
    </svg>
  );
}

const quickActions = [
  { id: "hint", label: "İpucu ver", prompt: "Bana çözümü söylemeden bir ipucu ver." },
  { id: "simpler", label: "Daha basit anlat", prompt: "Aynı konuyu daha basit anlat." },
  { id: "steps", label: "Adım adım çöz", prompt: "Adım adım, her adımı gerekçelendirerek çöz." },
  { id: "similar", label: "Benzer örnek", prompt: "Aynı mantıkta benzer bir örnek soru üret ve çöz." },
  { id: "quiz", label: "Beni test et", prompt: "Bu konudan bana 3 soru sor ve yanıtlarımı bekle." },
  { id: "summary", label: "Kısa özet", prompt: "Konuşmanın kısa bir özetini çıkar." },
  { id: "advanced", label: "Gelişmiş analiz", prompt: "Bu konuyu ileri düzeyde ayrıntılı analiz et.", advanced: true },
];

/**
 * Yanıt sonrası devam önerileri.
 *
 * Referans ürün bunları yapay zekâya ürettiriyor; biz sabit tutuyoruz çünkü üçü de her
 * konuda geçerli ve fazladan bir AI çağrısı (yani fazladan kredi) yakmıyor.
 */
/** Devam önerileri; simge ve renk (8 Kasım 2026, ürün sahibinin onayı): "Beni test et" belirgin. */
const FOLLOW_UPS = [
  { id: "simpler", icon: "🧩", label: "Daha basit anlat", prompt: "Aynı konuyu daha basit anlat." },
  { id: "similar", icon: "🔁", label: "Benzer örnek ver", prompt: "Aynı mantıkta benzer bir örnek soru üret ve çöz." },
  { id: "quiz", icon: "✅", label: "Beni test et", prompt: "Bu konudan bana 3 soru sor ve yanıtlarımı bekle." },
] as const;

const COMPOSER_MODES = [
  {
    id: "solution",
    label: "Çözüm",
    hint: "Eksiksiz adım adım çözüm",
    icon: Zap,
    prefix: "Bu soruyu eksiksiz adım adım çöz: ",
  },
  {
    id: "tips",
    label: "Öneriler",
    hint: "İpucu ve yönlendirme",
    icon: Lightbulb,
    prefix: "Çözümü vermeden ipucu ve öneriler sun: ",
  },
  {
    id: "today",
    label: "Bugün",
    hint: "Günlük hedefe uygun soru",
    icon: Smile,
    prefix: "Bugünkü öğrenme hedefime uygun bir soru öner: ",
  },
] as const;

const SUBJECTS = [
  "Matematik",
  "Fizik",
  "Kimya",
  "Biyoloji",
  "Türkçe",
  "İngilizce",
  "Tarih",
  "Coğrafya",
];

function ChatPanelSession({
  initialConversationId,
  initialVoiceLesson,
  initialDocumentId,
  initialDocumentTitle,
  initialDocumentsOnly = false,
  initialDocumentUnavailable = false,
  initialMessages = [],
  initialStudyPrompt = "",
  initialPdfIntro = false,
  hasDocuments,
  variant = "default",
  greetingLine,
  greetingSubline,
  audience = "student",
  startPrompt,
  startGreeting,
  startLabel = "Başla",
  generalUpload = false,
  heroFooter,
  heroLead,
  showEmptyStarter = true,
  composerMode = "full",
  placeholder,
  showSubjectPicker = true,
  showAttachments = true,
  returnPath = "/ogretmen",
  isPremium,
  tutorStyleLabel,
  initialTutorStyle,
  followUser = false,
  teacherV2 = false,
  teacherFace = false,
  teacherCharacterId = null,
  gradeLevel,
  prepTitle,
  quotaHint,
  starterPrompts,
  feedbackEnabled = false,
  prepId,
  examChrome = false,
  homeCockpit,
  homeTools,
  mobileHome,
  onLiveTalk,
  liveTalkSlot,
  studentFirstName,
  fallbackPrep,
  dailyMoodAskedToday,
  todayDailyMood,
}: {
  /**
   * Günlük ruh hali baloncuğu (30 Kasım 2026, ürün sahibinin kararı: günde yalnız bir kez, ilk girişte). Sunucu bugün
   * ruh hali kaydı gördüyse true; verilmezse (misafir, fikstür, sınav sohbeti) baloncuk hiç çizilmez.
   */
  dailyMoodAskedToday?: boolean;
  /** Sunucunun bugünkü ruh hali kaydı: profil panelindeki satır panel açılır açılmaz bunu gösterir (istek beklemez). */
  todayDailyMood?: DailyMood | null;
  /**
   * Öğretmen v3 (teacher.v2 ana sohbeti): canlı sesli mod. Verilirse yazma kapsülünde yazı boşken "Konuş" düğmesi
   * durur ve bunu çağırır; verilmezse "Konuş" hiç çizilmez.
   */
  onLiveTalk?: () => void;
  /** Öğretmen v3: verildiğinde yazma kapsülünün yerine çizilir (sesli oturum çubuğu). */
  liveTalkSlot?: React.ReactNode;
  /** Öğretmen v3 karşılamasının adı ("Selam {Ad}!"); yoksa "Selam!". */
  studentFirstName?: string | null;
  /** Ana ekranda seçili hazırlık yoksa karşılamanın hazırlığı (en son çalışılan; sayfada zaten okunan). */
  fallbackPrep?: { id: string; title: string } | null;
  /**
   * Ana ekran göstergesi (13 Kasım 2026, ürün sahibinin kararı: "/ogretmen beş parça"). Verilirse boş ekranda
   * selam, Başla ve kartlar yerine bu çizilir; yazma alanı ince çubuk olur, alana dokununca geniş kutu açılır.
   * Sohbet başlayınca bugünkü görünüm sürer.
   */
  homeCockpit?: React.ReactNode;
  /** İnce çubuktaki ok düğmesinin açtığı çalışma araçları tepsisi (bir bağlantıya basınca kapanır). */
  homeTools?: React.ReactNode;
  /**
   * Mobil ana ekran (10 Aralık 2026, PR-4B; yalnız uygulamada, sayfa sunucuda karar verir): boş ekranda selam, gösterge
   * ve kartlar yerine bu çizilir; yazma alanı gizlenir, "Öğretmenine sor" çubuğu öğretmenin ilk sözünü açar. Sohbet
   * başlayınca bugünkü görünüm sürer.
   */
  mobileHome?: React.ReactNode;
  initialConversationId?: string;
  initialVoiceLesson?: boolean;
  initialDocumentId?: string;
  initialDocumentTitle?: string;
  initialDocumentsOnly?: boolean;
  initialDocumentUnavailable?: boolean;
  initialMessages?: Message[];
  initialStudyPrompt?: string;
  initialPdfIntro?: boolean;
  hasDocuments: boolean;
  variant?: "default" | "parity";
  greetingLine?: string;
  greetingSubline?: string;
  audience?: "student" | "parent";
  startPrompt?: string;
  /** Verilirse "Başla" öğrenci adına mesaj göndermez; öğretmen bu cümleyle ilk sözü söyler (model çağrısı yok). */
  startGreeting?: string;
  startLabel?: string;
  generalUpload?: boolean | "teacher";
  /** Selam ve Başla düğmesinin altında (ana sayfada ilk hazırlık kartı). */
  heroFooter?: React.ReactNode;
  /**
   * Selamla Başla düğmesinin arasında (10 Kasım 2026: "Kaldığın yerden devam" kartı). Başla'nın altındayken telefonda
   * ilk ekranda hiç görünmüyor, dizüstünde yazma alanının arkasında kalıyordu; geri dönen öğrencinin asıl işi bu.
   */
  heroLead?: React.ReactNode;
  showEmptyStarter?: boolean;
  composerMode?: "full" | "minimal" | "parity";
  placeholder?: string;
  showSubjectPicker?: boolean;
  showAttachments?: boolean;
  returnPath?: string;
  chatCreditCost?: number | null;
  isPremium?: boolean;
  tutorStyleLabel?: string;
  /** Profildeki anlatım tarzı; yazı kutusunun üstündeki anahtar buradan başlar. */
  initialTutorStyle?: TutorStyle;
  /**
   * Faz 6A (`ui.v2.ogretmen` açıkken): akış sürerken yalnız yeni mesaj eklenince sona inilir; öğrenci yukarı
   * kaydırdıysa kaydırılmaz ve "Yeni mesaja git" hapı çıkar. Ekran okuyucu parça parça değil, yanıt bitince bir kez
   * duyar. Kapalıyken bugünkü davranış aynen.
   */
  followUser?: boolean;
  /**
   * Faz 13A (`teacher.v2`, 15 Kasım 2026): yanıtın altında en çok 3 çip. Yanıtın kendi çipleri (Sokratik / Adım Adım
   * hızlı eylemleri) varsa genel devam önerileri gösterilmez. Kapalıyken bugünkü davranış aynen.
   */
  teacherV2?: boolean;
  /**
   * P5 (17 Aralık 2026, bayrak `teacher_face`): öğretmenin yüzü ve adı, yanıt başına tek zengin kart; teacher.v2 de
   * açıksa v3 görünümü hazırlık sohbetinde de. Kapalıyken bugünkü gibi.
   */
  teacherFace?: boolean;
  /** Hesapta seçili öğretmen karakteri (yoksa varsayılan). Yalnız P5 bayrağıyla çizilir. */
  teacherCharacterId?: TeacherCharacterId | null;
  gradeLevel?: string | null;
  prepTitle?: string | null;
  quotaHint?: string | null;
  starterPrompts?: { label: string; prompt: string }[];
  /**
   * Sohbet bir sınav hazırlığının içinden açıldıysa o hazırlığın kimliği.
   * Sunucu bununla hangi sınav, kaç gün kaldı ve en son hangi ders
   * okundu bilgisini modele veriyor.
   */
  prepId?: string;
  /**
   * Oylama sütunları veritabanında var mı. Sunucu karar veriyor; göç
   * uygulanmadan başparmak göstermek, basıldığında hata veren bir düğme
   * demek olurdu.
   */
  feedbackEnabled?: boolean;
  /**
   * Sınav hazırlığının sohbeti. Karşılama, çipler, oluşturucu ve hızlı
   * komutlar bu kabuğa göre çizilir. Kota kapısı durur; satış kartı girmez.
   */
  examChrome?: boolean;
}) {
  const shellAccount = useStudentShellAccount();
  // Ana ekranda seçili hazırlık (15 Kasım 2026): sohbet o hazırlığın bağlamında başlar; hazırlık sohbetinde prepId geçerli.
  const cockpitPrepId = useSelectedCockpitPrepId();
  const cockpitPrepTitle = useSelectedCockpitPrepTitle();
  // Öğretmen ekranının bağlam şeridi (10 Aralık 2026, mobil PR-6; yalnız uygulamada): "Genel" seçilince mesaj hiçbir
  // hazırlığın bağlamında gitmez. Şeridin hazırlık listesi ana ekranın seçiminden.
  const nativeApp = useNativeApp();
  const homeSelection = useContext(HomeSelectionContext);
  const selectCockpitPrep = useSelectCockpitPrep();
  // Eski sohbete veya doğrudan açılan belgeye son çalışılan hazırlık karışmasın.
  const [contextGeneral, setContextGeneral] = useState(Boolean(initialConversationId || initialDocumentId || initialDocumentUnavailable));
  const [documentUnavailable, setDocumentUnavailable] = useState(initialDocumentUnavailable);
  // Kurucuda kota ve mesaj başı maliyet satırı yok: hiçbir mesaj kredi düşürmüyor.
  const founder = shellAccount?.isAdmin === true;
  const allowAdvanced = shellAccount?.audience === "sigma";
  // Kapı aboneyi kabuktan da tanır (CreditGate ile aynı sıra); cümle ona göre seçilir.
  const gatePremium = isPremium ?? shellAccount?.isPremium ?? false;
  // Onaylı sınavsız PDF, Başla ile açılan aynı yerel karşılamaya gelir.
  // Boş ana ekran telefonda yazma alanını gizler. Taslağı yalnız öğrenci gönderir.
  const pdfStudyDraft = Boolean(initialDocumentId && initialPdfIntro && initialStudyPrompt &&
    !initialConversationId && !initialMessages.length && !prepId && !examChrome);
  const [messages, setMessages] = useState<Message[]>(() => pdfStudyDraft
    ? [{ role: "assistant", content: startGreeting ?? "", local: true }]
    : initialMessages);
  const [input, setInput] = useState(initialStudyPrompt);
  // Faz 3B: hak bitmişken gönderilen metin silinmez (402 yolunda yazma alanına geri konur; OTONOM §9 karar 7).
  const typedRef = useRef<string | null>(null);
  const openFromRefusal = useOpenFromRefusal();
  const quotaNotice = useQuotaNotice();
  /** Ana ekranda ince çubuk mu geniş yazma kutusu mu (yalnız `homeCockpit` verildiğinde). */
  const [wideComposer, setWideComposer] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [tutorStyle, setTutorStyle] = useState<TutorStyle>(
    parseTutorStyle(initialTutorStyle) || DEFAULT_TUTOR_STYLE,
  );
  /**
   * teacher.v2, yalnız ana sohbet. Öğretmen v3 (21 Kasım 2026, ürün sahibi): anlatım hep "Adım Adım Öğret" (seçici
   * yok, profil ne olursa olsun); bayrak kapalıyken ya da hazırlık sohbetinde bugünkü `tutorStyle`.
   */
  const v2Main = teacherV2 && !prepId;
  /**
   * Öğretmen v3 ekranı: bayrak açık, ana sohbet, sınav kabuğu değil. P5 bayrağı da açıksa hazırlık sohbetinde de
   * (yalnız görünüm: istek ve anlatım tarzı hazırlık sohbetinin bugünkü kuralıyla, `v2Main` değişmez).
   */
  const prepV3 = teacherV2 && teacherFace && Boolean(prepId);
  const v3 = (v2Main || prepV3) && !examChrome;
  const sourceContext = {
    general: contextGeneral,
    cockpit: cockpitPrepId,
    fallback: v3 ? (fallbackPrep?.id ?? null) : null,
  };
  const selectedPrepId = prepId ?? resolveContextPrepId(sourceContext);
  const selectedPrepTitle = !selectedPrepId ? null
    : prepId ? prepTitle
    : selectedPrepId === cockpitPrepId ? cockpitPrepTitle
    : selectedPrepId === fallbackPrep?.id ? fallbackPrep.title : null;
  const [savedTeacher, setSavedTeacher] = useState<TeacherCharacterId | null>(null);
  const sessionTeacher = useRef<TeacherCharacterId | null>(null);
  const realtimeParts = useRealtimeParts();
  // "İlk 2 dakika hediye" rozeti (11 Aralık 2026, T-3): yalnız öğretmen v3'te sorulur; hak yoksa ya da okunamazsa yok.
  const voiceGiftEligible = useVoiceGiftEligible(v3);
  // "Konuş" yalnız öğretmen v3'te: parçalar sayfa boşa çıkınca arkada istenir, dokunuşta hazır olur.
  useEffect(() => (v3 ? preloadRealtimeParts() : undefined), [v3]);
  /** "Neye baktım" yalnız bayrak açıkken ana sohbette (giriş yapmış öğrenci; misafirde dosya yok). */
  const dossierPanel = v2Main;
  /**
   * Anlatım tarzı (30 Kasım 2026, sadeleştirme): "+" menüsünde "Adım Adım Öğret" / "Hızlı Özet". Varsayılan Adım Adım
   * Öğret (21 Kasım kararı); seçim yalnız bu tarayıcıda saklanır, profile yazılmaz (hazırlık sohbetinin stili değişmesin).
   */
  const [teachMode, setTeachMode] = useState<TeachModeV2>(TEACH_MODE_TUTOR);
  useEffect(() => {
    if (!v2Main) return;
    try {
      const saved = window.localStorage.getItem(TEACH_MODE_STORAGE_KEY);
      if (isTeachModeV2(saved)) setTeachMode(saved);
    } catch {
      // Depolama kapalıysa varsayılan kalır.
    }
  }, [v2Main]);
  function chooseTeachMode(next: TeachModeV2) {
    setTeachMode(next);
    try {
      window.localStorage.setItem(TEACH_MODE_STORAGE_KEY, next);
    } catch {
      // Yalnız bu açılış için geçerli.
    }
  }
  /** İsteğin stili: bayrak açıkken "+" menüsündeki anlatım tarzı (varsayılan Adım Adım Öğret), değilse bugünkü stil. */
  const activeStyle: TeachStyle = v2Main ? teachMode : tutorStyle;
  /** Yanıt görünümü: Adım Adım Öğret cevabı saklayan (Sokratik) makineyle çalışır (sunucudaki eşlemeyle aynı). */
  const replyStyle: TutorStyle = v2Main ? (teachMode === TEACH_MODE_SUMMARY ? "direct_solve" : "hints_first") : tutorStyle;
  /** Öğretmen v3: bekleme satırının başlangıcı (gönderim anı). */
  const [waitStartedAt, setWaitStartedAt] = useState<number | null>(null);
  /** Öğretmen v3: "Yanıtları sesli oku" (tarayıcıda saklanır, varsayılan kapalı). */
  const [autoSpeak, setAutoSpeak] = useState(false);
  useEffect(() => {
    if (v3) setAutoSpeak(readAutoSpeak());
  }, [v3]);
  /** Öğretmen v3: o an sesli okunan yanıtın sırası (🔊 ve kendiliğinden okuma aynı ses). */
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const speakTokenRef = useRef(0);
  const stopReadingRef = useRef<(() => void) | null>(null);
  const completedReadRef = useRef<{ content: string; id?: string } | null>(null);
  /** Öğretmen v3: sohbetten çıkarken açılan ders sonu özeti ve ardından yapılacak çıkış. */
  const [recap, setRecap] = useState<{ items: string[]; kind: "back" | "new" } | null>(null);
  /**
   * Öğretmen v3: canlı sesli ders ("Konuş"). Açıkken yazma kapsülünün yerinde ses çubuğu durur; söylenenler ve tahta
   * kartları akışa canlı düşer (`liveEntries`). Oturum bitince sunucu konuşmayı sohbete yazar; aynı satırlar burada da
   * mesaja dönüşür (sayfa yenilenmez).
   */
  const [liveSource, setLiveSource] = useState<ReturnType<typeof resolveVoiceSource> | null>(null);
  const liveOn = liveSource !== null;
  const decks = useTeacherDeck();
  const [voiceDeck, setVoiceDeck] = useState(false);
  const [voiceOffer, setVoiceOffer] = useState<DeckRequest | null>(null);
  const podcastActive = useRef(false);
  const podcastSession = usePodcastSession(voiceOffer?.operationId);
  const [deckMinimized, setDeckMinimized] = useState(false);
  const allowDecks = v3 && audience === "student" && !liveTalkSlot;
  /** Canlı sesli dersin üst bilgi şeridinin yuvası (ses çubuğu şeridi buraya çizer). */
  const [liveInfoSlot, setLiveInfoSlot] = useState<HTMLDivElement | null>(null);
  const [liveEntries, setLiveEntries] = useState<LiveEntry[]>([]);
  /** Biten sesli görüşmenin sohbeti ve son mesajı: kısayol çipleri o mesaj sonda kaldıkça görünür. */
  const [voiceRecap, setVoiceRecap] = useState<{ conversationId: string; lastContent: string } | null>(null);
  const liveEntriesRef = useRef<LiveEntry[]>([]);
  const updateLiveEntries = (next: (current: LiveEntry[]) => LiveEntry[]) => {
    setLiveEntries((current) => {
      const value = next(current);
      liveEntriesRef.current = value;
      return value;
    });
  };
  const v3Ref = useRef<HTMLDivElement>(null);
  const historyButtonRef = useRef<HTMLButtonElement>(null);
  /** Sohbette çözülen fotoğrafların önizlemeleri (kontrol kartının küçük resmi); bileşen kapanınca bırakılır. */
  const solveImageUrls = useRef<string[]>([]);
  /** Çok sorulu sayfaların sırası (teklif kartının anahtarıyla) ve aynı anda tek sıra çözülsün diye kilit. */
  const sequencesRef = useRef<Map<string, SequenceState>>(new Map());
  const sequenceBusyRef = useRef(false);
  /** "Öğretmenin bildikleri" paneli (öğretmen v3: "+" menüsünden açılır). */
  const [dossierOpen, setDossierOpen] = useState(false);
  useEffect(
    () => () => {
      for (const url of solveImageUrls.current) URL.revokeObjectURL(url);
      solveImageUrls.current = [];
    },
    [],
  );
  const [loading, setLoading] = useState(false);
  const [paywall, setPaywall] = useState(false);
  /** 402'nin kodu: hangi ücretsiz sayacın dolduğu (mesaj ya da fotoğraf). */
  const [paywallCode, setPaywallCode] = useState<string | null>(null);
  /** Plus işinin adı (kapının cümlesi); yalnız arayüzden açılan kapıda ("Yanıtları sesli okuma"). */
  const [paywallName, setPaywallName] = useState<string | null>(null);
  // `?belge=` ile gelen öğrenci belgesinden çalışmak istiyor: belge modu
  // açık başlar ve kilit görünür. Aksi hâlde konuşma sessizce genel bilgiye
  // düşerdi ve "belgemi okumadı" şikâyeti gelirdi.
  // Hazırlık sohbeti belgeyle açılır; öğrenci modu kendisi değiştirebilir.
  const [useDocuments, setUseDocuments] = useState(Boolean(initialDocumentId) || Boolean(prepId));
  /**
   * true = Yalnızca Belgem; false = Belgem + Genel Bilgi (varsayılan).
   * 9 Ekim 2026, ürün sahibinin kararı (Faz 5): belgede olmayan sınav bilgisi
   * sorulunca "belgende geçmiyor" deyip susmak yerine, bunu söyleyip genel
   * bilgiyi "Genel bilgiden:" diye ayrı paragrafta verir. Önceki varsayılan
   * (2 Ekim) Yalnızca Belgem'di; canlıda üç sorudan ikisi cevapsız kaldı.
   */
  const [documentsOnly, setDocumentsOnly] = useState(Boolean(initialDocumentId && initialDocumentsOnly));
  const [status, setStatus] = useState<string | null>(null);
  const conversationId = useRef<string | undefined>(initialConversationId);
  const activeDocumentId = useRef<string | undefined>(initialDocumentId);
  const resetPdfSource = useRef(false);
  const introDocumentId = useRef(initialPdfIntro ? initialDocumentId : undefined);
  const activeDocumentTitle = useRef(initialDocumentTitle);
  const eraseVoice = useCallback(() => {
    setVoiceRecap(null);
    setMessages(current => current.filter(row => !row.voiceHistory));
  }, []);
  useEffect(() => onVoiceErase(eraseVoice),[eraseVoice]);
  const restore = useLessonReturn(initialConversationId,
    initialMessages.find(row => row.voiceHistory && row.id)?.id ?? null,eraseVoice);
  const firstRequest = messages.find(item => item.role === "user" && !item.local)?.content;
  const suggestion = useDocuments && activeDocumentId.current || selectedPrepId
    ? lessonRecommendation(useDocuments && activeDocumentId.current ? activeDocumentTitle.current : selectedPrepTitle, gradeLevel)
    : englishOpening(firstRequest, gradeLevel);
  const teacherCharacterInfo = teacherCharacter(savedTeacher ?? teacherCharacterId ?? suggestion?.teacher);
  function teacherSaved(id: TeacherCharacterId) {
    // Mevcut mesajları yeni öğretmene mal etme. Görüşmenin kendi sesi oturum sonuna kadar sabittir.
    if (teacherFace) setMessages(current => current.map(item =>
      item.role === "assistant" && !item.teacherId ? { ...item, teacherId: teacherCharacterInfo.id } : item));
    setSavedTeacher(id);
  }
  /** Yüklenen ek sayısı: yükleme sürerken ekran kararmasın (31 Ekim 2026). */
  const [attaching, setAttaching] = useState(0);
  useScreenAwake(attaching > 0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [solveStage, setSolveStage] = useState<"solving" | "checking" | "counting" | null>(null);
  /** Son çözüm öğrenci durdurduğu için mi bitti (toplu çözümde kalan soruların kredisi iade edilir). */
  const solveAbortedRef = useRef(false);
  // Yalnız aynı sohbetin henüz tamamlanmamış aynı isteği yeniden denenebilir.
  const chatOperationIds = useRef<{
    key: string; id: string; message: string; welcomeAnswer: boolean; advanced: boolean;
    contextPrepId?: string; singleImageId?: string;
  } | null>(null);
  const chatGeneration = useRef(0);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  /**
   * Ders seçilmeden boş. 19 Ekim 2026'ya kadar "Matematik"ti ve her mesajın başına "[Matematik]"
   * ekleniyordu: biyoloji notunu yükleyip "bu notta neler var" diyen öğrenciye model matematik
   * aradı ve "belgede yok" dedi.
   */
  const [subject, setSubject] = useState("");
  const [subjectOpen, setSubjectOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorderRef = useRef<Recorder | null>(null);
  const recognizerRef = useRef<ReturnType<typeof createRecognizer>>(null);
  const [startHubOpen, setStartHubOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [lessonAttachment, setLessonAttachment] = useState<PdfAttachment | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [pendingRemote, setPendingRemote] = useState<{
    documentId: string;
    fileName: string;
  } | null>(null);
  const [mathOpen, setMathOpen] = useState(false);
  /** Periyodik tablo — kıyas ürünü gibi sohbetten çıkmadan açılır (1 Ekim 2026). */
  const [tableOpen, setTableOpen] = useState(false);
  /** Yazı kutusundaki ayar düğmesi: bugünkü ruh hali menüsü. */
  const [moodOpen, setMoodOpen] = useState(false);
  const [chatMood, setChatMood] = useState<Mood>(DEFAULT_MOOD);
  useEffect(() => {
    try {
      setChatMood(todayMoodFrom(window.localStorage.getItem(CHAT_MOOD_KEY), istanbulDay()));
    } catch {
      // Depolama kapalıysa Nötr kalır.
    }
  }, []);
  // Profil panelinden gün içinde değişen ruh hali açık sohbetin tonunu hemen değiştirir (30 Kasım 2026).
  useEffect(() => {
    const onDailyMoodChange = (event: Event) => {
      const next = parseDailyMood((event as CustomEvent<unknown>).detail);
      if (!next) return;
      const stored = storedFromDailyMood(next);
      setChatMood(stored);
      try {
        window.localStorage.setItem(CHAT_MOOD_KEY, JSON.stringify({ day: istanbulDay(), mood: stored }));
      } catch {
        // Yalnız bu oturum için geçerli.
      }
    };
    window.addEventListener(DAILY_MOOD_EVENT, onDailyMoodChange);
    return () => window.removeEventListener(DAILY_MOOD_EVENT, onDailyMoodChange);
  }, []);
  // Sunucunun bugünkü kaydı sekme belleğine (profil panelindeki satır ilk karede doğru değeri çizer).
  useEffect(() => {
    if (todayDailyMood) rememberDailyMood(todayDailyMood);
  }, [todayDailyMood]);
  useEffect(() => {
    if (!tableOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTableOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tableOpen]);
  function chooseMood(mood: Mood) {
    setChatMood(mood);
    setMoodOpen(false);
    try {
      window.localStorage.setItem(CHAT_MOOD_KEY, JSON.stringify({ day: istanbulDay(), mood }));
    } catch {
      // Yalnızca bu oturum için geçerli olur.
    }
    // Günün ruh hali tek kaynakta (8 Kasım 2026): ders açılışı ve ana ekran da okur. Düşerse yalnız tarayıcıda kalır.
    void fetch("/api/student/mood", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mood }),
    }).catch(() => undefined);
  }
  const [quickOpen, setQuickOpen] = useState(false);
  const [talking, setTalking] = useState(false);
  /**
   * Sesli sohbet ("Konuş") — kıyas ürünündeki gibi: dinle → gönder → cevabı sesli
   * oku → yeniden dinle. Kapalıyken mikrofon yalnızca kutuya yazıyor.
   */
  const [voiceMode, setVoiceMode] = useState(false);
  const voiceModeRef = useRef(false);
  /** Sesli okunmuş son cevabın sırası; eski cevaplar yeniden okunmasın. */
  const spokenIndexRef = useRef(-1);
  const [composerAssistOpen, setComposerAssistOpen] = useState(false);
  const [composerAssist, setComposerAssist] = useState<
    (typeof COMPOSER_MODES)[number]["id"] | null
  >(null);
  const activeComposerMode = COMPOSER_MODES.find((mode) => mode.id === composerAssist) ?? null;
  const composerToolbarRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  // Yanıt modu ve ruh hali menüleri: dışarıya dokunuş ve Esc kapatır; Esc'te odak açan düğmeye döner.
  useEffect(() => {
    if (!composerAssistOpen && !moodOpen) return;
    const toggle = composerAssistOpen ? "mode" : "mood";
    const close = () => {
      setComposerAssistOpen(false);
      setMoodOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      const toolbar = composerToolbarRef.current;
      if (!toolbar || !target) return;
      const insideMenu = Boolean((target as Element).closest?.(".cp-composer-mode-menu"));
      const onToggle = Boolean((target as Element).closest?.("[data-menu-toggle]"));
      if (!insideMenu && !onToggle) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close();
      composerToolbarRef.current?.querySelector<HTMLElement>(`[data-menu-toggle="${toggle}"]`)?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    // Yakalama aşamasında: geniş kutunun Esc'inden önce çalışır, `preventDefault` ile kutunun kapanmasını önler.
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [composerAssistOpen, moodOpen]);
  // Faz 3 (20 Kasım 2026): yazma alanı Safari ve Firefox'ta da büyüsün (CSS `field-sizing` yalnız Chrome'da).
  useAutoGrow(composerRef, input);
  // Faz 3: durum (`loading`) bir sonraki çizimde gelir; arada ikinci Enter / çift tık ikinci isteği göndermesin.
  const [sendLock] = useState(createSendLock);
  const [composerLock] = useState(createSendLock);
  const viewRef = useRef<HTMLDivElement>(null);
  const composerZoneRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(DEFAULT_DAILY_GOAL);
  // Ayarlar > Önerilen sorular. Ayar değişince pencere olayıyla güncellenir.
  const [showSuggestions, setShowSuggestions] = useState(true);
  useEffect(() => {
    setShowSuggestions(readLearningPrefs().suggestions);
    const onPrefs = (event: Event) => {
      const detail = (event as CustomEvent<{ suggestions?: boolean }>).detail;
      if (typeof detail?.suggestions === "boolean") setShowSuggestions(detail.suggestions);
    };
    window.addEventListener(PREFS_EVENT, onPrefs);
    return () => window.removeEventListener(PREFS_EVENT, onPrefs);
  }, []);

  useEffect(() => {
    if (variant !== "parity") return;
    let cancelled = false;
    fetch("/api/profile/me")
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (cancelled || !data) return;
        writeLearningPrefs(prefsFromProfile(data));
        if (data.daily_goal_minutes) setDailyGoalMinutes(Number(data.daily_goal_minutes) || DEFAULT_DAILY_GOAL);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [variant]);

  function persistTutorStyle(next: TutorStyle) {
    setTutorStyle(next);
    void fetch("/api/profile/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tutor_style: next }),
    }).catch(() => undefined);
  }

  function openComposerDialog(dialog: "image_upload" | "sketch" | "profile") {
    const params = new URLSearchParams(
      typeof window !== "undefined" ? window.location.search : "",
    );
    params.set("dialog", dialog);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  useEffect(() => {
    if (initialMessages.length > 0 || initialStudyPrompt) return;
    try {
      const pending = takeQuestion("teacher", shellAccount?.draftScope)?.text ?? sessionStorage.getItem("cortex-entry-prompt");
      if (pending?.trim()) {
        setInput(pending.trim());
        sessionStorage.removeItem("cortex-entry-prompt");
      }
    } catch {
      /* ignore */
    }
    try {
      const mod = new URLSearchParams(window.location.search).get("mod");
      if (mod === "podcast") {
        setInput("Bu dersten 5 dakikalık podcast tarzı, konuşma dilinde bir anlatım yap.");
      }
      if (mod === "sozlu") {
        setInput(
          "Sözlü deneme gibi davran. Konuyu sor, kısa sorular sor, cevaplarımı bekle ve net geri bildirim ver.",
        );
      }
    } catch {
      /* ignore */
    }
  }, [initialMessages.length, initialStudyPrompt, shellAccount?.draftScope]);

  const isParity = variant === "parity";
  const isMinimalSor = isParity && composerMode === "minimal";
  const isParitySor = isParity && composerMode === "parity";
  /**
   * Öğretmen v3 sohbet çerçevesi açık mı (mesaj var ya da "Başla"ya basıldı). Açıkken ekran yalnız ince şerit, sohbet
   * tuvali ve yazma kapsülü; uygulamanın üst ve alt çubukları gizli (teacher-v3.css). Ana ekranın kendisi bugünkü gibi.
   */
  // Ana ekrandaki kapsülden "Konuş" (30 Kasım 2026): sesli ders sohbet çerçevesinde açılır.
  // P5: hazırlık sohbetinde v3 akışı boşken de açık (karşılama cümlesi ve hazır sorular akışın başında).
  const v3Thread = v3 && isParitySor && (messages.length > 0 || loading || liveOn || prepV3);
  // Aktif sohbet süresi Aktivitelerim'e yazılır; ders seçici yoksa ders adı boş.
  useLearningTimer("chat", showSubjectPicker ? subject : null, messages.length > 0);

  const sorChatActive = isMinimalSor && (messages.length > 0 || loading);

  useEffect(() => {
    if (!isMinimalSor) return;
    const root = document.querySelector(".cs-sor-screen--chat");
    if (!root) return;
    root.classList.toggle("cs-sor-screen--active-chat", sorChatActive);
    return () => root.classList.remove("cs-sor-screen--active-chat");
  }, [isMinimalSor, sorChatActive]);

  /*
    Sohbetin sonuna kaydır (8 Kasım 2026). Önceden son satıra `scrollIntoView({ block: "end" })` deniyordu: satır
    görünür alanın en altına, yani sabit yazma alanının arkasına oturuyordu; kayıtlı sohbet açılınca "Daha basit
    anlat" önerileri görünmüyordu. Şimdi kaydırma kutusu sonuna kadar iner; alt boşluk (ölçülen yazma alanı
    yüksekliği) son satırı yazma alanının üstünde tutar. Kutu kaymıyorsa (eski düzen) belge kaydırılır.
  */
  const scrollThreadToEnd = useCallback((smooth: boolean) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = smooth && !reduced ? "smooth" : "auto";
    const box = messagesScrollRef.current;
    if (box && box.scrollHeight > box.clientHeight + 1) {
      box.scrollTo({ top: box.scrollHeight, behavior });
      return;
    }
    if (box) window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
  }, []);
  const scrollThreadToEndRef = useRef(scrollThreadToEnd);
  scrollThreadToEndRef.current = scrollThreadToEnd;

  /*
    Sona yapışık kalma (8 Kasım 2026): kayıtlı sohbet açıldıktan sonra içerik büyüyebiliyor (formül yazısı geç yükleniyor,
    öneri satırı sonradan geliyor); tek seferlik kaydırma telefonda son satırı yazma alanının arkasında bırakıyordu.
    Öğrenci yukarı kaydırmadıkça içerik her büyüdüğünde kutu sona iner; yukarı kaydırınca bırakılır.
  */
  // Canlı sesli ders de sohbet çerçevesidir (3 Aralık 2026): ana ekrandan "Konuş" ile açılınca mesaj yokken de kaydırma
  // bağlanır; önce bağlanmıyordu, öğrenci söylenenleri görmek için elle aşağı kaydırıyordu.
  const threadOpen = isParitySor && (messages.length > 0 || loading || liveOn);
  const stickToEndRef = useRef(true);
  const programmaticScrollRef = useRef(0);
  /** Öğrencinin tekerlek / parmakla kaydırdığı an: bu süre içinde program kutuyu sona çekmez. */
  const userScrollIntentRef = useRef(0);
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  const lastLengthRef = useRef(0);
  const [doneNote, setDoneNote] = useState("");
  const wasLoadingRef = useRef(false);
  useEffect(() => {
    if (!threadOpen) return;
    const box = messagesScrollRef.current;
    if (!box) return;
    stickToEndRef.current = true;
    /*
      Faz 11 (21 Kasım 2026, bütün kiplerde): akış sürerken her parça kutuyu sona yapıştırıyor ve 250 ms'lik "programın
      kaydırması" penceresini yeniliyordu; pencere hiç kapanmadığı için öğrencinin yukarı kaydırması yok sayılıyor, ekran
      zorla aşağı iniyordu. Program kutuyu yalnız aşağı kaydırır: yukarı doğru kaydırma pencere açıkken de öğrencinindir.
    */
    /*
      Akıllı otomatik kaydırma (3 Aralık 2026, canlı sesli ders): öğrenci sona yakınken (alt eşik AUTO_SCROLL_THRESHOLD_PX)
      yeni kelime ya da satır gelince kutu her karede yumuşakça sona iner (`requestAnimationFrame`, karede kalan yolun
      bir kısmı; hareket azaltmada tek adımda). Tekerlekle yukarı kaydırma ya da parmak hareketi gelince program o an
      çekilir; öğrenci eşiğin dışına çıkınca otomatik kaydırma durur ve "En alta in" görünür, sona dönünce yeniden başlar.
    */
    let lastTop = box.scrollTop;
    let frame = 0;
    const reduced = () => {
      try {
        return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch {
        return false;
      }
    };
    const onScroll = () => {
      const upward = box.scrollTop < lastTop - 1;
      lastTop = box.scrollTop;
      const userMoving = Date.now() < userScrollIntentRef.current;
      if (Date.now() < programmaticScrollRef.current && !upward && !userMoving) return;
      stickToEndRef.current = box.scrollHeight - box.scrollTop - box.clientHeight <= AUTO_SCROLL_THRESHOLD_PX;
      setAwayFromEnd(!stickToEndRef.current);
    };
    const onUserIntent = (event: Event) => {
      // Aşağı doğru tekerlek sona gidiyorsa engellemez; yukarı tekerlek ve her parmak hareketi öğrencinindir.
      if (event.type === "wheel" && (event as WheelEvent).deltaY > 0) return;
      userScrollIntentRef.current = Date.now() + 600;
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const step = () => {
      frame = 0;
      if (!stickToEndRef.current || Date.now() < userScrollIntentRef.current) return;
      const target = box.scrollHeight - box.clientHeight;
      const gap = target - box.scrollTop;
      if (gap <= 1) return;
      programmaticScrollRef.current = Date.now() + 250;
      box.scrollTop = reduced() || gap <= 2 ? target : box.scrollTop + Math.max(2, Math.ceil(gap * 0.35));
      lastTop = box.scrollTop;
      if (box.scrollTop < target - 1) frame = requestAnimationFrame(step);
    };
    const pin = () => {
      if (!stickToEndRef.current || box.scrollHeight <= box.clientHeight + 1) return;
      if (typeof requestAnimationFrame !== "function") {
        programmaticScrollRef.current = Date.now() + 250;
        box.scrollTop = box.scrollHeight;
        lastTop = box.scrollTop;
        return;
      }
      if (!frame) frame = requestAnimationFrame(step);
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    box.addEventListener("wheel", onUserIntent, { passive: true });
    box.addEventListener("touchmove", onUserIntent, { passive: true });
    const mutations = typeof MutationObserver === "undefined" ? null : new MutationObserver(pin);
    mutations?.observe(box, { childList: true, subtree: true, characterData: true });
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(pin);
    sizes?.observe(box);
    if (box.firstElementChild) sizes?.observe(box.firstElementChild);
    pin();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      box.removeEventListener("scroll", onScroll);
      box.removeEventListener("wheel", onUserIntent);
      box.removeEventListener("touchmove", onUserIntent);
      mutations?.disconnect();
      sizes?.disconnect();
    };
  }, [threadOpen]);

  useEffect(() => {
    if (!isMinimalSor && !isParitySor) return;
    if (isMinimalSor) {
      messagesEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
      return;
    }
    // Faz 6A: akan yanıt (aynı mesajın büyümesi) öğrenciyi sona çekmez; sona yapışıksa gözlemci zaten indirir.
    const grew = messages.length !== lastLengthRef.current;
    lastLengthRef.current = messages.length;
    if (followUser && !grew) return;
    // Faz 11 (teacher.v2): akan yanıt öğrenciyi sona çekmez; sona yapışıksa gözlemci zaten indirir.
    if (v2Main && !grew) return;
    stickToEndRef.current = true;
    setAwayFromEnd(false);
    programmaticScrollRef.current = Date.now() + 700;
    scrollThreadToEnd(true);
  }, [messages, loading, isMinimalSor, isParitySor, scrollThreadToEnd, followUser, v2Main]);

  // Faz 6A: yanıt bitince ekran okuyucuya tek duyuru (akışta parça parça okunmaz).
  // Öğretmen v3'te de (akış parça parça duyurulmaz).
  useEffect(() => {
    if (!followUser && !v3) return;
    const last = messages[messages.length - 1];
    if (wasLoadingRef.current && !loading && last?.role === "assistant" && !last.local) {
      setDoneNote(last.isError ? "Yanıt tamamlanamadı" : "Öğretmen yanıtladı");
    }
    if (loading) setDoneNote("");
    wasLoadingRef.current = loading;
  }, [followUser, v3, loading, messages]);

  useEffect(() => {
    if (!attachMenuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAttachMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attachMenuOpen]);

  // Sayfadan çıkılırken mikrofon kapanmalı: açık kalan bir kayıt tarayıcı
  // sekmesinde "kaydediyor" göstergesini yakılı bırakır. Geçmiş satırı
  // bileşeni baştan kurunca sürmekte olan yanıt da yeni konuşmaya yazılmasın.
  useEffect(() => {
    return () => {
      chatGeneration.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      recorderRef.current?.cancel();
      recorderRef.current = null;
      recognizerRef.current?.stop();
      recognizerRef.current = null;
      stopSpeech();
    };
  }, []);

  useEffect(() => {
    if (!quickOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setQuickOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [quickOpen]);

  function pushAssistantError(error: unknown) {
    const content = assistantErrorContent(error);
    setMessages((prev) => {
      const copy = [...prev];
      const last = copy[copy.length - 1];
      // Ekrandaki kart (çok sorulu sayfa teklifi, ders yolu) hatanın yerine silinmez; hata altına eklenir.
      if (last?.role === "assistant" && !last.card) {
        copy[copy.length - 1] = { role: "assistant", content, isError: true };
        return copy;
      }
      copy.push({ role: "assistant", content, isError: true });
      return copy;
    });
  }

  async function handleAttachmentFile(file: File) {
    const generation = chatGeneration.current;
    setAttachMenuOpen(false);
    if (file.type.startsWith("image/")) {
      await solvePhoto(file, "");
      return;
    }
    setLoading(true);
    try {
      const docId = await uploadAttachment(file);
      if (generation !== chatGeneration.current) return;
      const prompt = file.type.startsWith("image/")
        ? "Fotoğraftaki soruyu adım adım çöz."
        : "Yüklediğim dosyayı özetle ve sorularımı yanıtlamaya hazır ol.";
      await send(prompt, false, docId ?? undefined, true);
    } catch (error) {
      if (generation !== chatGeneration.current) return;
      toast.error(
        error instanceof Error ? error.message : "Dosya gönderilemedi.",
      );
      setLoading(false);
    }
  }

  // Ek gelince geniş yazma kutusu açılır (30 Kasım 2026): ana ekranın ince çubuğu önizleme ve "Soruyu çöz" seçimini
  // göstermiyordu; ek ince çubukta görünmeden bekliyordu.
  function attachPending(file: File) {
    if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    setPendingRemote(null);
    setPendingFile(file);
    setPendingPreview(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
    setWideComposer(true);
  }

  function attachRemote(doc: { documentId: string; fileName: string }) {
    if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    setPendingFile(null);
    setPendingPreview(null);
    setPendingRemote(doc);
    setWideComposer(true);
  }

  useEffect(() => {
    if (variant !== "parity") return;
    return subscribeComposerAttach({
      attachFile: (file) => {
        attachPending(file);
        toast.success(
          file.type.startsWith("image/")
            ? "Fotoğraf eklendi: \"Soruyu çöz\"e dokun ya da sorunu yaz."
            : "Eklendi: göndermek için mesajını yaz.",
        );
        composerRef.current?.focus();
      },
      attachRemote: (doc) => {
        attachRemote(doc);
        toast.success(
          isImageName(doc.fileName)
            ? "Telefondaki fotoğraf geldi: \"Soruyu çöz\"e dokun ya da sorunu yaz."
            : "Telefondaki dosya geldi: göndermek için mesajını yaz.",
        );
        composerRef.current?.focus();
      },
    });
    // attachPending/attachRemote are stable for this subscription
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const sync = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKeyboardInset(inset > 48 ? inset : 0);
    };
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    sync();
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
    };
  }, []);

  /*
    Sabit besteci (composer) içeriğin üstünde duruyor; altındaki içerik
    onun kapladığı kadar boşluk bırakmalı. Bu boşluk CSS'te beş ayrı sabit
    sayıyla tutuluyordu (12rem, 13.5rem, 16.5rem, 17.75rem, 22.5rem) — her
    biri bir durum ve bir genişlik için ayarlanmış, birbirini hesaba
    katmamış. 28 Eylül 2026'da 375px'te "Günün turu" kartı kaynak seçicinin
    ("Yalnızca belgem") üstüne biniyordu: 23 Eylül'de besteci alt menünün
    üstüne 4.6rem kaldırılmış, ama 24 Eylül'deki hero boşluğu bu kaldırmayı
    içermiyordu. Artık gerçek yükseklik ölçülüyor.
  */
  useEffect(() => {
    const view = viewRef.current;
    const zone = composerZoneRef.current;
    if (!view || !zone) return;
    const sync = () => {
      if (window.getComputedStyle(zone).position !== "fixed") {
        view.style.removeProperty("--cp-sor-composer-clearance");
        delete view.dataset.composerMeasured;
        return;
      }
      const clearance = Math.max(0, Math.ceil(window.innerHeight - zone.getBoundingClientRect().top));
      const firstMeasure = !view.dataset.composerMeasured;
      view.style.setProperty("--cp-sor-composer-clearance", `${clearance}px`);
      view.dataset.composerMeasured = "1";
      // İlk ölçümle alt boşluk büyür: açık sohbetin sonu yeniden yazma alanının üstüne gelsin.
      if (firstMeasure) requestAnimationFrame(() => scrollThreadToEndRef.current(false));
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    observer?.observe(zone);
    window.addEventListener("resize", sync);
    sync();
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", sync);
    };
    // v3 sohbetinden ana ekrana dönünce yazma alanı yeni bir öğe: yeniden ölçülür.
  }, [isParitySor, v3Thread]);

  /*
    Öğretmen v3 (3 Aralık 2026): alt bölümün (yazma kapsülü ya da canlı ses çubuğu) gerçek yüksekliği ölçülür; "En alta
    in" düğmesi onun hemen üstünde durur, ses çubuğu büyüyünce (uyarı satırı) düğme de yukarı kayar.
  */
  const v3DockRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const root = v3Ref.current;
    const dock = v3DockRef.current;
    if (!v3Thread || !root || !dock) return;
    const sync = () => root.style.setProperty("--cx-v3-dock-h", `${Math.ceil(dock.getBoundingClientRect().height)}px`);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    observer?.observe(dock);
    sync();
    return () => observer?.disconnect();
  }, [v3Thread, liveOn]);

  /*
    Öğretmen v3: telefonda klavye açılınca tuval görünen alana (visualViewport) oturur; yazma kapsülü klavyenin hemen
    üstünde kalır. Klavye kapalıyken CSS (inset: 0, 100dvh) yeter; satır içi ölçü yalnız klavye açıkken yazılır.
  */
  useEffect(() => {
    if (!v3Thread) return;
    const element = v3Ref.current;
    const viewport = window.visualViewport;
    if (!element || !viewport) return;
    const sync = () => {
      const keyboard = window.innerHeight - viewport.height > 120;
      if (keyboard) {
        element.style.top = `${Math.round(viewport.offsetTop)}px`;
        element.style.height = `${Math.round(viewport.height)}px`;
        element.style.bottom = "auto";
        element.dataset.keyboard = "1";
      } else {
        element.style.removeProperty("top");
        element.style.removeProperty("height");
        element.style.removeProperty("bottom");
        delete element.dataset.keyboard;
      }
    };
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    sync();
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    };
  }, [v3Thread]);

  function clearPending() {
    if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    setPendingFile(null);
    setPendingPreview(null);
    setPendingRemote(null);
  }

  function insertMath(symbol: string) {
    const el = composerRef.current;
    const start = el?.selectionStart ?? input.length;
    const end = el?.selectionEnd ?? input.length;
    const next = `${input.slice(0, start)}${symbol}${input.slice(end)}`;
    setInput(next);
    requestAnimationFrame(() => {
      if (!el) return;
      const pos = start + symbol.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  /** Klavyedeki ⌫ — seçim varsa onu, yoksa imlecin solundaki karakteri siler. */
  function backspaceComposer() {
    const el = composerRef.current;
    const start = el?.selectionStart ?? input.length;
    const end = el?.selectionEnd ?? input.length;
    const cutFrom = start === end ? Math.max(0, start - 1) : start;
    const next = `${input.slice(0, cutFrom)}${input.slice(end)}`;
    setInput(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(cutFrom, cutFrom);
    });
  }

  /** Uzun bir ifadenin ortasına dönebilmek için imleç okları. */
  function moveComposerCaret(direction: -1 | 1) {
    const el = composerRef.current;
    if (!el) return;
    const pos = Math.min(
      input.length,
      Math.max(0, (el.selectionStart ?? 0) + direction),
    );
    el.focus();
    el.setSelectionRange(pos, pos);
  }

  function chooseGeneral() {
    if (introDocumentId.current) resetPdfSource.current = true;
    activeDocumentId.current = undefined;
    introDocumentId.current = undefined;
    activeDocumentTitle.current = undefined;
    setUseDocuments(false);
    setDocumentsOnly(false);
    setContextGeneral(true);
    setDocumentUnavailable(false);
  }

  function resetParityThread() {
    chatGeneration.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    chatOperationIds.current = null;
    resetPdfSource.current = false;
    sequencesRef.current.clear();
    sequenceBusyRef.current = false;
    typedRef.current = null;
    setVoiceRecap(null);
    decks.reset();
    podcastActive.current = false;
    setVoiceOffer(null);
    setVoiceDeck(false);
    setLoading(false);
    setSolveStage(null);
    spokenIndexRef.current = -1;
    activeDocumentId.current = undefined;
    introDocumentId.current = undefined;
    activeDocumentTitle.current = undefined;
    setUseDocuments(Boolean(prepId));
    setDocumentsOnly(false);
    setDocumentUnavailable(false);
    setMessages([]);
    conversationId.current = undefined;
    clearPending();
    setInput("");
    setStatus(null);
    if (typeof window !== "undefined" && /[?&](sohbet|belge)=/.test(window.location.search)) {
      window.history.replaceState({}, "", "/ogretmen");
    }
  }

  /** Yazma alanının gönderimi; eşzamanlı kilitle (çift Enter, Enter + düğme aynı anda) tek kez çalışır. */
  async function sendComposer() {
    if (!composerLock.tryAcquire()) return;
    try {
      await sendComposerNow();
    } finally {
      composerLock.release();
    }
  }

  async function sendComposerNow() {
    const generation = chatGeneration.current;
    const file = pendingFile;
    const remote = pendingRemote;
    const text = input.trim();
    // Boş ya da yalnız boşluk: hiçbir şey olmaz (30 Kasım 2026 stres testi). Önce "Bugün ne çalışıyoruz?" penceresi
    // açılıyordu; Enter'a yanlışlıkla basan öğrenci yazdığı yerden koparılıyordu. Pencere "Başla" düğmesinde duruyor.
    if (documentUnavailable && !file && !remote) return;
    if (!file && !remote && !text) {
      if (input) setInput("");
      return;
    }
    // “Vazgeç” düğmesiyle aynı yerel işlem. Başlamış bir podcast'i iptal etmiş gibi gösterme.
    if (allowDecks && voiceOffer && !podcastActive.current && declinesStudyOffer(text)) {
      setVoiceOffer(null);
      setInput("");
      return;
    }
    typedRef.current = text;
    // Sınavsız PDF'de fiyat onayı öğretmenin görünüm bayrağına bağlı değildir.
    if (generalUpload && /\.pdf$/i.test(file?.name ?? remote?.fileName ?? "") && noExamRequested(text)) {
      await attachToPath();
      return;
    }
    // Sor ekranı orkestrasyonu (30 Kasım 2026, yalnız öğretmen v3): yazılan istek eklenen dosyayla ne yapılacağını
    // söylüyorsa ilgili yola gider; ek yoksa iki ya da daha çok numaralı soru teklif kartını açar.
    if (v3 && (file || remote) && text) {
      // PDF komutu yanlışlıkla ücretli fotoğraf çözümüne gitmesin.
      if (allowDecks && asksForPdfDeck(text) && !/\.pdf$/iu.test(file?.name ?? remote?.fileName ?? "")) {
        toast.info(pdfDeckQuestion(readPdfDeckCommand(text)));
        return;
      }
      if (lessonPathRequested(text)) {
        await attachToPath();
        return;
      }
      const image = file ? file.type.startsWith("image/") : Boolean(remote && isImageName(remote.fileName));
      if (!image && sequentialSolveRequested(text)) {
        await solveAttachedInOrder();
        return;
      }
    }
    if (v3 && !file && !remote && text) {
      const questions = splitNumberedQuestions(text);
      if (questions.length >= 2 && (sequentialSolveRequested(text) || looksLikeQuestionSet(questions))) {
        setInput("");
        typedRef.current = null;
        setMessages((prev) => [...prev, { role: "user", content: text }]);
        openSequence(
          { total: questions.length, solved: 0, queue: questions, source: null, textMode: true },
          sequenceOfferLine(questions.length, questions.length, false),
          text,
        );
        return;
      }
    }
    // Telefondan (QR) gelen fotoğraf da soru çözücüye gider (30 Kasım 2026, stres testi P0): önceden belge sohbetine
    // "dosyayı özetle" istemiyle gidiyordu, fotoğraftaki soru hiç çözülmüyordu. Belge (PDF, Word) eskisi gibi sohbete.
    if (remote && isImageName(remote.fileName)) {
      clearPending();
      setInput("");
      await solvePhoto(remote, text);
      return;
    }
    if (remote) {
      const prompt =
        text || "Yüklediğim dosyayı özetle ve sorularımı yanıtlamaya hazır ol.";
      const docId = remote.documentId;
      clearPending();
      setInput("");
      setLoading(true);
      try {
        await send(prompt, false, docId, true);
      } catch (error) {
        if (generation !== chatGeneration.current) return;
        setInput((draft) => draft || text);
        attachRemote(remote);
        toast.error(
          error instanceof Error ? error.message : "Dosya gönderilemedi.",
        );
        setLoading(false);
      }
      return;
    }
    if (file && file.type.startsWith("image/")) {
      clearPending();
      setInput("");
      await solvePhoto(file, text);
      return;
    }
    if (file) {
      const prompt =
        text ||
        (file.type.startsWith("image/")
          ? "Fotoğraftaki soruyu adım adım çöz."
          : "Yüklediğim dosyayı özetle ve sorularımı yanıtlamaya hazır ol.");
      clearPending();
      setInput("");
      setLoading(true);
      try {
        const docId = await uploadAttachment(file);
        if (generation !== chatGeneration.current) return;
        await send(prompt, false, docId ?? undefined, true);
      } catch (error) {
        if (generation !== chatGeneration.current) return;
        setInput((draft) => draft || text);
        attachPending(file);
        toast.error(
          error instanceof Error ? error.message : "Dosya gönderilemedi.",
        );
        setLoading(false);
      }
      return;
    }
    await send(
      (() => {
        const mode = COMPOSER_MODES.find((m) => m.id === composerAssist);
        if (!mode || !text) return text;
        if (mode.id === "today") {
          // 1 Ekim 2026'dan beri hedef dakika (Ayarlar > Günlük çalışma hedefi).
          return `${mode.prefix}(Günlük çalışma hedefim: ${dailyGoalMinutes} dakika.) ${text}`;
        }
        return `${mode.prefix}${text}`;
      })(),
    );
  }

  /**
   * Tek soruyu çözer ve kartı sohbete koyar. İlk çözüm ekrana düşünce döner (denetim arkada sürer); hata ya da durdurma
   * olursa null. `bubble` null ise öğrencinin balonu eklenmez (çok sorulu sayfada sıradaki soru).
   */
  function solveOne(input: {
    source: SolveSource | null;
    note: string;
    intent?: "solve" | "check";
    bubble: string | null;
    label?: string;
    /** Toplu onaydaki soru: kredisi onayda düştü (Merkezi Kredi, 3 Aralık 2026). */
    batch?: SolveBatchRef;
    /** Balon önceden eklendi (sayımdan önce) ama çözüm kartı fotoğrafı yine göstersin. */
    showImage?: boolean;
  }): Promise<{ done: SolveDone; key: string } | null> {
    const generation = chatGeneration.current;
    const { source, note, intent, bubble, label, batch, showImage } = input;
    const file = source instanceof File ? source : null;
    const remoteDoc = source && !(source instanceof File) ? source : null;
    const key = crypto.randomUUID();
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    solveAbortedRef.current = false;
    setLoading(true);
    setStatus(null);
    setSolveStage("solving");
    if (bubble) setMessages((prev) => [...prev, { role: "user", content: bubble }]);
    let solveImage: string | undefined;
    if (file && (bubble || showImage) && v2Main && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      solveImage = URL.createObjectURL(file);
      solveImageUrls.current.push(solveImage);
    }
    let phase: SolvePhase = { kind: "solving", stage: "solving" };
    let placed = false;
    let settle: (value: { done: SolveDone; key: string } | null) => void = () => undefined;
    const result = new Promise<{ done: SolveDone; key: string } | null>((resolve) => {
      settle = resolve;
    });
    const place = (done: SolveDone) => {
      const message: Message = {
        role: "assistant",
        content: solutionMarkdown(done.solution, done.note),
        solve: done,
        solveKey: key,
        ...(solveImage ? { solveImage } : {}),
        ...(label ? { solveLabel: label } : {}),
      };
      setMessages((prev) => {
        const at = prev.findIndex((m) => m.solveKey === key);
        if (at < 0) return [...prev, message];
        const copy = [...prev];
        copy[at] = { ...copy[at], ...message, id: copy[at].id, solveLabel: copy[at].solveLabel ?? message.solveLabel };
        return copy;
      });
    };
    void (async () => {
      try {
        await requestSolve(
          {
            file,
            ...(remoteDoc ? { documentId: remoteDoc.documentId } : {}),
            text: note,
            toChat: true,
            conversationId: conversationId.current,
            signal: controller.signal,
            ...(v2Main && intent ? { intent } : {}),
            ...(batch ? { batchId: batch.batchId, question: batch.question } : {}),
          },
          (event) => {
            if (chatGeneration.current !== generation || controller.signal.aborted) return;
            if (event.type === "saved") {
              conversationId.current = event.conversationId;
              setMessages((prev) => prev.map((m) => (m.solveKey === key ? { ...m, id: event.messageId } : m)));
              return;
            }
            if (event.type === "stage" && event.stage !== "verifying") setSolveStage(event.stage);
            phase = solvePhaseAfter(phase, event);
            if (phase.kind === "done") {
              place(phase);
              if (!placed) {
                placed = true;
                // Denetim arkada sürer; öğrenci bu arada yazabilir, yeni mesaj bu akışı kesmez.
                if (abortRef.current === controller) abortRef.current = null;
                setLoading(false);
                setSolveStage(null);
                settle({ done: phase, key });
              }
            } else if (phase.kind === "error") {
              if (event.type === "error" && event.status === 402) {
                // Faz 3B: fotoğraf notu silinmez; kapı ret kodundan (akışta gövde yok).
                if (note && bubble) setInput(note);
                openSolveRefusal(event.code);
              }
              pushAssistantError(new Error(phase.message));
              settle(null);
            }
          },
        );
      } catch (error) {
        if (chatGeneration.current !== generation || placed) return;
        if (!(error instanceof DOMException && error.name === "AbortError")) pushAssistantError(error);
        else if (!placed) {
          solveAbortedRef.current = true;
          setMessages((prev) => [...prev, { role: "assistant", content: "Çözüm durduruldu.", isError: true }]);
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        if (!placed && chatGeneration.current === generation) {
          setLoading(false);
          setSolveStage(null);
        }
        settle(null);
      }
    })();
    return result;
  }

  /*
    Sohbetteki fotoğraf soru çözücüye gider (23 Ekim 2026): iki bağımsız çözüm, kod kontrolü, denetim. Cevap kart
    olarak çizilir ve sohbete metin olarak kaydedilir (sunucu); sonraki mesajlar onu bağlam olarak okur. Fotoğraf
    belgeye yüklenmez, sonraki mesajlarla da gitmez. İlk çözüm gelince yazma kutusu açılır; denetim arkada sürer.

    Çok sorulu sayfa (Merkezi Kredi, 3 Aralık 2026; Burhan: "kredi düşmeden önce soru sayısını ve toplam krediyi
    göster, onay al"): fotoğraf önce kredisiz sayılır (`/api/ai/solve/detect`). Tek soruysa doğrudan çözülür (2 Kredi);
    birden çoksa teklif kartı ("2 soru bulundu · Toplam 4 Kredi" · "Hepsini çöz (4 Kredi)" · "Yalnız 1. soruyu çöz (2
    Kredi)"), kredi öğrenci seçince düşer. Çözümümü kontrol et ve notta adıyla istenen soru ("3. soruyu çöz") tek
    sorudur, sayılmaz. Sayım düşerse fotoğraf doğrudan çözülür ve çözücünün bulduğu öbür sorular yine önce
    kredisiyle teklif edilir.
  */
  async function solvePhoto(source: SolveSource, note: string, intent?: "solve" | "check") {
    const generation = chatGeneration.current;
    const bubble = note ? `📷 ${note}` : intent === "check" ? "📷 Çözümümü kontrol et" : "📷 Fotoğraftaki soru";
    let result: Awaited<ReturnType<typeof solveOne>>;
    if (intent === "check" || namedQuestionNumber(note)) {
      result = await solveOne({ source, note, intent, bubble });
    } else {
      setMessages((prev) => [...prev, { role: "user", content: bubble }]);
      const counted = await countPhotoQuestions(source, note);
      if (generation !== chatGeneration.current) return;
      if (counted === "stopped") {
        setMessages((prev) => [...prev, { role: "assistant", content: "Çözüm durduruldu.", isError: true }]);
        return;
      }
      if (counted.kind === "refused") {
        if (counted.status === 402) openSolveRefusal(counted.code);
        pushAssistantError(new Error(counted.message));
        return;
      }
      if (counted.kind === "count" && counted.numbers.length >= 2) {
        openSequence(
          {
            total: counted.numbers.length,
            solved: 0,
            queue: counted.numbers.map((n) => ({ n })),
            source,
            textMode: false,
          },
          sequenceOfferLine(counted.numbers.length, counted.numbers.length, false),
        );
        return;
      }
      result = await solveOne({ source, note, intent, bubble: null, showImage: true });
    }
    if (generation !== chatGeneration.current || !result || intent === "check") return;
    const solved = result.done.solution.questionNumber?.match(/\d{1,2}/)?.[0];
    const rest = remainingQuestionNumbers(result.done.solution.otherQuestions, solved);
    if (!rest.length) return;
    const total = rest.length + 1;
    setMessages((prev) =>
      prev.map((m) => (m.solveKey === result.key ? { ...m, solveLabel: sequenceLabel(1, total, solved ?? null) } : m)),
    );
    openSequence(
      { total, solved: 1, queue: rest.map((n) => ({ n })), source, textMode: false },
      sequenceOfferLine(total, rest.length, true),
    );
  }

  /** Fotoğraftaki soruları kredisiz sayar ("Fotoğraftaki soruları sayıyorum…"). Öğrenci durdurursa "stopped". */
  async function countPhotoQuestions(source: SolveSource, note: string): Promise<SolveDetectResult | "stopped"> {
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setLoading(true);
    setStatus(null);
    setSolveStage("counting");
    try {
      return await detectSolveQuestions({
        file: source instanceof File ? source : null,
        ...(source instanceof File ? {} : { documentId: source.documentId }),
        text: note,
        signal: controller.signal,
      });
    } catch {
      return "stopped";
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
        setSolveStage(null);
      }
    }
  }

  /** Kredi reddi (402): pencere ret kodundan (yetersiz kredide gereken / mevcut kredi pencerenin işi). */
  function openSolveRefusal(code: string | undefined) {
    if (!code) return;
    if (!openFromRefusal({ gate: gateFromRefusal(code) }, "photo.solve")) {
      setPaywallCode(code);
      setPaywall(true);
    }
  }

  /** Sıradaki soruların teklif kartını ekler (sıra istemcide, `sequencesRef`). */
  function openSequence(state: SequenceState, line: string, originalText?: string) {
    const key = crypto.randomUUID();
    sequencesRef.current.set(key, state);
    setMessages((prev) => [
      ...prev,
      {
        role: "assistant",
        content: "",
        card: {
          kind: "sequence",
          key,
          line,
          numbers: state.queue.map((item) => item.n),
          textMode: state.textMode,
          done: false,
          ...(originalText ? { originalText } : {}),
        },
      },
    ]);
  }

  function closeSequenceCard(key: string) {
    setMessages((prev) =>
      prev.map((m) => (m.card?.kind === "sequence" && m.card.key === key ? { ...m, card: { ...m.card, done: true } } : m)),
    );
  }

  /**
   * Teklif kartındaki seçim (Merkezi Kredi, 3 Aralık 2026): "Hepsini çöz" tek onayla bütün soruların kredisini düşer
   * (ya hepsi ya hiçbiri; kredi yetmezse yetersiz kredi penceresi, kart yeniden açılır), sonra sorular sırayla çözülür;
   * çözülemeyen sorunun kredisi sunucuda iade edilir ve soru yeniden teklif edilir. "Yalnız n. soruyu çöz" o soruyu
   * kendi 2 Kredisiyle çözer. Öğrenci durdurursa çözümü başlamamış soruların kredisi iade edilir.
   */
  async function runSequence(key: string, choice: "all" | { n: string }) {
    const generation = chatGeneration.current;
    const state = sequencesRef.current.get(key);
    if (!state || sequenceBusyRef.current || loading) return;
    sequenceBusyRef.current = true;
    closeSequenceCard(key);
    try {
      const picked =
        choice === "all"
          ? state.queue.splice(0)
          : state.queue.splice(Math.max(0, state.queue.findIndex((item) => item.n === choice.n)), 1);
      let batchId: string | null = null;
      if (picked.length >= 2) {
        batchId = crypto.randomUUID();
        setLoading(true);
        let charge: Awaited<ReturnType<typeof confirmSolveBatch>>;
        try {
          charge = await confirmSolveBatch({ batchId, questions: picked.map((item) => item.n), photo: !state.textMode });
        } finally {
          if (generation === chatGeneration.current) setLoading(false);
        }
        if (generation !== chatGeneration.current) {
          if (charge.kind !== "refused") releaseSolveBatch({ batchId, questions: picked.map((item) => item.n) });
          return;
        }
        if (charge.kind === "refused") {
          state.queue.unshift(...picked);
          if (charge.status === 402) openSolveRefusal(charge.code);
          pushAssistantError(new Error(charge.message));
          // Hiçbir şey düşmedi: çözüm yok, kart aşağıda yeniden açılır (kredi alınca yeniden seçilir).
          picked.length = 0;
        }
      }
      for (let index = 0; index < picked.length; index += 1) {
        const item = picked[index]!;
        const position = state.solved + 1;
        const result = await solveOne({
          source: state.textMode ? null : state.source,
          note: state.textMode ? (item.text ?? "") : questionNote(item.n),
          bubble: null,
          label: sequenceLabel(position, state.total, item.n),
          ...(batchId ? { batch: { batchId, question: item.n } } : {}),
        });
        if (generation !== chatGeneration.current) {
          const pending = picked.slice(result ? index + 1 : index);
          if (batchId && pending.length) releaseSolveBatch({ batchId, questions: pending.map((entry) => entry.n) });
          return;
        }
        if (result) {
          state.solved = position;
          continue;
        }
        if (solveAbortedRef.current) {
          // Durdurdu: çözümü başlamamış soruların kredisi iade (sunucu başlamış olanı ayırır), sorular kartta kalır.
          const unsolved = picked.slice(index);
          if (batchId) releaseSolveBatch({ batchId, questions: unsolved.map((entry) => entry.n) });
          state.queue.unshift(...unsolved);
          break;
        }
        // Bu soru çözülemedi (kredisi iade edildi): yeniden teklif edilir; toplu çözümde sıradakine geçilir.
        state.queue.push(item);
        if (!batchId) break;
      }
    } finally {
      if (generation === chatGeneration.current) sequenceBusyRef.current = false;
      sequencesRef.current.delete(key);
    }
    if (state.queue.length) {
      openSequence(state, sequenceOfferLine(state.total, state.queue.length, state.solved > 0));
    }
  }

  /** Yazılı sorular için "Sohbette sor": teklif ve balon kalkar, metin düz mesaj olarak gider. */
  function sequenceToChat(key: string, text: string) {
    sequencesRef.current.delete(key);
    setMessages((prev) => {
      const at = prev.findIndex((m) => m.card?.kind === "sequence" && m.card.key === key);
      if (at < 0) return prev;
      const copy = [...prev];
      copy.splice(at, 1);
      if (copy[at - 1]?.role === "user" && copy[at - 1]?.content === text) copy.splice(at - 1, 1);
      return copy;
    });
    void send(text, false, undefined, false, { welcomeAnswer: false });
  }

  /**
   * Soru PDF'i (ya da Word): sorular belge okunduktan sonra modelsiz ayrılır (`/api/ai/solve/questions`); en az iki
   * soru bulunursa teklif kartı, bulunamazsa belge sohbete "soruları sırayla çöz" isteğiyle gider.
   */
  async function solveDocumentQuestions(source: SolveSource, fileName: string) {
    const generation = chatGeneration.current;
    setMessages((prev) => [...prev, { role: "user", content: `📄 ${fileName} · Soruları sırayla çöz` }]);
    setLoading(true);
    setStatus("Dosyadaki sorular okunuyor…");
    let documentId: string | null = source instanceof File ? null : source.documentId;
    let questions: { n: string; text: string }[] = [];
    try {
      if (source instanceof File) documentId = await uploadAttachment(source);
      else {
        // Telefondan gelen belge de işlenir (işlenmişse istek hemen döner); yoksa sorular hiç okunmazdı.
        const remoteId = source.documentId;
        void import("@/lib/documents/process-session")
          .then(({ postDocumentProcess, requestDocumentProcessing }) =>
            requestDocumentProcessing({ documentId: remoteId, post: postDocumentProcess }),
          )
          .catch(() => {});
      }
      if (!documentId) throw new Error("Dosya yüklenemedi.");
      const deadline = Date.now() + DOCUMENT_QUESTIONS_WAIT_MS;
      while (Date.now() < deadline) {
        if (generation !== chatGeneration.current) return;
        const response = await fetch("/api/ai/solve/questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentId }),
        });
        const body = (await response.json().catch(() => ({}))) as { state?: string; questions?: { n: string; text: string }[] };
        if (!response.ok || body.state === "failed") break;
        if (body.state === "ready") {
          questions = Array.isArray(body.questions) ? body.questions : [];
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
      }
    } catch (error) {
      if (generation !== chatGeneration.current) return;
      setLoading(false);
      setStatus(null);
      pushAssistantError(error);
      return;
    }
    if (generation !== chatGeneration.current) return;
    setLoading(false);
    setStatus(null);
    if (questions.length >= 2) {
      openSequence(
        { total: questions.length, solved: 0, queue: questions, source: null, textMode: true },
        sequenceOfferLine(questions.length, questions.length, false),
      );
      return;
    }
    // Numaralı soru ayrılamadı: belge sohbete gider, öğretmen dosyadan çözer.
    await send("Bu dosyadaki soruları sırayla çöz.", false, documentId ?? undefined, true, {
      welcomeAnswer: false,
    });
  }

  /** "Ders yoluna dönüştür": dosya bir kez yüklenir, kurulum dosya ekli açılır (model çağrısı yok). */
  async function attachToPath() {
    if (generalUpload && /\.pdf$/i.test(pendingFile?.name ?? pendingRemote?.fileName ?? "")) {
      setLessonAttachment(pendingFile ? { file: pendingFile, fileName: pendingFile.name } : pendingRemote);
      return;
    }
    await attachToExam();
  }

  async function attachToExam() {
    const generation = chatGeneration.current;
    const file = pendingFile;
    const remote = pendingRemote;
    if (!file && !remote) return;
    const fileName = file?.name ?? remote?.fileName ?? null;
    clearPending();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: `📎 ${fileName ?? "Dosya"} · Ders yoluna dönüştür` }]);
    let documentId = remote?.documentId ?? null;
    if (!documentId && file) {
      setLoading(true);
      try {
        documentId = await uploadAttachment(file, { process: true });
      } catch (error) {
        if (generation === chatGeneration.current) pushAssistantError(error);
        return;
      } finally {
        if (generation === chatGeneration.current) setLoading(false);
      }
    }
    if (generation !== chatGeneration.current || !documentId) return;
    setMessages((prev) => [
      ...prev,
      {
        role: "assistant",
        content: "",
        card: {
          kind: "path",
          text: lessonPathCardText(fileName),
          action: lessonPathAction({ documentId, fileName, message: "" }),
        },
      },
    ]);
  }

  /** "Özetle ve test et": dosya sohbete özet + mini test isteğiyle gider. */
  async function summarizeAndQuiz() {
    const generation = chatGeneration.current;
    const file = pendingFile;
    const remote = pendingRemote;
    if (!file && !remote) return;
    const typed = input.trim();
    const prompt = typed || SUMMARIZE_AND_QUIZ_PROMPT;
    const image = file ? file.type.startsWith("image/") : Boolean(remote && isImageName(remote.fileName));
    clearPending();
    setInput("");
    setLoading(true);
    try {
      const documentId = remote?.documentId ?? (file ? await uploadAttachment(file) : null);
      if (generation !== chatGeneration.current) return;
      await send(prompt, false, documentId ?? undefined, true, {
        welcomeAnswer: false, singleImage: image,
      });
    } catch (error) {
      if (generation !== chatGeneration.current) return;
      setInput((draft) => draft || typed);
      if (file) attachPending(file);
      else if (remote) attachRemote(remote);
      toast.error(error instanceof Error ? error.message : "Dosya gönderilemedi.");
      setLoading(false);
    }
  }

  /** Eklenen dosyayla "Soruları sırayla çöz": fotoğraf çözücüye, belge soru listesine. */
  async function solveAttachedInOrder() {
    const file = pendingFile;
    const remote = pendingRemote;
    const text = input.trim();
    if (!file && !remote) return;
    clearPending();
    setInput("");
    const image = file ? file.type.startsWith("image/") : Boolean(remote && isImageName(remote.fileName));
    const source: SolveSource = file ?? remote!;
    if (image) {
      // Açık istek: soru çözülür (el yazısı kontrolüne geçilmez); düz "Gönder" kararı sunucuya bırakır.
      await solvePhoto(source, text, "solve");
      return;
    }
    await solveDocumentQuestions(source, file?.name ?? remote?.fileName ?? "Dosya");
  }

  /**
   * `process`: görsel de belge olarak işlenir (ders yoluna dönüştürülen not fotoğrafı). Verilmezse görsel yalnız bu
   * mesajın ekidir ve işlenmez (bugünkü gibi).
   */
  async function uploadAttachment(file: File, options: { process?: boolean } = {}): Promise<string | null> {
    // Ortak yükleme motoru (31 Ekim 2026): ağ dalgalanmasında aynı dosya 3 kez denenir; yükleme sürerken ekran uyanık.
    const generation = chatGeneration.current;
    const { uploadWithRetry } = await import("@/lib/documents/upload-engine");
    setAttaching((count) => count + 1);
    let uploaded: { documentId: string };
    try {
      uploaded = await uploadWithRetry(file);
    } finally {
      setAttaching((count) => count - 1);
    }
    if (options.process && file.type.startsWith("image/")) {
      void import("@/lib/documents/process-session")
        .then(({ postDocumentProcess, requestDocumentProcessing }) =>
          requestDocumentProcessing({ documentId: uploaded.documentId, post: postDocumentProcess }),
        )
        .catch(() => {});
    }
    if (!file.type.startsWith("image/")) {
      // 19 Ekim 2026: sohbetten yüklenen belge, öğrenci Belgelerim'i açana kadar "İşleniyor"da
      // kalıyordu (işleme yalnız sihirbazda ve belge sayfalarında ilerliyordu); Araçlar'da da
      // görünmüyordu. Şimdi yükleme biter bitmez arka planda işlenir. Sohbet ilk soruyu dosyanın
      // kendisinden cevaplar; mod da belgeli sohbete geçer.
      void import("@/lib/documents/process-session")
        .then(({ postDocumentProcess, requestDocumentProcessing }) =>
          requestDocumentProcessing({ documentId: uploaded.documentId, post: postDocumentProcess }),
        )
        .catch(() => {});
      if (generation === chatGeneration.current) {
        setUseDocuments(true);
        setDocumentsOnly(false);
      }
    }
    return uploaded.documentId;
  }

  async function send(
    text: string,
    advanced = false,
    imageDocumentId?: string,
    allowWhileLoading = false,
    /**
     * `contextPrepId`: ilk mesaj bir hazırlığın bağlamında gider (seçim sonraki çizimde gelir). `welcomeAnswer`
     * (öğretmen v3): öğrenme tercihi sorusuna verilen yanıt. Mobil karşılama yalnızca konu ister.
     */
    options?: { contextPrepId?: string; welcomeAnswer?: boolean; singleImage?: boolean },
  ) {
    if (documentUnavailable && !imageDocumentId) return;
    if (!text.trim() || (loading && !allowWhileLoading)) return;
    // Aynı anda ikinci istek yok (öneri çipine çift tık, art arda Enter): kilit istek bitince ya da hata olunca açılır.
    if (!sendLock.tryAcquire()) return;
    // Öğretmen v3: "Yanıtları sesli oku" açıksa ses öğesi gönderim dokunuşunda açılır (iOS kendiliğinden okumaya izin versin).
    if (v3 && autoSpeak) primeTutorVoice();
    const typed = typedRef.current;
    typedRef.current = null;
    // Tek seferlik fotoğraf yalnız bu isteğe aittir; açık belgeyi ve kilidini değiştirmez.
    const requestDocumentId = imageDocumentId ?? activeDocumentId.current;
    if (imageDocumentId && !options?.singleImage) {
      activeDocumentId.current = imageDocumentId;
      introDocumentId.current = undefined;
      activeDocumentTitle.current = pendingRemote?.documentId === imageDocumentId ? pendingRemote.fileName : pendingFile?.name;
      setUseDocuments(true);
      setDocumentsOnly(false);
      setContextGeneral(true);
      setDocumentUnavailable(false);
    }
    // Mobil karşılama öğrenme tarzı sormaz. “Fotosentez” gibi yalın konu adını da normal ders isteği olarak gönder.
    const welcomeAnswer = v3 && (options?.welcomeAnswer ?? (!nativeApp && !introDocumentId.current && messages.length > 0 && messages.every((item) => item.local)));
    if (v3) stopSpeaking();
    // Belgeyle konuşurken ders etiketi eklenmez: konu belgeden belli.
    const prefixed =
      variant === "parity" && showSubjectPicker && subject && !activeDocumentId.current && !options?.singleImage
        ? `[${subject}] ${text.trim()}`
        : text.trim();
    setLoading(true);
    setStatus(null);
    setInput("");
    if (!podcastActive.current) setVoiceOffer(null);
    const combined = allowDecks ? explanationDeckMessage(text) : null;
    const task = combined ?? text;
    const pdfDeck = allowDecks ? readPdfDeckCommand(task) : null;
    const podcast = allowDecks ? readPodcastCommand(task) : null;
    const deckCommand = pdfDeck ?? podcast ?? (allowDecks ? readDeckCommand(task) : null);
    let afterExplanation: DeckRequest | null = null;
    if (!deckCommand && decks.state?.status !== "loading") decks.dismiss?.();
    setMessages((prev) => [...prev, { role: "user", content: prefixed }]);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const isCurrent = () => controller === abortRef.current;
    let completed = false;
    let timedOut = false;
    // Sunucunun azami 300 saniyesinden sonra takılan bağlantıda gönderme kilidini bırak.
    const deadline = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 315_000);

    const startedAt = Date.now();
    if (v3) setWaitStartedAt(startedAt);
    // Öğretmen v3: karşılama, ana ekranda seçim yokken en son çalışılan hazırlığı anar; aynı hazırlık bağlam olarak gider
    // (sahipliği sunucu doğrular).
    const contextPrepId = resolveContextPrepId({
      ...sourceContext, explicit: options?.contextPrepId, documentId: requestDocumentId,
    });
    // Yüklemeden hemen sonra React henüz çizmemiş olabilir. İlk istek de yeniden deneme
    // gibi yükleme sırasında seçilen belge kipini taşımalı.
    const documentMode = imageDocumentId
      ? { useDocuments: !options?.singleImage, documentsOnly: false }
      : { useDocuments, documentsOnly };
    try {
      const { useDocuments, documentsOnly } = documentMode;
      const request = {
        message: combined ? SIMPLIFY_LAST_STEP : prefixed,
        actionCode: advanced && allowAdvanced ? "AI_CHAT_ADVANCED" : "AI_CHAT_STANDARD",
        conversationId: conversationId.current,
        useDocuments,
        documentsOnly: useDocuments ? documentsOnly : false,
        audience,
        imageDocumentId: requestDocumentId,
        ...(resetPdfSource.current && !useDocuments && !requestDocumentId ? { resetPdfSource: true } : {}),
        ...(requestDocumentId && requestDocumentId === introDocumentId.current && useDocuments && !documentsOnly &&
          !prepId && !contextPrepId ? { pdfIntro: true } : {}),
        prepId,
        contextPrepId: prepId ? undefined : (contextPrepId ?? undefined),
        mood: chatMood === DEFAULT_MOOD ? undefined : chatMood,
        tutorStyle: activeStyle,
        ...(welcomeAnswer ? { welcomeAnswer: true } : {}),
      };
      // Sunucu iletiyle birlikte belge, hazırlık, konuşma ve kipin tümünü karşılaştırır.
      const key = JSON.stringify(combined ? [request, text] : request);
      const pending = chatOperationIds.current;
      const operationId = pending && pending.key === key ? pending.id : crypto.randomUUID();
      chatOperationIds.current = {
        key, id: operationId, message: prefixed, welcomeAnswer, contextPrepId: request.contextPrepId,
        advanced: request.actionCode === "AI_CHAT_ADVANCED",
        singleImageId: options?.singleImage ? imageDocumentId : undefined,
      };
      const pdfId = (pdfDeck || podcast?.pdf) && useDocuments && !options?.singleImage &&
        (!activeDocumentTitle.current || /\.pdf$/iu.test(activeDocumentTitle.current)) ? requestDocumentId : undefined;
      const needsPdf = allowDecks && !pdfId && asksForPdfDeck(text);
      const unclearPodcast = allowDecks && !deckCommand && unclearPodcastRequest(task);
      if (unclearPodcast || (podcast?.pdf && !pdfId) || needsPdf || (allowDecks && !deckCommand && unclearDeckRequest(text))) {
        setMessages((prev) => [...prev, { role: "assistant",
          content: unclearPodcast ? "Podcast için tek bir PDF seçer misin veya konuyu açıkça yazar mısın?" :
            podcast?.pdf ? "Podcast için tek bir PDF seçer misin?" : needsPdf ? pdfDeckQuestion(pdfDeck) :
            "Konuyu, kart türünü ve tek bir sayı yazar mısın? Örneğin “Fotosentezden 5 doğru yanlış kartı oluştur”." }]);
        chatOperationIds.current = null;
        completed = true;
        return;
      }
      if (deckCommand) {
        // Öğrencinin tek isteği yalnızca deste tarifesine girer. Metin modeline
        // ikinci bir ücretli istek gitmez. PDF'nin yerine geçmiş dersi gönderme.
        const history = pdfId || deckCommand.topic ? [] : messages
          .filter((row) => !row.local && !row.isError && !row.deckRequest && row.content.trim())
          .slice(-8).map((row) => ({ role: row.role, text: row.content.trim().slice(0, 1000) }));
        if (!pdfId && !deckCommand.topic && !history.length && !contextGeneral && cockpitPrepId && cockpitPrepTitle) {
          history.push({ role: "user", text: cockpitPrepTitle.slice(0, 300) });
        }
        const original = messages.at(-1)?.deckRequest;
        const selected = pdfId ? { documentId: pdfId, ...(prepId ? { prepId } : {}) } : null;
        const deckRequest: DeckRequest = original && original.documentId === pdfId && original.prepId === selected?.prepId &&
          (original.operationId === operationId || (messages.at(-1)?.isError && original.message === text.trim()))
          ? original : { operationId: combined ? crypto.randomUUID() : operationId, message: text.trim(), history, ...selected };
        setVoiceDeck(false);
        if (!pdfId && (imageDocumentId || (useDocuments && documentsOnly))) {
          decks.dismiss?.();
          setMessages((prev) => [...prev, { role: "assistant", isError: true,
            content: "Dosyayı kullanmam için “Bu PDF’den” diyerek isteğini tekrar yazar mısın?" }]);
          chatOperationIds.current = null;
          completed = true;
          return;
        }
        const issue = deckCommand.kind === "podcast" ? null : deckIssue(deckCommand);
        const topic = pdfId ? "Seçili PDF" : resolveDeckTopic(deckCommand, history);
        if (issue || !topic || podcastActive.current || decks.state?.status === "loading") {
          const content = issue ?? (!topic ? "Hangi konu için hazırlayayım?" : "İlk isteğini takip edebilirsin. Yeni bir işlem başlatmadım.");
          setMessages((prev) => [...prev, { role: "assistant", content, local: true }]);
          chatOperationIds.current = null;
          completed = true;
          return;
        }
        if (!combined) {
          setVoiceOffer(deckRequest);
          chatOperationIds.current = null;
          completed = true;
          return;
        }
        afterExplanation = deckRequest;
      }
      const res = await duringChat(controller.signal, fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ operationId, ...request }),
      }));
      if (!isCurrent()) return;
      if (controller.signal.aborted) throw new Error(INCOMPLETE_REPLY);

      if (res.status === 402) {
        const payload = await duringChat(controller.signal, res.json().catch(() => ({})));
        if (!isCurrent()) return;
        setMessages((prev) => prev.slice(0, -1));
        if (typed) setInput((draft) => draft || typed);
        if (audience === "parent") {
          toast.error(
            payload.error ??
              "Ücretsiz Destek hakkın doldu. Plus gerekmez.",
          );
          return;
        }
        // Sunucunun kapısı (402 gövdesinde `gate`) yeni pencereyi açar; açmazsa (sağlayıcı yok, teklif yok) bugünkü kapı.
        if (openFromRefusal(payload, imageDocumentId ? "photo.solve" : "teacher.message")) return;
        setPaywallCode(typeof payload.code === "string" ? payload.code : null);
        setPaywall(true);
        return;
      }

      if (!res.ok || !res.body) {
        const payload = await duringChat(controller.signal, res.json().catch(() => ({})));
        throw new Error(payload.error ?? "Yanıt alınamadı.");
      }

      const newConversation = res.headers.get("X-Conversation-Id");
      // Sohbet kaydedilmemişse başlık boş geliyor; o durumda oy düğmesi de
      // çıkmıyor.
      const messageId = res.headers.get("X-Message-Id") || undefined;
      const sourceCount = Number(res.headers.get("X-Sources") ?? "0");
      // Hangi nottan geldiği "3 kaynak"tan anlamlı. Kaynak bulunamadığında
      // cevabın genel bilgi olduğunu yazıyoruz: eskiden bu sessizce geçiyordu.
      let sourceDoc = "";
      try {
        sourceDoc = decodeURIComponent(res.headers.get("X-Source-Doc") ?? "");
      } catch {
        sourceDoc = "";
      }
      const sourcePage = res.headers.get("X-Source-Page");
      const citation =
        sourceDoc && sourcePage
          ? `${sourceDoc} · s.${sourcePage}`
          : sourceDoc || (sourceCount ? `${sourceCount} kaynak` : "");
      // Model adı ve harcanan kredi öğrenciye yazılmıyor (29 Eylül 2026, kıyas ürünü
      // gibi yalnızca yüzde); kaynak bilgisi kalıyor.
      const sourceLabel = sourceCount
        ? `Kaynak: ${citation}`
        : useDocuments
          ? documentsOnly
            ? "belgede yok"
            : "genel bilgi"
          : "";
      setStatus(sourceLabel);

      setMessages((prev) => [...prev, { role: "assistant", content: "" }]);
      const maskSourceLabels = !useDocuments && !activeDocumentId.current;
      const display = (text: string) => {
        let assistant = text;
        if (maskSourceLabels) assistant = dropSourceLabels(assistant);
        return assistant;
      };
      // İlk istek ve yeni ek, bu gönderimi başlatan çizimde henüz görünmez.
      const replySuggestion = requestDocumentId && useDocuments
        ? lessonRecommendation(activeDocumentTitle.current, gradeLevel)
        : !firstRequest && !selectedPrepId && !requestDocumentId ? englishOpening(prefixed, gradeLevel) : suggestion;
      const replyTeacher = teacherCharacter(savedTeacher ?? teacherCharacterId ?? replySuggestion?.teacher).id;
      let thoughtMs: number | undefined;
      const renderReply = (content: string, id?: string, pdfSource?: string) => {
        if (thoughtMs == null && content.trim()) thoughtMs = Date.now() - startedAt;
        const fields = v3 ? { teacherId: replyTeacher, streamed: true, ...(thoughtMs != null ? { thoughtMs } : {}) } : {};
        setMessages((prev) => [...prev.slice(0, -1), { role: "assistant", content, id, pdfSource, ...fields }]);
      };
      const result = await readChatReply(res, controller.signal, (draft) => {
        if (isCurrent()) renderReply(display(draft));
      });
      if (!isCurrent()) return;
      const assistant = display(result.content);
      if (controller.signal.aborted || !assistant.trim()) throw new Error(INCOMPLETE_REPLY);
      const { trailer } = result;
      if (trailer) {
        const liveCitation = trailer.sourceDoc && trailer.sourcePage
          ? `${trailer.sourceDoc} · s.${trailer.sourcePage}`
          : trailer.sourceDoc || (trailer.sources ? `${trailer.sources} kaynak` : "");
        setStatus(trailer.sources ? `Kaynak: ${liveCitation}` : useDocuments ? (documentsOnly ? "belgede yok" : "genel bilgi") : "");
      }
      // İlk iletinin kimliğini de kesin yanıttan önce değiştirme. Yarım kalan ilk tur aynı istekle yinelenir.
      const savedConversation = trailer?.conversationId || newConversation;
      if (savedConversation) conversationId.current = savedConversation;
      const replyId = trailer?.messageId || messageId;
      const pdfSource = request.pdfIntro && (trailer?.sources ?? sourceCount) > 0
        ? pdfSourceLabel(trailer?.sourceDoc ?? sourceDoc, Number(trailer?.sourcePage ?? sourcePage))
        : undefined;
      renderReply(assistant, replyId, pdfSource);
      if (afterExplanation) setVoiceOffer(afterExplanation);
      if (v3) completedReadRef.current = { content: assistant, id: replyId };
      chatOperationIds.current = null;
      completed = true;
      // kıyas ürünü gibi: hesap sorusunda cevabın üstünde çözüm süresi.
      if (assistant.trim() && isProblemQuestion(text)) {
        const solvedMs = Date.now() - startedAt;
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last?.role === "assistant") copy[copy.length - 1] = { ...last, solvedMs };
          return copy;
        });
      }
      // Yardımcı sayaç ve depolama hataları tamamlanmış cevabı silmemeli.
      void refreshChatStreak();
      quotaNotice(imageDocumentId ? "photo.solve" : "teacher.message");
    } catch (error) {
      if (!isCurrent() || completed) return;
      setStatus(null);
      if (controller.signal.aborted && !timedOut) {
        // Kesilmiş taslak doğrulanmış bir cevap değildir. Okuma ve ders özeti onu kullanmamalı.
        pushAssistantError(new Error("Yanıt durduruldu."));
        return;
      }
      pushAssistantError(timedOut ? new Error(INCOMPLETE_REPLY) : error);
    } finally {
      window.clearTimeout(deadline);
      const current = isCurrent();
      if (current) abortRef.current = null;
      if (current) setLoading(false);
      sendLock.release();
    }
  }

  function stopGeneration() {
    abortRef.current?.abort();
  }

  // Onay bekleyen veya iptal edilen görev yanıtsız bir sohbet sorusu değildir.
  // Eski sesli komutlar da "Tekrar sor" ile yeniden satın alınmamalı.
  function isStudyTask(content: string) {
    if (!allowDecks) return false;
    const text = displayUserText(content);
    return Boolean(readDeckCommand(text) || asksForPdfDeck(text) || readPodcastCommand(text) || explanationDeckMessage(text));
  }

  function regenerateLast() {
    if (loading || sendLock.held) return;
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser?.content) return;
    const last = messages.at(-1);
    if (!last?.deckRequest && isStudyTask(lastUser.content)) return;
    if (last?.deckRequest) {
      if (decks.state?.status === "loading") return;
      // Yenileme ilk isteği ve onun işlem kimliğini taşır. Yeni bir sohbet başlatmaz.
      void decks.start(last.deckRequest).then((result) => {
        if (!last.isError) return;
        setMessages((prev) => prev.at(-1) !== last ? prev : [...prev.slice(0, -1), {
          ...last, isError: result.status === "error",
          content: result.status === "ready" ? result.deck.cards.length + " kartın hazır." : result.message,
        }]);
        if (result.status === "ready" && chatOperationIds.current?.id === last.deckRequest?.operationId) {
          chatOperationIds.current = null;
        }
      });
      return;
    }
    setMessages((prev) => {
      const next = [...prev];
      while (next.length && next[next.length - 1]?.role === "assistant") {
        next.pop();
      }
      if (next.length && next[next.length - 1]?.role === "user") {
        next.pop();
      }
      return next;
    });
    // Faz 11 (21 Kasım 2026, bütün kiplerde): kayıtlı mesaj ders etiketini ("[Ders] …") zaten taşıyor; `send` yeniden
    // eklerse soru iki etiketle gidiyordu. Etiket yalnız `send` yeniden ekleyecekse atılır.
    const relabels = variant === "parity" && showSubjectPicker && Boolean(subject) && !activeDocumentId.current;
    const pending = chatOperationIds.current;
    const retry = pending?.message === lastUser.content ? pending : null;
    const image = retry?.singleImageId;
    void send(relabels && !image ? displayUserText(lastUser.content) : lastUser.content,
      retry?.advanced ?? false, image, false, retry ? {
        welcomeAnswer: retry.welcomeAnswer, contextPrepId: retry.contextPrepId, singleImage: Boolean(image),
      } : undefined);
  }

  // Sesli sohbette yeni cevap bitince sesli okunur, sonra yeniden dinlenir.
  useEffect(() => {
    if (!voiceMode || loading) return;
    const index = messages.length - 1;
    const last = messages[index];
    if (!last || last.role !== "assistant" || last.isError || !last.content.trim()) return;
    if (spokenIndexRef.current >= index) return;
    spokenIndexRef.current = index;
    const plain = plainForSpeech(last.content);
    if (!plain) return;
    setTalking(true);
    speakTurkish(plain, {
      onEnd: () => {
        setTalking(false);
        if (voiceModeRef.current) startVoiceInput();
      },
      onError: () => setTalking(false),
    });
    // startVoiceInput her çizimde yeniden kuruluyor; tetikleyici yalnızca yeni cevap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceMode, loading, messages]);

  // Sayfadan çıkınca mikrofon ve ses kapanır.
  useEffect(
    () => () => {
      voiceModeRef.current = false;
      stopSpeech();
    },
    [],
  );

  const hasComposerPayload = Boolean(input.trim() || pendingFile || pendingRemote);
  // kıyas ürününde "Konuş" yazma kutusunda hep duruyor; ilk cevabı beklemiyor.
  const showExamTalk = examChrome && (!hasComposerPayload || voiceMode);
  const showExamSend = examChrome && (hasComposerPayload || loading);

  const showMinimalEmpty = isMinimalSor && messages.length === 0 && !loading;
  const showMinimalMessages = isMinimalSor && (messages.length > 0 || loading);
  const showParityEmpty = isParitySor && messages.length === 0 && !loading;
  const showParityThread = isParitySor && (messages.length > 0 || loading);
  /** Ana ekran göstergesi (13 Kasım 2026): boş ekranda beş parça, yazma alanı ince çubuk. */
  // Ek seçilince (fotoğraf, dosya) ana ekran kalkar, yazma alanı ve üç niyet görünür.
  const mobileHomeMode = Boolean(mobileHome) && showParityEmpty && !examChrome && !pendingFile && !pendingRemote;
  const cockpitMode = Boolean(homeCockpit) && showParityEmpty && !examChrome && !mobileHomeMode;
  // Öğretmen v3'te ana ekranda da sohbetin kapsülü (30 Kasım 2026, sadeleştirme): ince çubuk ve geniş kutu yok.
  const slimComposer = cockpitMode && !wideComposer && !v3;

  // Geniş kutu açılınca yazma alanına odaklan; ince çubuk dışarı tıklanınca ve boşken geri döner.
  useEffect(() => {
    if (!cockpitMode || !wideComposer) return;
    composerRef.current?.focus();
    const collapse = (event: PointerEvent) => {
      if (composerZoneRef.current?.contains(event.target as Node)) return;
      // Yazma kutusunun açtığı pencereler (ders seçimi, yükleme, tablo) kutuyu kapatmaz.
      if ((event.target as Element | null)?.closest?.('[role="dialog"], [aria-modal="true"]')) return;
      // Dikte sürerken kutu açık kalır: yazıya çevrilen ses kutuya düşer.
      if (input.trim() || pendingFile || pendingRemote || listening || transcribing) return;
      setWideComposer(false);
    };
    const onKey = (event: KeyboardEvent) => {
      // Açık menüyü kapatan Esc kutuyu da kapatmasın (menü kendi Esc'ini önce yakalar ve işaretler).
      if (event.defaultPrevented) return;
      if (event.key !== "Escape" || input.trim() || pendingFile || pendingRemote || listening || transcribing) return;
      setWideComposer(false);
    };
    document.addEventListener("pointerdown", collapse);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", collapse);
      window.removeEventListener("keydown", onKey);
    };
  }, [cockpitMode, wideComposer, input, pendingFile, pendingRemote, listening, transcribing]);

  // Araç tepsisi: Escape ve dışarı tıklama kapatır.
  useEffect(() => {
    if (!toolsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setToolsOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (composerZoneRef.current?.contains(event.target as Node)) return;
      setToolsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [toolsOpen]);

  // Üst çubuktaki "Başla" (ana ekran): öğretmen ilk sözü söyler, yazma alanı açılır (model çağrısı yok).
  useEffect(() => {
    if (examChrome || !isParitySor) return;
    const onStart = (event: Event) => {
      // Dinlendiğini bildirir: kabuk başka sayfaya (ana ekrana) gitmez.
      event.preventDefault();
      // Öğretmen v3: karşılama ekranı açılır (ilk sözün metni karşılamanın kendisinde).
      if (v3 && messages.length === 0) {
        openWelcome();
        return;
      }
      if (startGreeting && messages.length === 0) {
        setMessages([{ role: "assistant", content: startGreeting, local: true }]);
      }
      window.setTimeout(() => composerRef.current?.focus(), 0);
    };
    window.addEventListener(HOME_START_EVENT, onStart);
    return () => window.removeEventListener(HOME_START_EVENT, onStart);
    // openWelcome her çizimde yeniden kuruluyor; tetikleyiciler aşağıdakiler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examChrome, isParitySor, startGreeting, messages.length, v3]);

  // Mobil ana ekranın soru çubuğundaki mikrofon (T-1): sesli görüşme aynı dokunuşta açılır (iOS sesi ancak dokunuşla
  // başlatır). Yalnız öğretmen v3'te (sesli görüşme orada); dinlemiyorsak çubuk yazılı sohbeti açar.
  useEffect(() => {
    if (!v3) return;
    const onVoice = (event: Event) => {
      event.preventDefault();
      startLiveTalk();
    };
    window.addEventListener(HOME_VOICE_EVENT, onVoice);
    return () => window.removeEventListener(HOME_VOICE_EVENT, onVoice);
    // Dış ses düğmesi de güncel yazma ve görüşme durumunu görmeli.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v3, loading, liveOn, prepId, selectedPrepId, selectedPrepTitle, useDocuments, documentsOnly, documentUnavailable, initialDocumentTitle, pendingFile, pendingRemote, attaching]);

  // Paylaşım yalnız taslağa eklenir. Devam eden konuşmayı veya seçili dosyayı değiştirme.
  useEffect(() => {
    if (!isParitySor || examChrome || loading || liveOn || listening || transcribing || attaching || pendingFile || pendingRemote) return;
    const receive = (event: Event) => {
      const file = (event as CustomEvent<File>).detail;
      if (event.defaultPrevented || !(file instanceof File)) return;
      attachPending(file);
      event.preventDefault();
    };
    window.addEventListener(SHARE_DRAFT_EVENT, receive);
    return () => window.removeEventListener(SHARE_DRAFT_EVENT, receive);
    // attachPending yalnız mevcut önizlemeyi okur, kalanları setter ile günceller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isParitySor, examChrome, loading, liveOn, listening, transcribing, attaching, pendingFile, pendingRemote, pendingPreview]);

  // "+" sayfasının "Öğretmenine gönder" satırları (10 Aralık 2026, PR-4B): aynı dokunuşta kamera ya da galeri açılır;
  // başka sayfadan gelindiyse (dokunuş yok) dosya penceresi açılır. "Soru yaz" öğretmenin ilk sözünü açar.
  useEffect(() => {
    if (examChrome || !isParitySor) return;
    const onSend = (event: Event) => {
      const detail = (event as CustomEvent<HomeSendDetail>).detail;
      if (!detail) return;
      event.preventDefault();
      if (detail.kind === "yaz") {
        window.dispatchEvent(new Event(HOME_START_EVENT));
        return;
      }
      if (detail.arrived || detail.kind === "dosya") {
        setUploadOpen(true);
        return;
      }
      if (detail.kind === "kamera") cameraInputRef.current?.click();
      else fileInputRef.current?.click();
    };
    window.addEventListener(HOME_SEND_EVENT, onSend);
    return () => window.removeEventListener(HOME_SEND_EVENT, onSend);
  }, [examChrome, isParitySor]);

  // Öneri çipleri yalnızca dolu, hatasız bir yanıtın ardından çıkıyor:
  // yazarken, hata ekranında ya da kullanıcı sırasındayken görünmüyor.
  function setRating(index: number, rating: Rating) {
    setMessages((prev) =>
      prev.map((item, i) => (i === index ? { ...item, rating } : item)),
    );
  }

  const lastMessage = messages[messages.length - 1];
  const lastIsAnswer =
    lastMessage?.role === "assistant" &&
    !lastMessage.isError &&
    !lastMessage.local &&
    lastMessage.content.trim().length > 0;
  /** PROMPT-V2 §8: son yanıt bir soruyla bitiyorsa yazma alanı "Cevabını yaz" der (yalnız teacher.v2, ana sohbet). */
  const answerPlaceholder =
    v2Main && lastIsAnswer && !loading && splitFinalQuestion(lastMessage.content) ? "Cevabını yaz" : null;

  // Jenerik "yükleniyor" yerine ne beklediğini söylüyor — kıyas ürünündeki "Çözüm
  // arıyor" gibi. Ekstra istek yok, yalnızca zaten elimizdeki duruma göre metin.
  const thinkingLabel = solveStage
    ? SOLVE_STAGE_LABEL[solveStage]
    : activeDocumentId.current
    ? "Belgeni inceliyor…"
    : useDocuments
      ? "Notunu tarıyor…"
      : "Düşünüyor…";

  /* ---------------------------------------------- Öğretmen v3 ---------------------------------------------- */

  /*
    Merkezi Kredi (3 Aralık 2026, Burhan): sesin paket kilidi yok. "Yanıtları sesli oku" ve canlı sesli öğretmen kredisi
    yeten herkese açık; kredi yetmezse sunucu 402 `INSUFFICIENT_CREDITS` döner ve ortak "Yetersiz Kredi" penceresi açılır.
  */

  function stopSpeaking() {
    speakTokenRef.current += 1;
    completedReadRef.current = null;
    stopReadingRef.current = null;
    stopSpeech();
    stopTutorVoice();
    setSpeakingIndex(null);
  }

  function voiceProblem(problem: TutorVoiceProblem) {
    // Kredi yetmedi (eski sekmenin "premium_required"ı da aynı anlama gelir): ortak "Yetersiz Kredi" penceresi.
    if (problem === "premium_required" || problem === "insufficient_credits") {
      setPaywallCode("INSUFFICIENT_CREDITS");
      setPaywallName(AUTO_SPEAK_GATE_NAME);
      setPaywall(true);
    } else toast.error("Ses şu an gelmedi", { description: "Biraz sonra yeniden dene." });
  }

  /**
   * Yanıtı öğretmenin doğal sesiyle okur (öğretmen v3): sunucu simgeleri Türkçe okunuşa çevirip öğretmen üslubunda
   * seslendirir. Tarayıcının robot sesi bu yolda kullanılmaz; aynı yanıt ikinci kez bellekten çalar.
   */
  function speakReply(index: number, content: string) {
    const text = v3PlainText(content);
    stopSpeaking();
    if (!text) return;
    const token = speakTokenRef.current;
    setSpeakingIndex(index);
    const done = () => {
      if (speakTokenRef.current !== token) return;
      setSpeakingIndex((current) => (current === index && speakTokenRef.current === token ? null : current));
    };
    stopReadingRef.current = playTutorVoice(text, {
      onEnd: done,
      onProblem: (problem) => {
        if (speakTokenRef.current !== token) return;
        done();
        voiceProblem(problem);
      },
    });
  }

  function toggleSpeakReply(index: number, content: string) {
    if (speakingIndex === index) {
      stopSpeaking();
      return;
    }
    primeTutorVoice();
    speakReply(index, content);
  }

  function toggleAutoSpeak() {
    setAutoSpeak((current) => {
      const next = !current;
      writeAutoSpeak(next);
      if (next) primeTutorVoice();
      else stopSpeaking();
      return next;
    });
  }

  // Yükleme bittiğinde yalnızca bu turda kesinleşmiş yanıtı bir kez oku.
  // Başarısız dosya yüklemesi de loading değerini değiştirir, yeni yanıt üretmez.
  useEffect(() => {
    if (loading || !completedReadRef.current) return;
    const reply = completedReadRef.current;
    completedReadRef.current = null;
    if (!v3 || !autoSpeak || liveOn || liveTalkSlot || listening || transcribing) return;
    const index = messages.length - 1;
    const last = messages[index];
    if (!last || last.role !== "assistant" || last.isError || last.local || !last.streamed ||
        last.id !== reply.id || last.content !== reply.content || !last.content.trim()) return;
    speakReply(index, last.content);
    // Yeni bir mesaj veya yükleme durumu dışında tekrar okumayı tetikleme.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, messages]);

  // Sayfadan çıkınca okunan ses durur.
  useEffect(
    () => () => {
      speakTokenRef.current += 1;
      completedReadRef.current = null;
      stopReadingRef.current?.();
      stopReadingRef.current = null;
    },
    [],
  );

  // A private history check must not tear down an ongoing call, reply or recording.
  if (!liveOn && !loading && restore.view !== "open") {
    return restore.view === "checking" ? <p role="status">Geçmiş doğrulanıyor…</p> :
      <div role="alert">Sohbet doğrulanamadı. <button type="button" className="min-h-11 px-3" onClick={restore.retry}>Tekrar dene</button></div>;
  }

  /** Öğretmenin ilk sözü (model çağrısı yok): v3'te karşılama ekranı açılır. */
  function openWelcome() {
    setMessages([{ role: "assistant", content: startGreeting ?? "", local: true }]);
    focusComposerSoon();
  }

  /**
   * Yazma alanına odak. Öğretmen v3'te dokunmatik ekranda klavye kendiliğinden açılmaz (karşılamanın haplarını
   * örtmesin); yalnız fare/klavye kullanılan ekranda odaklanır.
   */
  function focusComposerSoon() {
    if (v2Main) {
      try {
        if (!window.matchMedia("(pointer: fine)").matches) return;
      } catch {
        return;
      }
    }
    window.setTimeout(() => composerRef.current?.focus(), 0);
  }

  /**
   * Öğretmen v3: "Konuş" sesli dersi açar (yazılı yanıt sürüyorsa önce durur, sesli okuma susar). Merkezi Kredi (3 Aralık
   * 2026, Burhan): paket kilidi yok; kredisi bir dakikaya (15 Kredi) yeten herkes konuşur. Bakiye yetmiyorsa sunucu
   * açılışta 402 `INSUFFICIENT_CREDITS` verir (kredi düşmez), çubuk "Kredi al" der; o düğme yetersiz kredi penceresini açar.
   */
  function startLiveTalk() {
    if (loading || liveOn || sendLock.held || documentUnavailable) return;
    if (podcastActive.current) { toast.info("Önce açık podcast isteğini tamamla."); return; }
    // Henüz gönderilmemiş ek varken dışarıdan gelen mikrofon olayı eski kaynakla görüşme açmasın.
    if (pendingFile || pendingRemote || attaching > 0) return;
    stopSpeaking();
    // İlk ses hazırlığı açık onay dokunuşunda, useRealtimeTutor.start içinde yapılır.
    void loadRealtimeParts().catch(() => undefined);
    sessionTeacher.current = teacherCharacterInfo.id;
    liveEntriesRef.current = [];
    setLiveEntries([]);
    setVoiceOffer(null);
    setVoiceDeck(false);
    setLiveSource(resolveVoiceSource({
      prepId,
      contextPrepId: selectedPrepId,
      contextTitle: selectedPrepTitle,
      documentId: useDocuments ? activeDocumentId.current : undefined,
      documentTitle: activeDocumentId.current === initialDocumentId ? initialDocumentTitle : undefined,
      documentsOnly: useDocuments && documentsOnly,
    }));
  }

  /** Sesli ders bitti: kaydedilen konuşma sohbetin mesajlarına eklenir, yazma kapsülü geri gelir. */
  function endLiveTalk(result: RealtimeEndResult) {
    if (!podcastActive.current) setVoiceOffer(null);
    const saved = result.conversationId && result.transcriptSaved !== false ? liveEntriesToMessages(liveEntriesRef.current) : [];
    if (result.conversationId) conversationId.current = result.conversationId;
    if (saved.length) {
      const teacherId = sessionTeacher.current ?? teacherCharacterInfo.id;
      setMessages((current) => [
        ...current.filter((item) => !item.local),
        ...saved.map((item) => ({ role: item.role, content: item.content, teacherId, voiceHistory:true })),
      ]);
    }
    // Görüşme sonu kısayolları: kayıtlı konuşmadan Kartlar ve Konu Testi (tıklanana kadar 0 Kredi).
    const last = saved[saved.length - 1];
    setVoiceRecap(result.conversationId && last ? { conversationId: result.conversationId, lastContent: last.content } : null);
    liveEntriesRef.current = [];
    setLiveEntries([]);
    setLiveSource(null);
  }

  function continueWriting(result: RealtimeEndResult) {
    // Telefonda klavye için yazma alanı aynı dokunuşta yeniden kurulup odaklanmalı.
    flushSync(() => {
      if (!prepV3 && !messages.length && !liveEntriesRef.current.length) openWelcome();
      endLiveTalk(result);
    });
    composerRef.current?.focus();
  }

  /** Sohbetten çıkış: öğretici yanıt varsa önce "Bugün öğrendiklerin" (madde yoksa doğrudan çıkış). */
  function leaveThread(kind: "back" | "new") {
    abortRef.current?.abort();
    stopSpeaking();
    // Sesli ders sürüyorsa çubuk kalkınca oturum kapanır ve sunucuda kaydedilir; söylenenler özete de girer.
    const live: Message[] = liveEntriesToMessages(liveEntriesRef.current).map(({ role, content }) => ({ role, content }));
    if (liveOn) {
      liveEntriesRef.current = [];
      setLiveEntries([]);
      setLiveSource(null);
    }
    const complete = loading && sendLock.held && messages.at(-1)?.role === "assistant" ? messages.slice(0, -1) : messages;
    const replies = [...complete, ...live]
      .filter((item) => item.role === "assistant" && !item.local && !item.isError && item.content.trim())
      .map((item) => item.content);
    const items = replies.length ? lessonRecapItems(replies) : [];
    if (items.length) {
      setRecap({ items, kind });
      return;
    }
    finishLeave(kind);
  }

  function finishLeave(kind: "back" | "new") {
    setRecap(null);
    resetParityThread();
    if (kind === "new") openWelcome();
  }

  /** Saat düğmesi: geçmiş paneli dinliyorsa o açar; yoksa Geçmiş konuşmalar sayfası. */
  function openHistoryFromBar() {
    const event = new CustomEvent<TutorHistoryDetail>(TUTOR_HISTORY_EVENT, {
      cancelable: true,
      detail: { opener: historyButtonRef.current },
    });
    window.dispatchEvent(event);
    if (!event.defaultPrevented) router.push("/sohbetler");
  }

  /** "Kaldığımız yerden devam edelim": aynı konuşmanın içinde sürer (öğretmen geçmişi okur, ekran sade kalır). */
  function resumeFrom(offer: ResumeOffer) {
    if (offer.conversationId) conversationId.current = offer.conversationId;
    void send(offer.prompt, false, undefined, false, { welcomeAnswer: false });
  }

  /** Faz 11: eklenen fotoğrafla iki seçim; düz "Gönder" bugünkü gibi çözücüye gider ve sunucu kendisi karar verir. */
  async function sendPhotoIntent(intent: "solve" | "check") {
    const file = pendingFile;
    const remote = pendingRemote;
    const source =
      file && file.type.startsWith("image/") ? file : remote && isImageName(remote.fileName) ? remote : null;
    if (!source) return;
    if (!composerLock.tryAcquire()) return;
    try {
      const text = input.trim();
      clearPending();
      setInput("");
      await solvePhoto(source, text, intent);
    } finally {
      composerLock.release();
    }
  }

  /** Eklenen görsel (bilgisayardan ya da telefondan): "Soruyu çöz / Çözümümü kontrol et" seçimleri gösterilir. */
  const pendingIsImage = Boolean(
    pendingFile?.type.startsWith("image/") || (pendingRemote && isImageName(pendingRemote.fileName)),
  );

  /** Niyet çipinin işi yazma kapsülüyle aynı kilitle (çift dokunuş iki istek açmasın). */
  async function runIntent(task: () => Promise<void>) {
    if (!composerLock.tryAcquire()) return;
    try {
      await task();
    } finally {
      composerLock.release();
    }
  }

  /**
   * Ek yüklenince üç niyet (30 Kasım 2026, Sor ekranı orkestrasyonu; yalnız öğretmen v3). Fotoğrafta: Soruları sırayla
   * çöz, Çözümümü kontrol et, Ders yoluna dönüştür. Belgede: Soruları sırayla çöz, Ders yoluna dönüştür, Özetle ve test
   * et. Düz "Gönder" bugünkü gibi (fotoğraf çözücüye, belge sohbete).
   */
  const intentChips =
    pendingFile || pendingRemote ? (
      <div className="cx-v3-photo-intents" role="group" aria-label="Dosyayla ne yapalım?">
        <button type="button" className="cx-v3-chip" disabled={loading} onClick={() => void runIntent(solveAttachedInOrder)}>
          Soruları sırayla çöz
        </button>
        {pendingIsImage ? (
          <button type="button" className="cx-v3-chip" disabled={loading} onClick={() => void sendPhotoIntent("check")}>
            Çözümümü kontrol et
          </button>
        ) : null}
        <button type="button" className="cx-v3-chip" disabled={loading} onClick={() => void runIntent(attachToPath)}>
          Ders yoluna dönüştür
        </button>
        {pendingIsImage ? null : (
          <button type="button" className="cx-v3-chip" disabled={loading} onClick={() => void runIntent(summarizeAndQuiz)}>
            Özetle ve test et
          </button>
        )}
      </div>
    ) : null;

  function appendTranscript(text: string) {
    if (!text.trim()) return;
    setInput((prev) => mergeTranscript(prev, text));
  }

  /** Sesli sohbette söylenen doğrudan gönderilir; değilse kutuya yazılır. */
  function handleTranscript(text: string) {
    if (!text.trim()) return;
    if (voiceModeRef.current) void send(text);
    else appendTranscript(text);
  }

  function stopVoiceMode() {
    voiceModeRef.current = false;
    setVoiceMode(false);
    stopSpeech();
    setTalking(false);
    recognizerRef.current?.stop();
    const recorder = recorderRef.current;
    if (recorder) {
      recorderRef.current = null;
      setListening(false);
      void recorder.stop();
    }
  }

  function toggleVoiceMode() {
    if (voiceModeRef.current) {
      stopVoiceMode();
      return;
    }
    stopSpeech();
    voiceModeRef.current = true;
    setVoiceMode(true);
    // Açılmadan önceki cevaplar sesli okunmaz; mod yeni soruyla başlar.
    spokenIndexRef.current = messages.length - 1;
    startVoiceInput();
  }

  /**
   * Kaydı bitirir ve sunucuda çözümletir. Sessizlikle kendiliğinden de,
   * mikrofona ikinci kez dokunularak da buraya geliniyor.
   */
  async function finishRecording() {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null;
    setListening(false);
    setTranscribing(true);
    try {
      const blob = await recorder.stop();
      if (!blob) return;
      const text = await transcribe(blob);
      if (text) handleTranscript(text);
      else {
        toast.error("Sesi çözümleyemedim", {
          description: "Bir kez daha dener misin?",
        });
      }
    } finally {
      setTranscribing(false);
    }
  }

  /**
   * Mikrofon: önce tarayıcının kendi tanıması, olmazsa sunucu çözümlemesi.
   *
   * Sıra bilerek böyle. Tarayıcı tanıması Chrome'da anında ve bedava çalışıyor;
   * yükleme beklemesi ve API bedeli yok. Safari ve Firefox'ta ise hiç yok — o
   * öğrenciler için `MediaRecorder` + sunucu çözümlemesi devreye giriyor.
   * Sunucu tarafı Plus'a kapalı olduğundan ücretsiz katmandaki bir Safari
   * kullanıcısına "yakında" demek yerine gerçeği söylüyoruz.
   */
  function startVoiceInput() {
    // İkinci dokunuş her iki yolda da dinlemeyi bitirir; buton "Kaydı bitir"
    // yazdığında gerçekten bitiriyor olmalı.
    if (recorderRef.current) {
      void finishRecording();
      return;
    }
    if (recognizerRef.current) {
      recognizerRef.current.stop();
      return;
    }
    if (listening || transcribing) return;
    if (v3) stopSpeaking();

    const recognizer = createRecognizer();
    if (recognizer) {
      recognizer.interimResults = false;
      recognizerRef.current = recognizer;
      setListening(true);
      recognizer.onresult = (event) => {
        handleTranscript(event.results[0]?.[0]?.transcript ?? "");
      };
      recognizer.onerror = () => {
        recognizerRef.current = null;
        setListening(false);
      };
      recognizer.onend = () => {
        recognizerRef.current = null;
        setListening(false);
      };
      recognizer.start();
      return;
    }

    if (!isRecordingSupported()) {
      toast.error("Mikrofon kullanılamıyor", {
        description: "Bu tarayıcı ses kaydını desteklemiyor.",
      });
      return;
    }
    void (async () => {
      const recorder = await startRecording({
        onAutoStop: () => void finishRecording(),
      });
      if (!recorder) {
        toast.error("Mikrofona erişemedim", {
          description: "Tarayıcı iznini kontrol eder misin?",
        });
        return;
      }
      recorderRef.current = recorder;
      setListening(true);
    })();
  }

  /**
   * Kaynak kilidi. Öğrencinin hangi bilgiden cevap aldığını her mesajdan
   * önce görmesi gerekiyor; bu yüzden bestecinin üstünde durur, ayarlarda
   * değil. Üç durum: yalnızca belgem, belgem + genel bilgi, genel sohbet.
   */
  const showSourceMode = hasDocuments || Boolean(initialDocumentId);
  const documentNotice = documentUnavailable ? (
    <div className="flex flex-wrap items-center justify-center gap-2 p-2 text-sm" role="alert">
      <span>Seçtiğin belgeye erişemedim. Yeni bir belge ekle veya Genel’e geç.</span>
      <Button type="button" size="sm" variant="secondary" onClick={chooseGeneral}>Genel’e geç</Button>
    </div>
  ) : null;
  function renderSourceMode(compact = false) {
    if (!showSourceMode) return null;
    const on = "rounded-full bg-action/20 px-3 py-1 font-semibold text-amber-100";
    const off = "rounded-full px-3 py-1 text-[var(--cs-muted)] hover:text-[var(--cs-text)]";
    return (
      <div
        className={cn(
          "cp-sor-source-mode flex min-w-0 max-w-full flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs",
          compact ? "mb-2 justify-center" : "mb-2 gap-2 px-3 py-2",
        )}
        role="group"
        aria-label="Kaynak modu"
      >
        <button
          type="button"
          className={useDocuments && documentsOnly ? on : off}
          aria-pressed={useDocuments && documentsOnly}
          aria-label="Yalnızca belgem"
          onClick={() => {
            setUseDocuments(true);
            setDocumentsOnly(true);
          }}
        >
          <span className="cp-source-full" aria-hidden>🔒 Yalnızca belgem</span>
          <span className="cp-source-short" aria-hidden>📄 Yalnız Belgem</span>
        </button>
        <button
          type="button"
          className={useDocuments && !documentsOnly ? on : off}
          aria-pressed={useDocuments && !documentsOnly}
          aria-label="Belgem + genel bilgi"
          onClick={() => {
            setUseDocuments(true);
            setDocumentsOnly(false);
          }}
        >
          <span className="cp-source-full" aria-hidden>🌐 Belgem + genel bilgi</span>
          <span className="cp-source-short" aria-hidden>📄+🌐 Belgem + Genel</span>
        </button>
        <button
          type="button"
          className={
            !useDocuments
              ? "rounded-full bg-white/10 px-3 py-1 font-semibold text-[var(--cs-text)]"
              : off
          }
          aria-pressed={!useDocuments}
          aria-label="Genel sohbet"
          onClick={chooseGeneral}
        >
          <span className="cp-source-full" aria-hidden>Genel sohbet</span>
          <span className="cp-source-short" aria-hidden>🌐 Genel</span>
        </button>
      </div>
    );
  }

  /** Hata balonunun altındaki tek çıkış: aynı soruyu yeniden gönder. */
  function renderRetry(index: number) {
    if (index !== messages.length - 1 || loading) return null;
    const prior = messages.slice(0, index).findLast(row => row.role === "assistant" && !row.isError && !row.local &&
      !row.deckRequest && !row.solve && row.content.trim());
    return (
      <>
      <OfflineReview text={prior?.content} />
      <button
        type="button"
        className="mt-2 inline-flex min-h-[2.25rem] items-center rounded-full border border-white/15 px-3 text-xs font-semibold text-[var(--cs-text)] hover:border-amber-400/50"
        onClick={regenerateLast}
      >
        Tekrar dene
      </button>
      </>
    );
  }

  /**
   * "Tahtada anlat" (11 Aralık 2026): yazı alanında soru varken ve ek yokken kapsülün üstünde tek çip; soru tahtaya
   * taşınır (tahta sayfası, 5 Kredi düğmede yazılı). Seçili hazırlık varsa tahta öğrencinin notuna dayanır.
   */
  function openBoard(question?: string) {
    primeBoardAudio();
    router.push(boardHref({
      question: (question ?? input).trim() || null, prepId: selectedPrepId ?? null, fromPath: pathname,
      source: !selectedPrepId && introDocumentId.current ? "pdf" : null,
    }));
  }
  const boardChip =
    !pendingFile && !pendingRemote && input.trim().length >= 2 && !loading ? (
      <div className="cx-v3-photo-intents" role="group" aria-label={BOARD_COPY.title}>
        <button type="button" className="cx-v3-chip" onClick={() => openBoard()} data-board-chip>
          <Presentation aria-hidden className="cx-v3-chip-icon" />
          {BOARD_COPY.chip}
        </button>
      </div>
    ) : null;

  /** Öğretmen v3: eklenen dosyanın önizlemesi ve niyet çipleri (ana ekranda ve sohbette aynı). */
  const attachmentChoice = lessonAttachment && <AttachmentLessonDialog attached={lessonAttachment} request={input.trim()}
    onReady={generalUpload === "teacher" ? documentId => {
      activeDocumentId.current = documentId;
      introDocumentId.current = documentId;
      activeDocumentTitle.current = lessonAttachment.fileName;
      setContextGeneral(true);
      setUseDocuments(true);
      setDocumentsOnly(false);
      setDocumentUnavailable(false);
      clearPending();
      setLessonAttachment(null);
      // Dosya önizlemesi kapanınca mobil ana ekran taslağı tekrar gizlemesin.
      // İlk dersin yerel selamı yalnız boş sohbette açılır. Gönderim öğrenciye ait.
      if (!messages.length && !prepId && !examChrome) openWelcome();
      typedRef.current = null;
      setInput(value => !value.trim() ? GENERAL_PDF_PROMPT : noExamRequested(value) ? value : "Sınavsız öğrenmek istiyorum. " + value);
      requestAnimationFrame(() => composerRef.current?.focus());
    } : undefined}
    onClose={() => setLessonAttachment(null)} onExam={() => {
      setLessonAttachment(null);
      void runIntent(attachToExam);
    }} />;
  const v3Preview =
    pendingFile || pendingRemote ? (
      <div className="cx-v3-preview" data-lesson-pdf={generalUpload && !pendingIsImage || undefined}>
        {pendingPreview ? (
          <span className="cx-v3-thumb">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pendingPreview} alt="" />
            <button type="button" aria-label="Kaldır" onClick={clearPending}>
              <X aria-hidden />
            </button>
          </span>
        ) : (
          <span className="cx-v3-file">
            <Paperclip aria-hidden />
            <span className="cx-v3-file-name">{pendingFile?.name ?? pendingRemote?.fileName}</span>
            <button type="button" aria-label="Kaldır" onClick={clearPending}>
              <X aria-hidden />
            </button>
          </span>
        )}
        {intentChips}
      </div>
    ) : (
      boardChip
    );

  /** Öğretmen v3 kapsülünün "+" menüsü (30 Kasım 2026, sadeleştirme; ana ekranda ve sohbette aynı). */
  const v3Plus: PlusMenuActions = {
    onUpload: () => setUploadOpen(true),
    onCamera: () => cameraInputRef.current?.click(),
    onDictate: startVoiceInput,
    onTable: () => {
      setMathOpen(false);
      setTableOpen(true);
    },
    onMath: () => {
      setMathOpen((open) => !open);
      window.setTimeout(() => composerRef.current?.focus(), 0);
    },
    onSketch: () => openComposerDialog("sketch"),
    onBoard: () => openBoard(),
    ...(dossierPanel ? { onDossier: () => setDossierOpen(true) } : {}),
    // Anlatım tarzı yalnız ana sohbette isteğe gider; hazırlık sohbetinde (P5) seçici gösterilmez.
    ...(v2Main ? { style: { value: teachMode, onChange: chooseTeachMode } } : {}),
    onCommand: (prompt) => void send(prompt, false, undefined, false, { welcomeAnswer: false }),
  };
  const mathKeyboard = mathOpen ? (
    <MathKeyboard
      onInsert={insertMath}
      onBackspace={backspaceComposer}
      onMoveCaret={moveComposerCaret}
      onClose={() => setMathOpen(false)}
    />
  ) : null;
  /** Periyodik tablo: sohbetten çıkmadan açılır (1 Ekim 2026); pencere gövdeye taşınır, tam ekranı kaplasın. */
  const periodicTableModal =
    tableOpen && typeof document !== "undefined"
      ? createPortal(
          <div className="cp-ptable-back" role="presentation" onClick={() => setTableOpen(false)}>
            <div
              className="cp-ptable-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Periyodik tablo"
              onClick={(event) => event.stopPropagation()}
            >
              <button type="button" className="cp-ptable-close" aria-label="Kapat" onClick={() => setTableOpen(false)}>
                <X className="h-4 w-4" aria-hidden />
              </button>
              <PeriyodikTablo embedded />
            </div>
          </div>,
          document.body,
        )
      : null;
  /** Günlük ruh hali (30 Kasım 2026): seçim sohbetin ruh haline ve sunucuya yazılır; "Şimdi değil" de yazılır. */
  function onDailyMood(choice: DailyMood | "skip") {
    if (choice !== "skip") {
      const stored = storedFromDailyMood(choice);
      setChatMood(stored);
      try {
        window.localStorage.setItem(CHAT_MOOD_KEY, JSON.stringify({ day: istanbulDay(), mood: stored }));
      } catch {
        // Yalnız bu oturum için geçerli.
      }
    }
    void fetch("/api/student/mood", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mood: choice }),
    }).catch(() => undefined);
  }
  /** Kapsülün üst kenarına bağlı "Öğretmenin bildikleri" paneli (hap yok; menü yukarı açılır). */
  const dossierAnchor = dossierPanel ? (
    <div className="cx-v3-dossier-anchor">
      <TeacherDossierPanel open={dossierOpen} onOpenChange={setDossierOpen} hideTrigger />
    </div>
  ) : null;
  const moodBubble =
    v3 && dailyMoodAskedToday !== undefined ? (
      <DailyMoodBubble askedToday={dailyMoodAskedToday} firstName={studentFirstName ?? null} onChoose={onDailyMood} />
    ) : null;

  /*
    Öğretmen v3 (teacher.v2 ana sohbeti, 21 Kasım 2026, ürün sahibi: "kalabalık, teknik damgalarla boğulmuş"): sohbet
    açıkken çerçevesiz tuval. Üstte tek 48 px şerit, ortada sohbet (karşılama ya da konuşma), altta tek yuvarlak kapsül.
    Kaynak hapı, anlatım anahtarı, ders seçimi, imza, kaynak çipleri ve devam çipleri yok. Ana ekran bugünkü gibi
    (aşağıdaki dal); bayrak kapalıyken ve hazırlık sohbetinde bu dal hiç kurulmaz.
  */
  if (v3Thread) {
    const welcomeOpen = !loading && liveEntries.length === 0 && messages.length > 0 && messages.every((item) => item.local);
    const contextOptions = nativeApp && !prepId ? teacherContextOptions(homeSelection?.preps ?? [], fallbackPrep ?? null) : [];
    const hasSelectedDocument = nativeApp && !prepId && useDocuments && Boolean(activeDocumentId.current);
    if (hasSelectedDocument) contextOptions.unshift({
      id: "document",
      title: (activeDocumentId.current === initialDocumentId && initialDocumentTitle) || "Seçili belge",
      detail: null,
    });
    const lastIndex = messages.length - 1;
    // Çok sorulu sayfada sıradaki soru öğrenci balonu olmadan istenir: çözüm beklenirken de bekleme satırı görünür.
    const pendingRow = loading && decks.state?.status !== "loading" && (messages.length === 0 || messages[lastIndex]?.role === "user" || solveStage !== null);
    const preview = v3Preview;
    const showDeckHint = allowDecks && !founder && !liveOn && !loading;
    const draftPdf = showDeckHint ? readPdfDeckCommand(input) : null;
    const draftDeck = draftPdf ?? (showDeckHint ? readDeckCommand(input) : null);
    const pdfTitle = draftPdf ? pendingFile?.name ?? pendingRemote?.fileName ??
      (useDocuments && activeDocumentId.current ? activeDocumentTitle.current : undefined) : undefined;
    const needsPdf = draftPdf && (pdfTitle ? !/\.pdf$/iu.test(pdfTitle) : !(useDocuments && activeDocumentId.current));
    const podcast = voiceOffer ? readPodcastCommand(explanationDeckMessage(voiceOffer.message) ?? voiceOffer.message, voiceOffer.history) : null;
    const offer = allowDecks && voiceOffer ? podcast ? (
      <PodcastOffer key={voiceOffer.operationId} session={podcastSession} command={podcast} request={voiceOffer}
        onStart={() => { podcastActive.current = true; }}
        close={() => { podcastActive.current = false; setVoiceOffer(null); }} />
    ) : (
      <ChatDeckOffer key={voiceOffer.operationId} request={voiceOffer} onDecision={(request) => {
        setVoiceOffer(null);
        if (!request) return;
        setVoiceDeck(liveOn);
        setDeckMinimized(false);
        const generation = chatGeneration.current;
        void decks.start(request).then((result) => {
          if (liveOn || generation !== chatGeneration.current) return;
          const content = result.status === "ready"
            ? result.deck.cards.length + (result.deck.kind === "true_false" ? " doğru-yanlış kartın hazır." : " bilgi kartın hazır.")
            : result.message;
          setMessages((prev) => [...prev, { role: "assistant", content, deckRequest: request, isError: result.status === "error" }]);
        });
      }} />
    ) : null;
    const deckPanel = decks.state && (decks.state.status !== "error" || voiceDeck) ? (
      <>
        {decks.busyNotice && voiceDeck ? (
          <p className="cx-deck-price" role="status">İlk set gösteriliyor. İkinci istek başlatılmadı, ek kredi düşmedi.</p>
        ) : null}
        <TeacherDeck state={decks.state} onDismiss={liveOn ? () => setDeckMinimized(true) : decks.dismiss} />
        {decks.retry ? (
          <button type="button" className="cx-v3-chip cx-deck-retry" onClick={decks.retry}>Aynı isteği yeniden dene</button>
        ) : null}
      </>
    ) : null;

    return (
      <>
        <div {...studioScreen(prepId ? 62 : welcomeOpen ? 5 : 7)} ref={v3Ref} className="cx-v3" data-welcome={welcomeOpen || undefined}>
          <TeacherV3Bar
            onBack={() => leaveThread("back")}
            onHistory={openHistoryFromBar}
            onNewChat={() => leaveThread("new")}
            historyRef={historyButtonRef}
            voice={{ on: autoSpeak, onToggle: toggleAutoSpeak }}
          />
          {/* Canlı sesli dersin üst bilgi şeridi (geçen süre, kalan süre, durum) buraya çizilir. */}
          {liveOn && !liveTalkSlot ? <div ref={setLiveInfoSlot} className="cx-v3-live-info" /> : null}
          <div ref={messagesScrollRef} className="cx-v3-thread" tabIndex={0} role="log" aria-live="off" aria-label="Sohbet">
            <div className="cx-v3-col">
              {/* Yapay zekâ şeffaflık notu (26 Kasım 2026, mağaza uyumluluğu): konuşmanın başında, sade tek satır. */}
              <AiNotice kind="teacher" className="cx-v3-ai-notice" />
              {/* P5 (bayrak teacher_face): sohbetin başında seçili öğretmenin yüzü ve adı. */}
              {teacherFace ? <TeacherIdentity character={teacherCharacterInfo} /> : null}
              {prepV3 && !welcomeOpen && messages.length === 0 && !loading ? (
                // Hazırlık sohbetinin boş başlangıcı v3'te: karşılama cümlesi ve hazır sorular (eski görünümdekilerle aynı).
                <article className="cx-v3-turn cx-v3-turn--teacher" data-face="true">
                  <TeacherFace character={teacherCharacterInfo} />
                  {greetingLine ? <p className="cx-v3-greeting">{greetingLine}</p> : null}
                  {starterPrompts?.length ? (
                    <div className="cx-v3-haps" role="group" aria-label="Hazır sorular">
                      {starterPrompts.slice(0, 3).map((item) => (
                        <button key={item.prompt} type="button" className="cx-v3-hap" disabled={loading} onClick={() => void send(item.prompt)}>
                          <span className="cx-v3-hap-arrow" aria-hidden>
                            ↳
                          </span>
                          <span>{item.label}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </article>
              ) : null}
              {/* Günlük ruh hali (P1, 12 Aralık 2026): sohbetin başında satır içi hap; ana ekranın üstüne açılmaz. */}
              {welcomeOpen ? moodBubble : null}
              {welcomeOpen ? (
                <TeacherV3Welcome
                  firstName={studentFirstName}
                  minimal={nativeApp}
                  prepTitle={selectedPrepTitle}
                  disabled={loading || liveOn}
                  onPick={(text) => void send(text, false, undefined, false, { welcomeAnswer: true })}
                  onResume={resumeFrom}
                />
              ) : (
                <TeacherV3Messages
                  messages={messages}
                  loading={loading}
                  waitStartedAt={waitStartedAt}
                  replyStyle={replyStyle}
                  feedbackEnabled={feedbackEnabled}
                  speakingIndex={speakingIndex}
                  onSend={(text) => void send(text)}
                  onRunSequence={(key, choice) => void runSequence(key, choice)}
                  onSequenceToChat={sequenceToChat}
                  onRegenerate={regenerateLast}
                  onRate={setRating}
                  onToggleSpeak={toggleSpeakReply}
                  face={teacherFace ? <TeacherFace character={teacherCharacterInfo} /> : null}
                  oneCard={teacherFace}
                />
              )}
              {pendingRow ? (
                <article className="cx-v3-turn cx-v3-turn--teacher">
                  <TeacherV3Status startedAt={waitStartedAt} writing={false} />
                </article>
              ) : null}
              {liveEntries.map((entry) =>
                entry.kind === "card" ? (
                  <article key={entry.card.id} className="cx-v3-turn cx-v3-turn--teacher cx-v3-turn--board">
                    {realtimeParts ? <realtimeParts.RealtimeBoardCard card={entry.card} /> : null}
                  </article>
                ) : entry.turn.role === "user" ? (
                  <div key={entry.turn.id} className="cx-v3-turn cx-v3-turn--student" data-live={entry.turn.final ? undefined : "true"}>
                    <p className="cx-v3-bubble">{entry.turn.text || "…"}</p>
                  </div>
                ) : (
                  <article key={entry.turn.id} className="cx-v3-turn cx-v3-turn--teacher cx-v3-turn--voice" data-live={entry.turn.final ? undefined : "true"}>
                    <p className="cx-v3-voice-text">{entry.turn.text || "…"}</p>
                  </article>
                ),
              )}
              {!liveOn ? offer : null}
              {!liveOn ? deckPanel : null}
              {!loading && !liveOn && realtimeParts?.LessonNotebook &&
                (voiceRecap || (initialVoiceLesson && conversationId.current === initialConversationId)) && (
                <realtimeParts.LessonNotebook messages={messages} onResume={documentUnavailable || pendingFile || pendingRemote || attaching ? undefined : startLiveTalk} />
              )}
              {/* Sesli görüşme bitti (4 Aralık 2026): konuşmadan Kartlar ve Konu Testi; yeni mesaja kadar görünür. */}
              {voiceRecap && !loading && !liveOn && messages[lastIndex]?.content === voiceRecap.lastContent ? (
                <div className="cx-v3-recap" data-voice-recap="">
                  <VoiceRecapChips conversationId={voiceRecap.conversationId} />
                </div>
              ) : null}
              {!loading && !welcomeOpen && messages[lastIndex]?.role === "user" && !isStudyTask(messages[lastIndex].content) ? (
                <div className="cx-v3-unanswered" role="status">
                  <span>Bu soruya cevap gelmedi.</span>
                  <button type="button" className="cx-v3-chip" onClick={regenerateLast}>
                    Tekrar sor
                  </button>
                </div>
              ) : null}
            </div>
          </div>
          <p className="sr-only" aria-live="polite">
            {doneNote}
          </p>
          {/* Sona dönüş (3 Aralık 2026): yazılı yanıt akarken ve canlı sesli derste; sağ altta, kapsülün üstünde. */}
          {awayFromEnd && (loading || liveOn) ? (
            <button
              type="button"
              className="cx-v3-jump"
              aria-label={JUMP_TO_END_LABEL}
              onClick={() => {
                stickToEndRef.current = true;
                userScrollIntentRef.current = 0;
                setAwayFromEnd(false);
                programmaticScrollRef.current = Date.now() + 700;
                scrollThreadToEnd(true);
              }}
            >
              {JUMP_TO_END_LABEL}
              <ChevronDown aria-hidden />
            </button>
          ) : null}
          <div ref={v3DockRef} className="cx-v3-dock">
            {documentNotice}
            {nativeApp && welcomeOpen && !liveOn && !liveTalkSlot && contextOptions.length ? (
              <TeacherContextStrip
                options={contextOptions}
                selectedId={hasSelectedDocument ? "document" : selectedPrepId ?? null}
                onSelect={(prepId) => {
                  if (prepId === "document") return;
                  // Şeritten seçilen yeni kaynak, önceki belgenin kilidini taşımamalı.
                  chooseGeneral();
                  if (prepId === null) return;
                  setContextGeneral(false);
                  selectCockpitPrep(prepId);
                }}
              />
            ) : null}
            {liveTalkSlot || liveOn ? null : dossierAnchor}
            {draftDeck ? (
              <div className="cx-deck-price" role="status">
                {pdfTitle && !needsPdf ? (
                  <><bdi className="inline-block max-w-[36vw] truncate align-bottom" title={pdfTitle}>{pdfTitle}</bdi>{" · "}</>
                ) : null}
                {needsPdf ? pdfDeckQuestion(draftPdf) :
                  deckIssue(draftDeck) ?? `${draftDeck.count} kartlık set · ${CREDIT_COSTS[draftDeck.kind]} Kredi`}
              </div>
            ) : null}
            {liveTalkSlot ??
              (liveOn ? (
                !realtimeParts ? (
                  /* Parçalar henüz gelmediyse (boşta yükleme bitmeden dokunuldu) kısa bir hazırlık satırı. */
                  <div className="cx-v3-capsule cx-rv-pending" role="status" aria-busy="true">
                    Sesli öğretmen hazırlanıyor…
                  </div>
                ) : (
                <realtimeParts.RealtimeVoiceBar
                  confirmStart
                  onDeckRequest={allowDecks ? (request) => {
                    if (podcastActive.current) toast.info("Önce açık podcast isteğini tamamla.");
                    else setVoiceOffer(request);
                  } : undefined}
                  deckPanel={voiceDeck ? deckPanel : null}
                  deckShortcut={offer ?? (voiceDeck && decks.state && deckMinimized ? (
                    <button type="button" className="cx-deck-retry" onClick={() => setDeckMinimized(false)}>
                      {decks.state.status === "ready" ? "Kartlara dön" : decks.state.status === "loading"
                        ? "Kartlar hazırlanıyor…" : "Kart isteğini kontrol et"}
                    </button>
                  ) : null)}
                  previousMessages={messages.filter((message) => !message.local && !message.isError && message.content.trim()).slice(-6)}
                  infoTarget={liveInfoSlot}
                  gift={voiceGiftEligible ? true : null}
                  conversationId={conversationId.current ?? null}
                  gradeLevel={gradeLevel}
                  contextSuggestion={suggestion}
                  onTeacherSaved={teacherSaved}
                  onSessionTeacher={(id) => { sessionTeacher.current = id; }}
                  {...liveSource}
                  teacherFace={teacherFace}
                  onTranscript={(turn) => {
                    if (turn.role === "user" && turn.final && !podcastActive.current) setVoiceOffer(null);
                    if (turn.role === "user" && turn.final && asksForExplanation(turn.text)) {
                      setDeckMinimized(true);
                    }
                    updateLiveEntries((current) => applyTranscriptUpdate(current, turn));
                  }}
                  onBoardCard={(card) => updateLiveEntries((current) => appendBoardCard(current, card))}
                  onEnded={endLiveTalk}
                  onContinueWriting={continueWriting}
                  onUpgrade={() => {
                    // Yetersiz kredi penceresi (kredi göstergesi ve paketler orada).
                    setPaywallCode("INSUFFICIENT_CREDITS");
                    setPaywall(true);
                  }}
                />
                )
              ) : (
              <TeacherV3Composer
                textareaRef={composerRef}
                value={input}
                onChange={setInput}
                onSubmit={() => void sendComposer()}
                // Öğretmen v3: kapsülün yazısı sabit ve ana ekranla aynı (30 Kasım 2026, sadeleştirme).
                placeholder={V3_COMPOSER_PLACEHOLDER}
                loading={loading}
                hasPayload={hasComposerPayload}
                onStop={stopGeneration}
                mic={{ listening, transcribing, onToggle: startVoiceInput }}
                onLiveTalk={onLiveTalk ?? startLiveTalk}
                liveBadge={voiceGiftEligible ? VOICE_GIFT_BADGE : null}
                plus={v3Plus}
                preview={preview}
                above={mathKeyboard}
                quota={<MessageQuota variant="inline" />}
              />
              ))}
          </div>
        </div>
        {periodicTableModal}
        {attachmentChoice}
        <UploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} onPick={attachPending} onRemote={attachRemote} />

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept={CHAT_UPLOAD_ACCEPT}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) attachPending(file);
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) attachPending(file);
          }}
        />

        <CreditGate
          open={paywall}
          onOpenChange={(open) => {
            setPaywall(open);
            if (!open) setPaywallName(null);
          }}
          {...chatGateProps(paywallCode, gatePremium, paywallName)}
          returnPath={returnPath}
          isPremium={isPremium}
        />
        {recap ? <TeacherV3Recap items={recap.items} onClosed={() => finishLeave(recap.kind)} /> : null}
      </>
    );
  }

  if (isParitySor) {
    return (
      <>
        <div {...(!mobileHomeMode && !cockpitMode ? studioScreen(examChrome && prepId ? 62 : showParityEmpty ? 5 : 7) : {})} ref={viewRef} className={cn("cp-sor-view", examChrome && "cp-exam-chat", v2Main && "cx-teacher-v2")}>
          {documentNotice}
          {showParityThread && !examChrome ? (
            <div className="cp-thread-bar">
              <button type="button" onClick={resetParityThread}>
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Geri
              </button>
              <button type="button" onClick={resetParityThread}>
                Yeni sohbet
              </button>
            </div>
          ) : null}
          {showParityEmpty && examChrome ? (
            <div className="cp-exam-empty">
              <div className="cp-exam-column">
                <div className="cp-exam-empty-hero">
                  <div className="cp-exam-empty-orb" aria-hidden />
                  <h2 className="cp-exam-empty-title">Ne öğrenmek istersin?</h2>
                  <p className="cp-exam-greet-line">{greetingLine ?? "Selam! Neye çalışmak istersin?"}</p>
                </div>
                {starterPrompts?.length ? (
                  <div className="cp-exam-starter-grid" role="group" aria-label="Başlangıç önerileri">
                    {starterPrompts.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className="cp-exam-starter"
                        disabled={loading}
                        onClick={() => void send(item.prompt)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
          {mobileHomeMode ? <div className="cxm-home-stage">{mobileHome}</div> : null}
          {cockpitMode ? <div className="cx-home-stage">{homeCockpit}</div> : null}
          {showParityEmpty && !examChrome && !cockpitMode && !mobileHomeMode ? (
            <div className={cn("cp-sor-hero", heroFooter || heroLead ? "cp-sor-hero--rich" : null, heroLead ? "cp-sor-hero--lead" : null)}>
              <h1 className="cp-sor-hero-title">
                {greetingLine ?? "Merhaba!"}
              </h1>
              {/* Dost katmanı (8 Kasım 2026): selamın altında gerçek sinyalden tek satır (seri, ara, ruh hali, saat). */}
              {greetingSubline ? <p className="cp-sor-hero-sub">{greetingSubline}</p> : null}
              {heroLead}
              {/* kıyas ürünü: büyük yuvarlak ışıltı düğmesi, altında küçük "BAŞLA". */}
              <button
                type="button"
                className="cp-sor-start"
                aria-label={startLabel}
                disabled={loading}
                onClick={() => {
                  // Öğretmen v3: karşılama ekranı (selam ve haplar).
                  if (v3) {
                    openWelcome();
                    return;
                  }
                  if (startGreeting) {
                    setMessages([{ role: "assistant", content: startGreeting, local: true }]);
                    window.setTimeout(() => composerRef.current?.focus(), 0);
                    return;
                  }
                  if (startPrompt) {
                    void send(startPrompt);
                    return;
                  }
                  setStartHubOpen(true);
                }}
              >
                <span className="cp-sor-start-orb" aria-hidden>
                  <Sparkles className="h-6 w-6" />
                </span>
                <span className="cp-sor-start-label" aria-hidden>
                  {startLabel}
                </span>
              </button>

              {heroFooter}

              {/* kıyas ürünü gibi yalnızca selam ve Başla (30 Eylül 2026 kararı).
                  Kısayollar ilk cevabın altında, kaynak seçimi ilk mesajdan
                  sonra; Günün turu Çalış ve yanlış defterinde. */}
            </div>
          ) : null}

          {showParityThread ? (
            <div
              ref={messagesScrollRef}
              className={cn("cp-sor-messages", examChrome && "cp-exam-thread")}
              role="log"
              aria-live={followUser ? "off" : "polite"}
            >
              <div className={examChrome ? "cp-exam-column" : undefined}>
              {/* Yapay zekâ şeffaflık notu (26 Kasım 2026, mağaza uyumluluğu). */}
              <AiNotice kind="teacher" className="cp-sor-ai-notice" />
              {messages.map((message, index) => {
                // Çok sorulu sayfanın teklifi (Merkezi Kredi): kredi düşmeden önce bu görünümde de onay alınır.
                if (message.card?.kind === "sequence") {
                  const card = message.card;
                  return (
                    <V3SequenceOffer
                      key={index}
                      line={card.line}
                      numbers={card.numbers}
                      busy={loading}
                      done={card.done}
                      textMode={card.textMode}
                      onAll={() => void runSequence(card.key, "all")}
                      onPick={(n) => void runSequence(card.key, { n })}
                      onChat={card.originalText ? () => sequenceToChat(card.key, card.originalText!) : undefined}
                    />
                  );
                }
                const assistantBody = message.content ? (
                  <>
                    {message.local ? (
                      <p className="cp-teacher-greeting">{message.content}</p>
                    ) : message.isError ? (
                      <div role="alert">
                        <TutorReplyView
                          content={message.content}
                          variant="parity"
                          disabled
                          onPrompt={() => undefined}
                          tutorStyle={tutorStyle}
                        />
                        {renderRetry(index)}
                      </div>
                    ) : message.solve ? (
                      <div className="cp-chat-solve">
                        <SolutionView
                          phase={message.solve}
                          initialTutorStyle={v2Main ? replyStyle : tutorStyle}
                          onDiscuss={(prompt) => void send(prompt)}
                          imageSrc={v2Main ? (message.solveImage ?? null) : undefined}
                        />
                        <MessageActions
                          content={message.content}
                          messageId={feedbackEnabled ? message.id : undefined}
                          rating={message.rating ?? null}
                          onRated={(next) => setRating(index, next)}
                        />
                      </div>
                    ) : (
                      <>
                        {message.solvedMs ? (
                          <p className="cp-solved-card" role="status">
                            <span className="cp-solved-dot" aria-hidden />
                            {solvedLabel(message.solvedMs)}
                          </p>
                        ) : null}
                        <TutorReplyView
                          content={loading && index === messages.length - 1 ? maskStreamingMarkdown(message.content) : message.content}
                          variant="parity"
                          disabled={loading}
                          onPrompt={(prompt) => void send(prompt)}
                          hideChips={!showSuggestions}
                          tutorStyle={replyStyle}
                          quickActions={index === messages.length - 1}
                          maxChips={teacherV2 ? ONE_MOVE_MAX_CHIPS : undefined}
                        />
                        <PdfSource label={message.pdfSource} />
                        <MessageActions
                          content={message.content}
                          messageId={feedbackEnabled ? message.id : undefined}
                          rating={message.rating ?? null}
                          onRated={(next) => setRating(index, next)}
                          onRegenerate={
                            index === messages.length - 1 && !loading
                              ? regenerateLast
                              : undefined
                          }
                        />
                      </>
                    )}
                  </>
                ) : loading && examChrome ? (
                  <SorTypingDots label={thinkingLabel} />
                ) : null;

                if (examChrome) {
                  if (message.role === "user") {
                    return (
                      <div key={index} className="cp-exam-user">
                        <div className="cp-exam-user-bubble">{displayUserText(message.content)}</div>
                      </div>
                    );
                  }
                  if (!assistantBody) return null;
                  return (
                    <div key={index} className="cp-exam-assistant">
                      <span className="cp-exam-mark" aria-hidden>
                        <CortexMark size={14} />
                      </span>
                      <div className="cp-exam-msg-body">{assistantBody}</div>
                    </div>
                  );
                }

                return (
                <div
                  key={index}
                  className={
                    message.role === "user"
                      ? "cp-sor-msg-user"
                      : "cp-sor-msg-assistant"
                  }
                >
                  {message.role === "user" ? (
                    displayUserText(message.content)
                  ) : (
                    <>
                      {/* Öğretmen imzası (8 Kasım 2026, ürün sahibinin onayı): cevabın başında küçük işaret ve ad. */}
                      <p className="cp-teacher-sign" aria-hidden>
                        <CortexMark size={14} />
                        Cortex öğretmen
                      </p>
                      {assistantBody}
                    </>
                  )}
                </div>
                );
              })}
              </div>

              {/* Kayıtlı sohbet öğrencinin sorusuyla bitiyorsa (cevap yazılamadan bağlantı koptu ya da sayfa kapandı)
                  öğrenci boşlukta kalmasın (8 Kasım 2026, canlıda görüldü): soruyu bir dokunuşla yeniden sor. */}
              {!examChrome && !loading && messages.length > 0 && messages[messages.length - 1]?.role === "user" ? (
                <div className="cp-sor-unanswered" role="status">
                  <span>Bu soruya cevap gelmedi.</span>
                  <button type="button" onClick={regenerateLast}>
                    Tekrar sor
                  </button>
                </div>
              ) : null}

              {/* Yanıt bittikten sonra devam önerileri. Öğrenci "peki şimdi ne
                  sorayım" diye kalmasın; bunlar gerçekten çalışan komutlar,
                  süs değil. Sınav sohbetinde aynı işi hızlı komutlar görür. */}
              {!examChrome && !loading && lastIsAnswer && showSuggestions && !(teacherV2 && activeStyle !== "direct_solve") ? (
                <div className="cp-followups" role="group" aria-label="Devam önerileri">
                  {FOLLOW_UPS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={cn("cp-followup", `cp-followup--${item.id}`)}
                      onClick={() => void send(item.prompt)}
                    >
                      <span aria-hidden>{item.icon}</span>
                      {item.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {examChrome && loading && messages[messages.length - 1]?.role === "user" ? (
                <div className="cp-exam-column">
                  <div className="cp-exam-assistant">
                    <span className="cp-exam-mark" aria-hidden>
                      <CortexMark size={14} />
                    </span>
                    <div className="cp-exam-msg-body">
                      <SorTypingDots label={thinkingLabel} />
                    </div>
                  </div>
                </div>
              ) : null}
              {!examChrome && loading &&
              (messages.length === 0 ||
                messages[messages.length - 1]?.role === "user" ||
                messages[messages.length - 1]?.content === "") ? (
                <div className="cp-sor-msg-assistant">
                  <SorTypingDots label={thinkingLabel} />
                </div>
              ) : null}
              <div ref={messagesEndRef} className="h-px shrink-0" aria-hidden />
            </div>
          ) : null}
          {(followUser || v2Main) && showParityThread ? (
            <>
              <p className="sr-only" aria-live="polite">
                {doneNote}
              </p>
              {awayFromEnd && loading ? (
                <button
                  type="button"
                  className="cx-jump cx-glass"
                  aria-label="Yeni mesaja git"
                  onClick={() => {
                    stickToEndRef.current = true;
                    setAwayFromEnd(false);
                    programmaticScrollRef.current = Date.now() + 700;
                    scrollThreadToEnd(true);
                  }}
                >
                  Yeni mesaja git
                </button>
              ) : null}
            </>
          ) : null}

          {examChrome && quickOpen ? (
            <button
              type="button"
              className="cp-exam-dim"
              aria-label="Hızlı komutları kapat"
              onClick={() => setQuickOpen(false)}
            />
          ) : null}

          {/* Yazma alanı ortada ve tek başına (8 Kasım 2026): yanındaki Plus kartı kalktı, sohbetin ve ana ekranın
              üstüne biniyordu. Öğretmenle sohbet alanında Plus tanıtımı yok (ürün sahibinin kararı): yalnız üst
              çubuktaki Plus düğmesi. Kota dolunca kredi kapısı açılır. */}
          <div
            ref={composerZoneRef}
            className={cn("cp-sor-composer-zone", cockpitMode && "cx-home-composer", slimComposer && "is-slim")}
            style={keyboardInset ? { paddingBottom: keyboardInset } : undefined}
          >
            <div className="cp-sor-composer-main">
            {v3 ? (
              /* Öğretmen v3 (30 Kasım 2026, sadeleştirme: ürün sahibinin istemi): ilk mesajdan önce de sohbetteki AYNI
                 kapsül. Solda "+", ortada yazı, sağda tek eylem; ruh hali ve yanıt modu simgeleri yok. */
              <div className="cx-v3-dock cx-v3-home-dock">
                {dossierAnchor}
                <TeacherV3Composer
                  textareaRef={composerRef}
                  value={input}
                  onChange={setInput}
                  onSubmit={() => void sendComposer()}
                  placeholder={V3_COMPOSER_PLACEHOLDER}
                  loading={loading}
                  hasPayload={hasComposerPayload}
                  onStop={stopGeneration}
                  mic={{ listening, transcribing, onToggle: startVoiceInput }}
                  onLiveTalk={onLiveTalk ?? startLiveTalk}
                  plus={v3Plus}
                  preview={v3Preview}
                  above={mathKeyboard}
                  quota={<MessageQuota variant="inline" />}
                />
              </div>
            ) : slimComposer ? (
              /* İnce yazma çubuğu (13 Kasım 2026, ürün sahibinin kararı): öğretmen düğmesi (boşken geniş kutuyu açar,
                 doluyken gönderir), araç tepsisi, alan (dokununca geniş kutu), mikrofon (dikte: geniş kutuyu açıp sesi yazıya
                 çevirir). Mikrofon simgesi her yerde dikte demektir; "Cortex Plus ile konuş" (sesli öğretmen) ses dalgası
                 simgesiyle yalnız geniş kutuda durur (13 Kasım 2026, ürün sahibinin kararı). */
              <div className="cx-slim">
                <MessageQuota variant="slim" />
                {toolsOpen && homeTools ? (
                  <div
                    id="cx-home-tray"
                    className="cx-tray cx-popover"
                    role="group"
                    aria-label="Çalışma Stüdyosu"
                    onClick={(event) => {
                      if ((event.target as Element).closest("a")) setToolsOpen(false);
                    }}
                  >
                    {homeTools}
                  </div>
                ) : null}
                <div className="cx-slim-bar cx-glass">
                  <button
                    type="button"
                    className="cx-slim-teacher cx-brand"
                    // Boşken geniş kutuyu açar: adı yazma alanının kendi metni ("Cortex Plus ile konuş" yalnız sesli öğretmenin).
                    aria-label={hasComposerPayload ? "Gönder" : (placeholder ?? "Mesaj")}
                    disabled={loading}
                    onClick={() => {
                      if (hasComposerPayload) void sendComposer();
                      else setWideComposer(true);
                    }}
                  >
                    {hasComposerPayload ? <ArrowUp aria-hidden /> : <Sparkles aria-hidden />}
                  </button>
                  <button
                    type="button"
                    className="cx-slim-icon"
                    aria-label="Çalışma Stüdyosu"
                    aria-expanded={toolsOpen}
                    aria-controls="cx-home-tray"
                    onClick={() => setToolsOpen((open) => !open)}
                  >
                    <ChevronUp aria-hidden className={cn(toolsOpen && "is-open")} />
                  </button>
                  <input
                    className="cx-slim-field"
                    aria-label={placeholder ?? "Mesaj"}
                    placeholder={placeholder}
                    value={input}
                    readOnly
                    onFocus={() => setWideComposer(true)}
                    onClick={() => setWideComposer(true)}
                  />
                  <button
                    type="button"
                    className={cn("cx-slim-icon", listening && "is-live")}
                    aria-label={listening ? "Kaydı bitir" : transcribing ? "Sesin çözümleniyor" : "Mikrofon"}
                    disabled={loading || transcribing}
                    onClick={() => {
                      setWideComposer(true);
                      startVoiceInput();
                    }}
                  >
                    <Mic aria-hidden />
                  </button>
                </div>
              </div>
            ) : (
            <>
            {/* Ana sayfa ilk mesaja kadar sade; varsayılan genel sohbet.
                Bir belgeden gelindiyse seçim baştan görünür. */}
            {examChrome ? null : (
              // Tek ince denetim satırı (8 Kasım 2026, ürün sahibinin onayı): kaynak hapı, öğretmen modu ve ders
              // seçimi yan yana. Önce üç ayrı satırdı; telefonda ekranın yarısını alıyordu.
              <div className="cp-sor-controls">
                {showSourceMode && !(showParityEmpty && !initialDocumentId) ? (
                  <SourceModePill
                    value={!useDocuments ? "general" : documentsOnly ? "only" : "mixed"}
                    disabled={loading}
                    onChange={(next) => {
                      if (next === "general") return chooseGeneral();
                      setUseDocuments(true);
                      setDocumentsOnly(next === "only");
                    }}
                  />
                ) : null}
                {v2Main ? (
                  // Öğretmen v3: anlatım hep Adım Adım Öğret (seçici yok). PR-2: öğretmenin okuduğu kayıtlar ("Neye baktım").
                  dossierPanel ? <TeacherDossierPanel /> : null
                ) : (
                  <TutorModeSwitcher value={tutorStyle} onChange={persistTutorStyle} disabled={loading} />
                )}
                {showSubjectPicker ? (
                  <button
                    type="button"
                    className="cp-ctrl-pill cp-sor-subject-pill"
                    aria-expanded={subjectOpen}
                    aria-label={subject ? `Ders: ${subject}` : "Ders seç"}
                    onClick={() => setSubjectOpen(true)}
                  >
                    <span aria-hidden>📚</span>
                    <span className="cp-ctrl-pill-label">{subject || "Ders seç"}</span>
                    <ChevronsUpDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
                  </button>
                ) : null}
              </div>
            )}
            {examChrome ? renderSourceMode(true) : null}
            {/* Sınav sohbetinde mod şeridi ders sekmesinin üstünde durur (eski düzen). */}
            {examChrome ? <TutorModeSwitcher value={tutorStyle} onChange={persistTutorStyle} disabled={loading} /> : null}
            {examChrome && showSubjectPicker ? (
              <div className="cp-sor-subject-wrap">
                <button
                  type="button"
                  className="cp-sor-subject"
                  aria-expanded={subjectOpen}
                  onClick={() => setSubjectOpen(true)}
                >
                  {subject || "Ders seç"}
                  <ChevronsUpDown className="h-3.5 w-3.5 opacity-80" aria-hidden />
                </button>
              </div>
            ) : null}

            {examChrome ? (
              <div className="cp-exam-quick-wrap">
                {quickOpen ? (
                  <div className="cp-exam-quick" role="group" aria-label="Hızlı komutlar">
                    {EXAM_QUICK_COMMANDS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className="cp-exam-quick-chip"
                        disabled={loading}
                        onClick={() => {
                          setQuickOpen(false);
                          void send(item.prompt);
                        }}
                      >
                        <span>{item.label}</span>
                        <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
                      </button>
                    ))}
                  </div>
                ) : null}
                <button
                  type="button"
                  className={cn("cp-exam-more-pill", quickOpen && "is-open")}
                  aria-expanded={quickOpen}
                  onClick={() => setQuickOpen((open) => !open)}
                >
                  {quickOpen ? (
                    <ChevronUp className="h-4 w-4" aria-hidden />
                  ) : (
                    <EllipsisVertical className="h-4 w-4" aria-hidden />
                  )}
                  Daha fazla
                </button>
              </div>
            ) : null}

            <form
              className="cp-sor-composer-box"
              onSubmit={(event) => {
                event.preventDefault();
                void sendComposer();
              }}
            >
              {pendingFile || pendingRemote ? (
                <div className="cp-composer-preview">
                  {pendingPreview ? (
                    <div className="cp-composer-thumb">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={pendingPreview} alt="" />
                      <button type="button" aria-label="Kaldır" onClick={clearPending}>
                        ×
                      </button>
                    </div>
                  ) : (
                    <div className="cp-composer-file">
                      {pendingFile?.name ?? pendingRemote?.fileName}
                      <button type="button" aria-label="Kaldır" onClick={clearPending}>
                        ×
                      </button>
                    </div>
                  )}
                  {/* Faz 11 (teacher.v2, ürün sahibinin kararı "kendiliğinden + düğme"): "Gönder" fotoğrafı bugünkü gibi
                      çözücüye yollar, sunucu kendisi karar verir; iki seçim isteği açıkça söyler. */}
                  {v2Main && pendingIsImage ? (
                    <div className="cx-v2-photo-intents" role="group" aria-label="Fotoğrafla ne yapalım?">
                      <button type="button" className="cx-v2-chip" disabled={loading} onClick={() => void sendPhotoIntent("solve")}>
                        Soruyu çöz
                      </button>
                      <button type="button" className="cx-v2-chip" disabled={loading} onClick={() => void sendPhotoIntent("check")}>
                        Çözümümü kontrol et
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {mathOpen ? (
                <MathKeyboard
                  onInsert={insertMath}
                  onBackspace={backspaceComposer}
                  onMoveCaret={moveComposerCaret}
                  onClose={() => setMathOpen(false)}
                />
              ) : null}
              <Textarea
                ref={composerRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={answerPlaceholder ?? placeholder ?? "Sor, konuş veya dosya gönder"}
                rows={2}
                aria-label="Mesajın"
                disabled={loading}
                className="min-h-[3.25rem] resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void sendComposer();
                  }
                }}
              />
              <div ref={composerToolbarRef} className="cp-sor-composer-toolbar relative">
                {/* Araçlar yana kayan kutuda; açılır menüler bu kutunun DIŞINDA (aşağıda). İçerideyken kutunun taşma
                    kırpması menüyü görünmez yapıyordu: "dört kare" ve "ayar" düğmeleri hiçbir şey açmıyor gibiydi. */}
                <div className="cp-sor-composer-tools">
                  {(() => {
                    const imageButton = (
                      <button
                        type="button"
                        className="cp-sor-tool"
                        aria-label="Görsel ekle"
                        title="Görsel ekle: soru fotoğrafı, PDF ya da belge"
                        disabled={loading}
                        onClick={() => {
                          if (typeof window !== "undefined") {
                            openComposerDialog("image_upload");
                          } else {
                            setUploadOpen(true);
                          }
                        }}
                      >
                        <ImageIcon className="h-4 w-4" aria-hidden />
                      </button>
                    );
                    // Faz 6B (`ui.v2.ogretmen`): fotoğraf hakkı bittiyse yükleme penceresi açılmaz, yükseltme penceresi çıkar.
                    return followUser ? <Gate action="photo.solve">{imageButton}</Gate> : imageButton;
                  })()}
                  <button
                    type="button"
                    className="cp-sor-tool"
                    aria-label="Çizim tahtası"
                    title="Çizim tahtası: elle çizip gönder"
                    disabled={loading}
                    onClick={() => openComposerDialog("sketch")}
                  >
                    {examChrome ? (
                      <DrawSquiggle className="h-4 w-4" />
                    ) : (
                      <Brush className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                  {examChrome ? null : (
                  <button
                    type="button"
                    className={cn("cp-sor-tool", mathOpen && "text-[var(--cp-subject)]")}
                    aria-label="Matematik simgeleri"
                    title="Matematik simgeleri: √, π, kesir, üs"
                    aria-pressed={mathOpen}
                    disabled={loading}
                    onClick={() => {
                      setComposerAssistOpen(false);
                      setMoodOpen(false);
                      setMathOpen((open) => !open);
                    }}
                  >
                    <PenLine className="h-4 w-4" aria-hidden />
                  </button>
                  )}
                  <button
                    type="button"
                    className={cn("cp-sor-tool", tableOpen && "text-[var(--cp-subject)]")}
                    aria-label="Periyodik tablo"
                    title="Periyodik tablo"
                    aria-haspopup="dialog"
                    onClick={() => {
                      setComposerAssistOpen(false);
                      setMoodOpen(false);
                      setMathOpen(false);
                      setTableOpen(true);
                    }}
                  >
                    <Atom className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className={cn(
                      "cp-sor-tool",
                      composerAssistOpen && "text-[var(--cp-subject)]",
                    )}
                    aria-label={
                      examChrome
                        ? "Araçlar"
                        : activeComposerMode
                          ? `Yanıt modu: ${activeComposerMode.label}`
                          : "Yanıt modu seç"
                    }
                    title={
                      examChrome
                        ? "Araçlar"
                        : activeComposerMode
                          ? `Yanıt modu: ${activeComposerMode.label} (değiştir)`
                          : "Yanıt modu: Çözüm, Öneriler ya da Bugün"
                    }
                    aria-haspopup="menu"
                    aria-expanded={composerAssistOpen}
                    aria-pressed={examChrome ? undefined : Boolean(activeComposerMode)}
                    data-menu-toggle="mode"
                    disabled={loading}
                    onClick={() => {
                      setMathOpen(false);
                      setMoodOpen(false);
                      setComposerAssistOpen((open) => !open);
                    }}
                  >
                    <LayoutGrid className="h-4 w-4" aria-hidden />
                  </button>
                  {/* kıyas ürünü gibi: ayar düğmesi önce bugünkü ruh halini sorar;
                      tüm ayarlar menünün sonunda (1 Ekim 2026). */}
                  <button
                    type="button"
                    className={cn("cp-sor-tool", moodOpen && "text-[var(--cp-subject)]")}
                    aria-label="Ruh hali ve ayarlar"
                    title="Bugünkü ruh hali ve ayarlar"
                    aria-haspopup="menu"
                    aria-expanded={moodOpen}
                    data-menu-toggle="mood"
                    onClick={() => {
                      setMathOpen(false);
                      setComposerAssistOpen(false);
                      setMoodOpen((open) => !open);
                    }}
                  >
                    <SlidersHorizontal className="h-4 w-4" aria-hidden />
                  </button>
                  {/* Besteci bölgesi transform'lu; sabit pencere ancak body'de tam ekranı kaplar. */}
                  {periodicTableModal}
                </div>
                {composerAssistOpen ? (
                  <div className="cp-composer-mode-menu" role="menu" aria-label={examChrome ? "Araçlar" : "Yanıt modu"}>
                    {COMPOSER_MODES.map((mode) => {
                      const Icon = mode.icon;
                      const active = composerAssist === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          className={cn("cp-composer-mode-item", active && "cp-composer-mode-item--active")}
                          onClick={() => {
                            // Seçili moda yeniden dokunmak modu kapatır (mesaj olduğu gibi gider).
                            setComposerAssist(active ? null : mode.id);
                            setComposerAssistOpen(false);
                            composerRef.current?.focus();
                          }}
                        >
                          <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                          <span>
                            <strong className="block text-sm">{mode.label}</strong>
                            <span className="text-xs text-[var(--cp-muted)]">{mode.hint}</span>
                          </span>
                        </button>
                      );
                    })}
                    {examChrome ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="cp-composer-mode-item"
                        onClick={() => {
                          setComposerAssistOpen(false);
                          setMathOpen(true);
                        }}
                      >
                        <PenLine className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        <span>
                          <strong className="block text-sm">Matematik</strong>
                          <span className="text-xs text-[var(--cp-muted)]">Simge klavyesi</span>
                        </span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {moodOpen ? (
                  <div className="cp-composer-mode-menu cp-mood-menu" role="menu" aria-label="Bugünkü ruh hali">
                    <p className="cp-mood-menu-title">Bugünkü ruh hali</p>
                    <div className="cp-mood-menu-grid">
                      {MOOD_OPTIONS.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={chatMood === option.id}
                          className={cn("cp-mood-chip", chatMood === option.id && "is-on")}
                          onClick={() => chooseMood(option.id)}
                        >
                          <span aria-hidden>{option.emoji}</span> {option.title}
                        </button>
                      ))}
                    </div>
                    {examChrome ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="cp-mood-menu-more"
                        onClick={() => {
                          setMoodOpen(false);
                          openComposerDialog("profile");
                        }}
                      >
                        Tüm ayarlar
                      </button>
                    ) : (
                      <Link href="/ayarlar" role="menuitem" className="cp-mood-menu-more">
                        Tüm ayarlar
                      </Link>
                    )}
                  </div>
                ) : null}
                <div className="cp-sor-composer-voice">
                  <button
                    type="button"
                    className={cn(
                      "cp-sor-tool",
                      "cp-sor-mic",
                      examChrome && "cp-exam-mic",
                      listening && "text-[var(--cp-subject)]",
                    )}
                    aria-label={
                      listening
                        ? "Kaydı bitir"
                        : transcribing
                          ? "Sesin çözümleniyor"
                          : "Mikrofon"
                    }
                    title={listening ? "Kaydı bitir" : "Sesle yaz: konuş, yazıya dökülsün"}
                    disabled={loading || transcribing}
                    onClick={startVoiceInput}
                  >
                    <Mic className="h-4 w-4" aria-hidden />
                  </button>
                  {showExamTalk ? (
                    <button
                      type="button"
                      className={cn("cp-exam-talk", voiceMode && "is-live")}
                      aria-pressed={voiceMode}
                      disabled={!voiceMode && (loading || transcribing)}
                      onClick={toggleVoiceMode}
                    >
                      {voiceModeLabel(voiceMode, { talking, listening, loading, idle: "Konuş" })}
                      <AudioLines className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  ) : null}
                  {showExamSend ? (
                    <button
                      type="submit"
                      className="cp-send"
                      aria-label={loading ? "Yanıt hazırlanıyor" : "Gönder"}
                      disabled={loading || !hasComposerPayload}
                    >
                      {loading ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      ) : (
                        <Send className="h-4 w-4" aria-hidden />
                      )}
                    </button>
                  ) : null}
                  {!examChrome ? <MessageQuota variant="inline" /> : null}
                  {!examChrome && loading ? (
                    /* Üretim sürerken gönder düğmesinin yerini durdur alıyor:
                       yarım kalan yanıt ekranda kalır, kredi bir kez düşer. */
                    <button
                      type="button"
                      className="cp-send"
                      aria-label="Yanıtı durdur"
                      title="Yanıtı durdur"
                      onClick={stopGeneration}
                    >
                      <Square className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  ) : !examChrome && (input.trim() || pendingFile || pendingRemote) ? (
                    <button
                      type="submit"
                      className="cp-send"
                      aria-label="Gönder"
                    >
                      <Send className="h-4 w-4" aria-hidden />
                    </button>
                  ) : null}
                  {!examChrome &&
                  (voiceMode || (!loading && !(input.trim() || pendingFile || pendingRemote))) ? (
                    <button
                      type="button"
                      className={cn("cp-sor-voice-chip", voiceMode && "is-live")}
                      aria-pressed={voiceMode}
                      onClick={toggleVoiceMode}
                    >
                      {voiceModeLabel(voiceMode, {
                        talking,
                        listening,
                        loading,
                        idle: "Cortex Plus ile konuş",
                      })}
                      <AudioLines className="h-3.5 w-3.5 opacity-80" aria-hidden />
                    </button>
                  ) : null}
                </div>
              </div>
            </form>
            </>
            )}
            </div>

          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept={CHAT_UPLOAD_ACCEPT}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            attachPending(file);
          }}
        />
        {/* "+" menüsündeki "Fotoğraf çek" ana ekranda da arka kamerayı açar (30 Kasım 2026, canlı test: giriş yalnız
            sohbet ekranında vardı, ana ekranda düğme hiçbir şey yapmıyordu). 10 Aralık 2026 (PR-4B): alt çubuğun "+"
            sayfasındaki "Kamera" her görünümde aynı girişi açar. */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) attachPending(file);
          }}
        />

        {/* Öğretmen v3 ana ekranında eski araç satırı yok: periyodik tablo "+" menüsünden, burada açılır. */}
        {v3 ? periodicTableModal : null}
        {attachmentChoice}
        <StartHub
          open={startHubOpen}
          onClose={() => setStartHubOpen(false)}
          onScanProblem={() => {
            setStartHubOpen(false);
            setUploadOpen(true);
          }}
        />
        <UploadModal
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onPick={attachPending}
          onRemote={attachRemote}
        />
        <SubjectModal
          open={subjectOpen}
          value={subject}
          onClose={() => setSubjectOpen(false)}
          onSelect={setSubject}
        />

        <CreditGate
          open={paywall}
          onOpenChange={setPaywall}
          {...chatGateProps(paywallCode, gatePremium)}
          returnPath={returnPath}
          isPremium={isPremium}
        />
      </>
    );
  }

  function bubbleClass(message: Message, index?: number) {
    if (message.role === "user") {
      return userBubbleClass();
    }
    const streaming =
      isMinimalSor &&
      loading &&
      index != null &&
      index === messages.length - 1 &&
      message.content.length > 0;
    return cn(
      "mr-auto max-w-[92%] rounded-2xl px-3 py-2 text-sm",
      isParity
        ? cn(
            "cs-sor-bubble--assistant cs-sor-bubble-enter",
            message.isError && "cs-sor-bubble--error",
            streaming && "cs-sor-bubble--streaming",
          )
        : "rounded-lg border",
    );
  }

  function userBubbleClass() {
    return cn(
      "ml-auto max-w-[85%] rounded-2xl px-3 py-2 text-sm font-medium",
      isParity
        ? "cs-sor-bubble--user cs-sor-bubble-enter"
        : "rounded-lg bg-primary text-primary-foreground",
    );
  }

  return (
    <>
      <div
        className={cn(
          "flex flex-col gap-4",
          isParity && "flex-1 pb-4",
          isMinimalSor && "cs-sor-view cs-sor-view--shell gap-0 pb-0",
        )}
      >
        {documentNotice}
        {!isParity ? (
          <div className="flex flex-wrap gap-2">
            {quickActions.filter((action) => action.advanced !== true || allowAdvanced).map((action) => (
              <Button
                key={action.id}
                type="button"
                variant="secondary"
                size="sm"
                disabled={loading}
                onClick={() => send(action.prompt, action.advanced)}
              >
                {action.label}
              </Button>
            ))}
          </div>
        ) : null}

        {hasDocuments && !isParity ? (
          <div className="flex flex-col gap-2 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox
                checked={useDocuments}
                onCheckedChange={(value) => value === true ? setUseDocuments(true) : chooseGeneral()}
              />
              Yüklediğim dokümanları kaynak olarak kullan
            </label>
            {useDocuments ? (
              <fieldset className="ml-6 flex flex-wrap gap-3 text-xs text-[var(--cs-muted)]">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="doc-mode"
                    checked={documentsOnly}
                    onChange={() => setDocumentsOnly(true)}
                  />
                  Yalnızca belgem
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="doc-mode"
                    checked={!documentsOnly}
                    onChange={() => setDocumentsOnly(false)}
                  />
                  Belgem + genel bilgi
                </label>
              </fieldset>
            ) : null}
          </div>
        ) : null}

        {isParity ? renderSourceMode() : null}

        {isParity && !isMinimalSor && messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
            <p className="text-lg font-semibold tracking-tight">
              {greetingLine ?? "Merhaba, bugün ne çalışalım?"}
            </p>
            {greetingSubline ? (
              <p className="max-w-xs text-sm text-[var(--cs-muted)]">{greetingSubline}</p>
            ) : null}
            {showEmptyStarter ? (
              <>
                <Button
                  type="button"
                  className="cs-btn-primary rounded-full px-8"
                  disabled={loading}
                  onClick={() =>
                    send(
                      startPrompt ??
                        "Bugün hangi konuda çalışmak istiyorsun? Bana kısaca anlat.",
                    )
                  }
                >
                  {startLabel}
                </Button>
                {starterPrompts?.length ? (
                  <div className="flex max-w-md flex-wrap justify-center gap-2">
                    {starterPrompts.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        disabled={loading}
                        className="rounded-full border border-[var(--cs-border)] px-3 py-1.5 text-xs text-[var(--cs-muted)] hover:border-[var(--cs-primary)] hover:text-white"
                        onClick={() => send(item.prompt)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}

        {isMinimalSor ? (
          <div className="cs-sor-main">
            <div
              className={cn(
                "cs-sor-empty-layer",
                !showMinimalEmpty && "cs-sor-empty-layer--hidden",
              )}
              aria-hidden={!showMinimalEmpty}
            >
              <div className="cs-sor-greeting-block">
                <p className="cs-sor-greeting">
                  {greetingLine ?? "Merhaba, bugün ne çalışalım?"}
                </p>
                {greetingSubline ? (
                  <p className="cs-sor-greeting-sub">{greetingSubline}</p>
                ) : null}
              </div>
            </div>

            {showMinimalMessages ? (
              <div
                ref={messagesScrollRef}
                className="cs-sor-messages min-h-0 flex-1 space-y-3"
                aria-live="polite"
              >
                {messages.map((message, index) => (
                  <div
                    key={index}
                    className={bubbleClass(message, index)}
                    role={message.isError ? "alert" : undefined}
                  >
                    {message.role === "user" ? (
                      displayUserText(message.content)
                    ) : message.solve ? (
                      <SolutionView
                        phase={message.solve}
                        initialTutorStyle={tutorStyle}
                        onDiscuss={(prompt) => void send(prompt)}
                      />
                    ) : message.content ? (
                      <TutorReplyView
                        content={loading && index === messages.length - 1 ? maskStreamingMarkdown(message.content) : message.content}
                        variant="parity"
                        disabled={loading}
                        onPrompt={(prompt) => void send(prompt)}
                        tutorStyle={tutorStyle}
                        quickActions={index === messages.length - 1}
                      />
                    ) : null}
                    <PdfSource label={message.pdfSource} />
                  </div>
                ))}
                {loading &&
                (messages.length === 0 ||
                  messages[messages.length - 1]?.role === "user" ||
                  messages[messages.length - 1]?.content === "") ? (
                  <div
                    className={cn(
                      "mr-auto max-w-[92%] rounded-2xl px-3 py-2.5",
                      "cs-sor-bubble--assistant cs-sor-bubble--thinking cs-sor-bubble-enter",
                    )}
                  >
                    <SorTypingDots label={thinkingLabel} />
                  </div>
                ) : null}
                <div ref={messagesEndRef} className="h-px shrink-0" aria-hidden />
              </div>
            ) : null}
          </div>
        ) : null}

        {!isMinimalSor ? (
        <div
          className={cn(
            isParity
              ? cn(
                  "min-h-[120px] flex-1 space-y-3 overflow-y-auto py-2",
                  isMinimalSor && "cs-sor-messages min-h-0 py-0",
                )
              : "min-h-[280px] space-y-3 rounded-lg border p-3",
          )}
          aria-live="polite"
        >
          {!isParity && messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Bir soru yaz ya da yukarıdaki hızlı eylemlerden birini seç.
            </p>
          ) : null}
          {messages.map((message, index) => (
            <div key={index} className={bubbleClass(message)}>
              {message.role === "user" ? (
                displayUserText(message.content)
              ) : (
                <TutorReplyView
                  content={loading && index === messages.length - 1 ? maskStreamingMarkdown(message.content) : message.content}
                  variant={isParity ? "parity" : "default"}
                  disabled={loading}
                  onPrompt={(prompt) => void send(prompt)}
                  tutorStyle={tutorStyle}
                  quickActions={index === messages.length - 1}
                />
              )}
            </div>
          ))}
          {loading && !isParity ? (
            <p className="text-xs text-muted-foreground">{thinkingLabel}</p>
          ) : null}
          {loading && isParity && !isMinimalSor ? (
            <p className="text-xs text-[var(--cs-muted)]">{thinkingLabel}</p>
          ) : null}
        </div>
        ) : null}

        {status && !isParity ? (
          <Badge variant="secondary" className="w-fit">
            {status}
          </Badge>
        ) : null}

        {isParity ? (
          isMinimalSor ? (
            <div className="cs-sor-dock">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept={CHAT_UPLOAD_ACCEPT}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  await handleAttachmentFile(file);
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  await handleAttachmentFile(file);
                }}
              />
              <form
                className="cs-sor-composer"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (input.trim()) send(input);
                }}
              >
                {showAttachments ? (
                  <div className="cs-sor-attach-wrap">
                    {attachMenuOpen ? (
                      <div className="cs-sor-attach-menu" role="menu">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => cameraInputRef.current?.click()}
                        >
                          <Camera className="h-4 w-4 shrink-0" aria-hidden />
                          Fotoğraf çek
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <Paperclip className="h-4 w-4 shrink-0" aria-hidden />
                          Dosya ekle
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            startVoiceInput();
                          }}
                        >
                          <Mic className="h-4 w-4 shrink-0" aria-hidden />
                          {listening ? "Dinliyorum — bitir" : "Sesle sor"}
                        </button>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      className="cs-sor-attach"
                      aria-label="Ekle"
                      aria-expanded={attachMenuOpen}
                      aria-haspopup="menu"
                      onClick={() => setAttachMenuOpen((open) => !open)}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                ) : null}
                <Textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder={placeholder ?? "Sorunu yaz…"}
                  rows={1}
                  aria-label="Mesajın"
                  disabled={loading}
                  className="min-h-[44px] flex-1 resize-none border-0 bg-transparent text-sm shadow-none focus-visible:ring-0"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      if (input.trim()) send(input);
                    }
                  }}
                />
                {loading ? (
                  <button
                    type="button"
                    className="cs-sor-send"
                    aria-label="Durdur"
                    onClick={stopGeneration}
                  >
                    ■
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    className="cs-sor-send"
                    aria-label="Gönder"
                  >
                    ↑
                  </button>
                )}
              </form>
            </div>
          ) : (
          <div className="sticky bottom-0 space-y-2 pb-1">
            {founder ? null : quotaHint ? (
              <p className="text-center text-sm text-[var(--cs-muted)]">
                {quotaHint}
              </p>
            ) : allowAdvanced || tutorStyleLabel ? (
              <p className="text-center text-sm text-[var(--cs-muted)]">
                {[
                  tutorStyleLabel ? `Stil: ${tutorStyleLabel}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            <div
              className={cn(
                "relative flex justify-center",
                !showSubjectPicker && "hidden",
              )}
            >
              <button
                type="button"
                className="rounded-full border border-[var(--cs-border)] bg-[var(--cs-pill)] px-4 py-1.5 text-sm"
                onClick={() => setSubjectOpen((v) => !v)}
                aria-expanded={subjectOpen}
              >
                {subject || "Ders seç"}
              </button>
              {subjectOpen ? (
                <ul className="absolute bottom-full z-10 mb-2 max-h-48 w-48 overflow-auto rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] py-1 text-sm shadow-lg">
                  {SUBJECTS.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        className="block w-full px-4 py-2 text-left hover:bg-[var(--cs-pill)]"
                        onClick={() => {
                          setSubject(s);
                          setSubjectOpen(false);
                        }}
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept={CHAT_UPLOAD_ACCEPT}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.type.startsWith("image/")) {
                  await solvePhoto(file, "");
                  return;
                }
                setLoading(true);
                const generation = chatGeneration.current;
                try {
                  const docId = await uploadAttachment(file);
                  if (generation !== chatGeneration.current) return;
                  const prompt =
                    file.type.startsWith("image/")
                      ? "Bu görseldeki soruyu veya konuyu adım adım çöz ve açıkla."
                      : "Yüklediğim dosyayı özetle ve sorularımı yanıtlamaya hazır ol.";
                  await send(prompt, false, docId ?? undefined, true);
                } catch (error) {
                  if (generation !== chatGeneration.current) return;
                  toast.error(
                    error instanceof Error
                      ? error.message
                      : "Dosya gönderilemedi.",
                  );
                  setLoading(false);
                }
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                await solvePhoto(file, "");
              }}
            />
            <form
              className="cs-composer flex items-end gap-2 p-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (input.trim()) send(input);
              }}
            >
              {showAttachments ? (
                <>
                  <button
                    type="button"
                    className="rounded-full p-2 text-[var(--cs-muted)]"
                    aria-label="Dosya ekle"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    className="cs-btn-primary flex rounded-full p-2"
                    aria-label="Kamera"
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    <Camera className="h-5 w-5" />
                  </button>
                </>
              ) : null}
              <Textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={answerPlaceholder ?? placeholder ?? "Sor, konuş veya dosya gönder"}
                rows={1}
                aria-label="Mesajın"
                className="min-h-[44px] flex-1 resize-none border-0 bg-transparent text-sm shadow-none focus-visible:ring-0"
              />
              <button
                type="button"
                className={cn(
                  "rounded-full p-2",
                  listening
                    ? "text-[var(--cx-text-brand)]"
                    : "text-[var(--cs-muted)]",
                )}
                aria-label={listening ? "Kaydı bitir" : "Mikrofon"}
                disabled={transcribing}
                onClick={startVoiceInput}
              >
                <Mic className="h-5 w-5" />
              </button>
              <Button
                type="submit"
                disabled={loading || !input.trim()}
                className="cs-btn-primary shrink-0 rounded-full px-4"
              >
                {loading ? "…" : "Konuş"}
              </Button>
            </form>
          </div>
          )
        ) : (
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
          >
            <Textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Sorunu yaz…"
              rows={3}
              aria-label="Mesajın"
            />
            <Button type="submit" disabled={loading || !input.trim()}>
              Gönder
            </Button>
            {loading ? (
              <Button type="button" variant="outline" onClick={stopGeneration}>
                Durdur
              </Button>
            ) : null}
          </form>
        )}
      </div>

      <CreditGate
        open={paywall}
        onOpenChange={setPaywall}
        {...chatGateProps(paywallCode, gatePremium)}
        returnPath={returnPath}
        isPremium={isPremium}
      />
    </>
  );
}

/**
 * Geçmiş satırı aynı sayfada `?sohbet=` değiştirir. Sunucu yeni mesajları
 * gönderir; state yalnızca ilk kurulurken okunursa adres çubuğu ile ekran
 * ayrışır. Konuşma kimliği değişince oturum baştan kurulur.
 */
export function ChatPanel(props: ComponentProps<typeof ChatPanelSession>) {
  const [closed,setClosed] = useState(false);
  useEffect(() => onLessonPrivacy(change => {
    if (change === "signout") setClosed(true);
  }), []);
  if (closed) return <p role="status">Oturum veya geçmiş değişti. Sayfayı yeniden aç.</p>;
  const key = [props.initialConversationId, props.initialDocumentId, props.initialDocumentUnavailable, props.initialPdfIntro].join(":");
  return <ChatPanelSession key={key} {...props} />;
}

function ChatDeckOffer(props: ComponentProps<typeof VoiceDeckOffer>) {
  const summary = useSyncExternalStore(subscribeCredits, getCreditState, () => null)?.summary;
  return <VoiceDeckOffer {...props} balance={summary?.unlimited ? undefined : summary?.totalCredits} />;
}
