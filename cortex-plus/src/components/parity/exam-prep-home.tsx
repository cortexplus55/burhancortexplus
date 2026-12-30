"use client";

import { ProgrammeNote } from "./programme-note";
import type { ProgrammeSource } from "@/lib/curriculum/university-courses";

import { LabReviewList } from "@/components/chat/realtime/lab-review";
import { studioScreen } from "@/lib/studio-screen";
import { TWIN_EXAM_PLAIN_LABEL } from "@/lib/learning/mock-exam/past-questions";
import { triggerHaptic } from "@/lib/platform/native";
import { markNodeClick } from "@/lib/learning/node-open-click";
import { primeInstantLesson, type LessonPreview } from "@/lib/learning/instant-lesson";
import { gradeOfLabel, topicOnlyLabel } from "@/lib/learning/path-labels";
import { FirstTopicLockCard } from "@/components/parity/first-topic-lock";
import type { FirstTopicSummary } from "@/components/parity/exam-node/gates";
import Link from "next/link";
import { HOLIDAY_BADGE, turkishHolidayOn } from "@/lib/learning/tr-calendar";
import { useRouter } from "next/navigation";
import { useRefreshCachedRender } from "@/lib/ui/route-freshness";
import { type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isPrepView, NEXT_MORE_LABEL, PREP_TOOLS_LABEL, PREP_VIEW_EVENT, PREP_VIEW_LABEL, type PrepView } from "@/lib/learning/prep-view";
import { createPortal } from "react-dom";
import {
  AudioLines,
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardCheck,
  Crosshair,
  FileText,
  Flag,
  Flame,
  FolderOpen,
  Gauge,
  Layers,
  LineChart,
  Lock,
  MessageCircle,
  Camera,
  MessagesSquare,
  Mic,
  MoreHorizontal,
  Swords,
  PenLine,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  Settings,
  Share2,
  Target,
  Timer,
  X,
  Zap,
  LayoutGrid,
  Headphones,
  Clapperboard,
  SkipForward,
} from "lucide-react";
import { toast } from "sonner";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { addDays, isoWeekday, istanbulDay } from "@/lib/istanbul-day";
import type { PracticeGoal } from "@/lib/curriculum/program-practice";
import type { readExamGoal, readProgramGoal } from "@/lib/learning/target-plan";
import { suggestSavedLesson } from "@/lib/learning/lesson-revisit";
import { examPrepCramSheetHref } from "@/lib/learning/cram-sheet";
import {
  PLAN_NODE_META,
  type NodeStatus,
  type PlanNodeKind,
} from "@/lib/learning/exam-prep-plan";
import {
  examPrepAssessmentHref,
  examPrepIntroHref,
  examPrepNodeHref,
  examPrepNodeResultHref,
  examPrepReviewsHref,
  examPrepSavedReviewHref,
} from "@/lib/learning/exam-prep-hrefs";
import {
  topicProgressFromNodes,
} from "@/lib/learning/exam-prep-ui-path";
import { STUDY_PATH_HINT, mockExamSetupHref, studyNodeAria, type StudyToolGroup } from "@/lib/learning/study-tools";
import {
  PATH_STEP_COPY,
  activePathNode,
  openStepLabel,
  pathStepAccess,
  stepCreditChip,
  stepChargeNow,
} from "@/lib/learning/path-step-access";
import { creditLabel } from "@/lib/credits/config";
import { deferredReviewRef } from "@/lib/learning/mock-exam/deferred-review";
import { pathStepLabels } from "@/lib/learning/path-step-labels";
import { sectionSketchHref, type SectionMediaTopic } from "@/lib/learning/path-section-media";
import { prepProgressScope } from "@/lib/learning/progress-freshness";
import { useProgressFreshness } from "@/components/parity/progress-freshness";
import { FreeActivityPicker } from "@/components/parity/free-activity-picker";
import { PATH_FAR_NOTE, farNodeIds } from "@/lib/learning/study-path-window";
import { buildPathSections, distinctTopicCount, sectionMasteryPct, sectionStatusLine } from "@/lib/learning/path-sections";
import {
  applyDisplayDates,
  isIsoDay,
  isShortPlan,
  pathNodeWhenLabel,
  pathOriginDay,
  sectionDoneLabel,
  sectionHolidayNotes,
  sectionWhenLabel,
} from "@/lib/learning/path-dates";
import { examDayLabel } from "@/lib/learning/exam-time";
import { isLevelNode, LEVEL_NODE_ID, levelNodeAria } from "@/lib/learning/path-level";
import { StudyToolsHub } from "@/components/parity/study-tools-hub";
import { ExamPrepProgress } from "@/components/parity/exam-prep-progress";
import { PrepDueReviewCard } from "@/components/parity/prep-review-card";
import { PrepExpressCard, type PrepExpressCardProps } from "@/components/parity/prep-express-card";
import { isRestudyTourNode } from "@/lib/learning/free-restudy";
import {
  buildPrepProgressView,
  type PrepProgressView,
} from "@/lib/learning/prep-progress-view";
import { isCountedPathStep, METRIC_HINT, METRIC_LABEL } from "@/lib/learning/prep-metrics";
import { nodeHeading } from "@/lib/learning/node-heading";
import { groupNodesByPhase } from "@/lib/learning/exam-plan-phases";
import { cn } from "@/lib/utils";
import { MOMENT_MS, startMoment } from "@/lib/ui/moment";
import { isPathMemory, pathMemoryKey, readMoment, writeMoment, type PathMemory } from "@/lib/ui/moment-memory";
import { formatDayLong } from "@/lib/format";
import { PrepBasicsPanel } from "@/components/parity/prep-basics-panel";
import { PrepDeleteButton } from "@/components/parity/prep-delete-button";
import {
  buildPrepRadarView,
  tempoFromProgress,
} from "@/lib/learning/prep-radar";
import { prepStars } from "@/lib/stars/rules";
import { activityDurationMinutes, LESSON_MIN_MINUTES } from "@/lib/learning/activity-duration";
import { TOPIC_ONLY_NOTICE } from "@/lib/learning/prep-source";
import { PREP_HOME_COPY } from "@/lib/learning/exam-wizard-copy";
import { PrepMaterialAdder } from "@/components/parity/prep-add-material";
import { PendingMaterialsBanner } from "@/components/parity/pending-materials-banner";
import { ClassShareButton } from "@/components/parity/class-share-button";
import { NextTerm } from "@/components/parity/exam-term-review";
import { ExamResultCard, type ExamResultCardProps } from "@/components/parity/exam-result-card";
import { PrepRadio } from "@/components/parity/prep-radio";
import { PREP_RADIO_NAME, type RadioItem } from "@/lib/learning/prep-radio";
import { examPrepRestudyHref } from "@/lib/learning/exam-prep-hrefs";
import "@/styles/prep-home-cx.css";
import "@/styles/path-step-access.css";
import "@/styles/report-card.css";
import { BADGE_LABEL, BADGE_TONE, type MasteryBadge } from "@/lib/learning/mastery-policy";
import { EmojiLabel } from "@/components/ui/emoji-label";
import {
  ExamPrepSettingsPanel,
  type PrepSettingsInitial,
} from "@/components/parity/exam-prep-settings-panel";

/** Kabuğun "focus" başlığındaki simge yeri (sor-shell). */
export const PREP_TOP_SLOT_ID = "cp-sor-top-slot";
const INTRO_NODE_ID = LEVEL_NODE_ID;

export type HomeNode = {
  id: string;
  kind: PlanNodeKind;
  title: string;
  dayIndex: number;
  sortOrder: number;
  status: NodeStatus;
  /** Ücretsiz hesapta 1. konunun dışında (Paket J takip #1): tıklayınca Plus kartı anında açılır. */
  planLocked?: boolean;
  firstLessonCredits?: number;
  sessionMeta?: {
    adaptiveReason?: string;
    mockReview?: { examId: string; firstQuestionId: string };
    objective?: string;
    sourcePages?: number[];
    durationMinutes?: number;
    /** İçerikten ölçülen süre (`activityDurationMinutes`); öğrenciye yazılan tek süre. */
    activityMinutes?: number;
    role?: string;
    calendarDate?: string;
    startTime?: string;
    outsideWindow?: boolean;
    topicId?: string;
    topicTitle?: string;
    /** Uzun planın tarihe bağlı tekrarı (30 Ekim 2026); yolda "Aralıklı Tekrar ve Kontrol" bölümünde. */
    longReview?: number;
    checkpoint?: string;
  } | null;
};

function planDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${minutes} dakika`;
  return remainder ? `${hours} saat ${remainder} dakika` : `${hours} saat`;
}

// Yolun görünüm için dağıttığı tarihlerden hedef üretme. Yalnız kayıttaki
// bugünden itibaren kalan planlı adımlar. Hafta, ay sonunda kesilmez.
function remainingProgramWork(nodes: readonly HomeNode[], skipKinds: ReadonlySet<string>, today: string,
  examDate: string | null, badges: Record<string, MasteryBadge>, practice: PracticeGoal[]) {
  const sunday = addDays(today, 7 - isoWeekday(today));
  const month = today.slice(0, 7);
  const weekly: HomeNode[] = [];
  const monthly: HomeNode[] = [];
  for (const node of nodes) {
    const date = node.sessionMeta?.calendarDate;
    if ((node.status !== "ready" && node.status !== "locked") || node.planLocked || node.sessionMeta?.outsideWindow ||
        !isCountedPathStep(node, skipKinds) || !isIsoDay(date) || date < today || (examDate && date > examDate)) continue;
    const time = Date.parse(date);
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) continue;
    if (date <= sunday) weekly.push(node);
    if (date.startsWith(month)) monthly.push(node);
  }
  function priority(steps: HomeNode[], period: string) {
    const ordered = steps.slice().sort((a, b) => a.sortOrder - b.sortOrder);
    const byName = new Map(practice.map(p => [p.topic, p]));
    const weak = [...new Set(ordered.map(s => s.sessionMeta?.topicTitle?.trim()).filter((t): t is string =>
      !!t && badges[t.toLocaleLowerCase("tr-TR")] === "weak"))];
    if (weak.length && weak.every(t => byName.has(t))) {
      const best = weak.map(t => byName.get(t)!).sort((a, b) => b.priority - a.priority)[0]!;
      const why = best.focus === "lastWeek" ? "Son hafta, test ağırlığını da dikkate aldık."
        : best.focus === "reference" ? "Geçmiş taban sırası hedefinden daha iyi. Test ağırlığını da dikkate aldık."
        : "Zayıf konuların içinde net kaybın burada en yüksek.";
      const due = ordered.filter(s => s.sessionMeta?.topicTitle?.trim() === best.topic)
        .map(s => s.sessionMeta!.calendarDate!).sort().at(-1)!;
      const date = new Date(due).toLocaleDateString("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" });
      if (best.wrong) return period + " önceliği " + best.topic + ". " + why + " Son " + best.answered +
        " alıştırmada " + best.net.toLocaleString("tr-TR") + " net. " + date + " gününe kadar " +
        (period === "Haftanın" ? best.wrong + " yanlışını yeniden çöz." : "aynı konuda yeni örneklerle ilerlemeni kontrol et.");
    }
    for (const level of ["weak", "developing", "unmeasured", "learned"]) {
      for (const step of ordered) {
        const title = step.sessionMeta?.topicTitle?.trim();
        if (!title || (badges[title.toLocaleLowerCase("tr-TR")] ?? "unmeasured") !== level) continue;
        const reason = level === "weak" ? "Son çalışmanda zorlandığın noktaları bir örnekle tekrar et."
          : level === "developing" ? "Gelişen becerini yeni bir örnekle pekiştir."
          : level === "learned" ? "Öğrendiklerini kısa bir tekrarla hatırla."
          : "Henüz ölçüm yok. Takvimindeki ilk konuyla başla.";
        return period + " önceliği " + title + ". " + reason;
      }
    }
  }
  return {
    count: [weekly.length && `Bu hafta ${weekly.length} adım`, monthly.length && `Bu ay ${monthly.length} adım`].filter(Boolean).join(" · "),
    week: priority(weekly, "Haftanın"), month: priority(monthly, "Ayın"),
  };
}

/**
 * Düğümün simgesi — kıyas ürünündeki gibi etkinlik türünü söylüyor, sıra numarasını
 * değil. Kilitli düğümde tür yerine kilit: "bu daha açılmadı" tek bakışta
 * okunuyor. Test düğümleri harfle (AB / ABCD), podcast altıgenle ayrılıyor.
 */
/**
 * Kilitli adım da türünü gösterir (8 Kasım 2026, ürün sahibi: "iç ekranlar premium olsun"): önceden bütün kilitli
 * adımlar aynı gri kilitti, yol tek renk bir diziydi. Şimdi tür simgesi soluk ve köşede küçük kilit; renk türden
 * (Çalışma Stüdyosu kartlarıyla aynı, `data-kind`).
 */
function isExamReview(node: HomeNode): boolean {
  return deferredReviewRef(node.kind, node.sessionMeta) !== null;
}

function stepPriceLabel(title: string, node: HomeNode) {
  return isExamReview(node) ? `${title} · ${creditLabel(0)}` : stepCreditChip(title, node.kind);
}

function NodeGlyph({ node }: { node: HomeNode }) {
  if (isLevelNode(node.id)) return <Flag className="h-6 w-6" aria-hidden />;
  if (node.status === "locked") {
    return (
      <>
        <KindGlyph node={node} />
        <Lock className="cp-puck-lock" aria-hidden />
      </>
    );
  }
  return <KindGlyph node={node} />;
}

function KindGlyph({ node }: { node: HomeNode }) {
  const icon = "h-6 w-6";
  switch (node.kind) {
    case "quiz":
      return (
        <span className="cp-path-letters" aria-hidden>
          AB
          <br />
          CD
        </span>
      );
    case "true_false":
      return (
        <span className="cp-path-letters" aria-hidden>
          AB
        </span>
      );
    case "podcast":
      return <AudioLines className={icon} aria-hidden />;
    case "qa":
      return <MessagesSquare className={icon} aria-hidden />;
    case "oral":
      return <Mic className={icon} aria-hidden />;
    case "flashcards":
      return <Layers className={icon} aria-hidden />;
    case "spaced":
      return <RotateCcw className={icon} aria-hidden />;
    case "gaps":
      return <Crosshair className={icon} aria-hidden />;
    case "focused":
      return <Target className={icon} aria-hidden />;
    case "written_exam":
      return <PenLine className={icon} aria-hidden />;
    case "final_check":
      return <ClipboardCheck className={icon} aria-hidden />;
    case "readiness":
      return <Flag className={icon} aria-hidden />;
    default:
      return <FileText className={icon} aria-hidden />;
  }
}

/** Düğüm biçimi: podcast altıgen, test kare, geri kalanı daire. */
function nodeShape(node: Pick<HomeNode, "id" | "kind">): "hex" | "square" | "round" {
  if (isLevelNode(node.id)) return "round";
  if (node.kind === "podcast") return "hex";
  if (node.kind === "quiz" || node.kind === "true_false") return "square";
  return "round";
}

function labelsFor(topicLabels: string[], rows: { title: string }[]): string[] {
  return topicLabels.length ? topicLabels : rows.map((row) => row.title);
}

/** "Birim Çember · Ders · notlar s.10–18" → "Birim Çember". */
/**
 * Yol düğümünün etiketi. Bölüm başlığı zaten konuyu söylüyorsa ("Mantığa Giriş · …")
 * her düğümde "Mantığa Giriş · Konu testi" tekrarı yerine yalnız etkinliğin adı yazılır.
 */
export function pathNodeLabel(heading: string, kindTitle: string, sectionTitle?: string | null): string {
  const norm = (value: string) => value.split(" · ")[0].trim().toLocaleLowerCase("tr-TR");
  if (!heading.trim() || heading.trim() === kindTitle.trim()) return kindTitle;
  if (sectionTitle && norm(sectionTitle) && norm(heading) === norm(sectionTitle)) return kindTitle;
  return `${heading} · ${kindTitle}`;
}


export type PrepMaterial = {
  id: string;
  name: string;
  kindLabel: string;
  href: string;
  /** Faz 2 (madde 5): "İşlenen kapsam: Sayfa 1–N / Toplam T sayfa. …" (dosyanın tamamı işlendiyse yok). */
  coverageNote?: string | null;
};

export type LearningTrackingView = {
  programProgressPct: number;
  programLabel: string;
  topicMasteryPct: number | null;
  topicMasteryLabel: string;
  measuredTopicCount: number;
  unmeasuredTopicCount: number;
  examReadinessPct: number;
  examReadinessLabel: string;
  claimFullyReady: boolean;
  coveragePct?: number;
  measuredSuccessPct?: number | null;
  mockPct?: number | null;
  retentionPct?: number | null;
};

/** Plus türü atlanmayan hesap (varsayılan); her çizimde yeni dizi kurulmasın. */
const NO_SKIP_KINDS: readonly string[] = [];

/**
 * Önbellekten geri gelen çizimi sunucudan yeniler (geri/ileri ve 4 Aralık 2026'dan beri istemci önbelleğinden gelen
 * her açılış). Ortak kanca: `route-freshness.ts` (kabuk da aynısını çağırır; aynı geçişte tek yenileme).
 */
export function useFreshOnRestore(renderId: string | undefined, router: { refresh: () => void }) {
  useRefreshCachedRender(renderId, router);
}

export function ExamPrepHome({
  prepId,
  title,
  examType,
  examDate,
  daysLabel,
  progressPct,
  nodes,
  renderId,
  renderedAt = null,
  studyOwnerId = null,
  pathSkipKinds = NO_SKIP_KINDS,
  lessonPreview = null,
  hasTopic,
  activeTopicLabel,
  needsIntro,
  introPending = false,
  startHref,
  canShare = false,
  initialShared = false,
  scheduleSummary = null,
  initialPlan = null,
  learningTracking = null,
  uiV2 = false,
  openMisconceptions = 0,
  settings = null,
  documentId = null,
  documentName = null,
  topicsDone = 0,
  topicCount = 0,
  programme,
  topicLabels = [],
  topicOptions = [],
  materials = [],
  readinessClaim = null,
  topicWarnings = {},
  progressView = null,
  targetScore = null,
  creatorLabel = "Sen",
  schoolName = null,
  joinedFromSchool = false,
  joinCount = 0,
  lastResult = null,
  nodeScores = {},
  topicPercents = {},
  topicBadges = {},
  lockedPickId = null,
  openedNodeIds = [],
  dueReviews = 0,
  pendingMaterials = 0,
  createdAt = null,
  examTime = null,
  examPlace = null,
  nodeDoneOn = {},
  examResult = null,
  firstTopicLock = null,
  officialNote = null,
  programGoal = null,
  examGoal = null,
  programPractice = [],
  radioItems = [],
  analysis = null,
  program = null,
  pathFooter = null,
  express = null,
}: {
  prepId: string;
  /**
   * K5 Ekspres mod (bayrak `express_mode`): sınava 2 gün ya da daha az kalınca Çalışma Yolu'nun başında kart. Sayfa yalnız
   * pencerede ve bayrak öğrencinin hesabında açıkken verir; yoksa null (kart yok, görünüm bugünkü gibi).
   */
  express?: PrepExpressCardProps | null;
  /**
   * Resmî müfredat hazırlığında "Analiz & Pekiştirme" ve "Kişisel Program" sekmeleri (29 Kasım 2026). Verilmezse
   * sekme de yok (belgeli hazırlık). Önce bu bloklar yolun üstünde birkaç ekran yer kaplıyordu.
   */
  analysis?: ReactNode;
  program?: ReactNode;
  /** Çalışma Yolu sekmesinin sonunda (ör. kamp teklifi); ilk ekranda yolun önüne geçmez. */
  pathFooter?: ReactNode;
  /** Sınav Radyosu (Faz 7): sesi önbellekte olan kayıtlı podcast bölümleri, sırayla; boşsa düğme yok. */
  radioItems?: RadioItem[];
  /** Resmî müfredattan kurulduysa kaynak notu (sunucuda kayıttan üretilir). */
  officialNote?: string | null;
  programGoal?: ReturnType<typeof readProgramGoal>;
  examGoal?: ReturnType<typeof readExamGoal>;
  programPractice?: PracticeGoal[];
  /** 1. konu özeti; ücretsiz hesapta kilitli adım varsa dolu (`freeTopicLocks`). */
  firstTopicLock?: FirstTopicSummary | null;
  /**
   * Sınav sabahı kâğıdının kilidi (Paket J3 #14). Sınıfla paylaşım 20 Kasım 2026'dan beri üst simgelerdeki
   * `ClassShareButton`'da; bağlantıyı sunucu açar (`/api/learning/exam-prep/share-code`).
   */
  /** Merkezi Kredi (3 Aralık 2026): sınav sabahı kâğıdında Plus kilidi yok (ilk açılış 3 Kredi, sayfada). */
  shareTools?: Record<string, never> | null;
  /** Sınav günü geçince not sorusu ya da başarı kartı (Paket J3 #14). */
  examResult?: ExamResultCardProps | null;
  /** Hazırlığın kurulduğu belge; konu haritası oradan yenilenir. */
  documentId?: string | null;
  documentName?: string | null;
  title: string;
  examType: string;
  examDate: string | null;
  daysLabel: string;
  progressPct: number;
  nodes: HomeNode[];
  /**
   * Sunucu çiziminin kimliği (29 Kasım 2026, P0): telefonun geri hareketiyle dönülünce sayfa istemci önbelleğinden
   * eski verisiyle geliyordu; 2. adım bitmişken "1 bitmiş adımı yeniden çöz" yazıyordu. Aynı kimlik ikinci kez
   * görülürse sayfa sunucudan yenilenir (`useFreshOnRestore`).
   */
  renderId?: string;
  /**
   * Sunucu çiziminin zamanı (ms, 1 Aralık 2026): bir etkinlik bu çizimden sonra bittiyse (`markProgressStale`) sayfa
   * açılırken sunucudan yenilenir; İlerleme sekmesi ve Hazırlık puanı yenileme yapılmadan güncel görünür.
   */
  renderedAt?: number | null;
  studyOwnerId?: string | null;
  /**
   * Ücretsiz hesapta açılamayan Plus türleri (`pathSkipKinds`): yol bölümlerinin "N adım" satırı üst sayaçla
   * ("0 / 28 adım") aynı işlevden sayılır (`countPathSteps`).
   */
  pathSkipKinds?: readonly string[];
  /** Sıradaki havuz dersinin ilk ekranı (anında açılış, `instant-lesson.ts`). */
  lessonPreview?: { nodeId: string; preview: LessonPreview } | null;
  hasTopic: boolean;
  activeTopicLabel?: string | null;
  needsIntro: boolean;
  /** Tanı ertelendi ve hâlâ yapılmadı — hatırlatılır. */
  introPending?: boolean;
  startHref: string;
  /** Okulu seçilmemiş kullanıcıya paylaşım düğmesi gösterilmez. */
  canShare?: boolean;
  initialShared?: boolean;
  scheduleSummary?: string | null;
  initialPlan?: { requiredMinutes: number; dailyMinutes: number; daysLeft: number } | null;
  /** Stage 6 — three separate indicators when pdf_learning_v2 is on. */
  learningTracking?: LearningTrackingView | null;
  /** Stage 9 — daily path, settings, reviews, assessment chrome. */
  uiV2?: boolean;
  openMisconceptions?: number;
  settings?: PrepSettingsInitial | null;
  /** Konu birimi. Düğüm sayısı buraya yazılmaz. */
  topicsDone?: number;
  topicCount?: number;
  /** Beceri ağacı. Konu düzenleme burada yok; o yalnızca kurulum sihirbazında. */
  programme?: ProgrammeSource | null;
  topicLabels?: string[];
  /** Podcast rotasının konu kimliği. Etiket listesinden ayrıdır. Belgeli hazırlıkta ikinci kimlik de (düğümler onu taşır). */
  topicOptions?: { id: string; label: string; documentTopicNodeId?: string | null }[];
  /** Kaynaklar. Birden fazla belge varsa hepsi; yoksa eski tek belge. */
  materials?: PrepMaterial[];
  /** Ölçülen veri hazır diyorsa true. Bilinmiyorsa null; uydurma yok. */
  readinessClaim?: boolean | null;
  /** Konu başlığı → kaynaklar çelişiyorsa Türkçe uyarı. */
  topicWarnings?: Record<string, string>;
  /** İlerleme sekmesi; sayfa kayıtlardan kurar. Yoksa düğümlerden hesaplanır. */
  progressView?: PrepProgressView | null;
  /** Ayarlar'da düzenlenir (kıyas ürünü, 1 Ekim 2026). */
  targetScore?: number | null;
  /** Menü kartında "Oluşturan": "Sen" ya da okuldan katılınan hazırlığın sahibi. */
  creatorLabel?: string;
  schoolName?: string | null;
  /**
   * Hazırlık okuldan katılındı mı. Okul adı yalnız hazırlık okula bağlıyken yazılır (okulla
   * paylaşıldı ya da okuldan katılındı); öğrencinin profilindeki okul her hazırlıkta görünmez
   * (30 Ekim 2026, Paket I #12).
   */
  joinedFromSchool?: boolean;
  /** Okulda paylaşıldıysa katılım sayısı. */
  joinCount?: number;
  /** Son biten etkinlik ve yüzdesi; kıyas ürünü yolun üstünde kart olarak gösteriyor. */
  lastResult?: { nodeId: string; pct: number | null } | null;
  /** Biten adımların son yüzdesi; yolda adımın altında yazar (kıyas ürünü "30% Podcast"). */
  nodeScores?: Record<string, number>;
  /** Konu başlığı (küçük harf) → topicMasteryPercent. Yol bölümü bu sayıyı gösterir. */
  topicPercents?: Record<string, number>;
  /** Faz 4: konu başlığı (küçük harf) → rozet (`topicMasteryView`); ekranlarla aynı etiket. */
  topicBadges?: Record<string, MasteryBadge>;
  /** Kilitli adımın adresi açıldıysa o adım seçili gelir. */
  lockedPickId?: string | null;
  /**
   * Açılmış ama bitmemiş adımlar (3 Aralık 2026): sıradaki adım daha önce açıldıysa "Devam et (0 Kredi)"; içerik
   * kayıtlı, kredi düşmez.
   */
  openedNodeIds?: readonly string[];
  /** Bu hazırlıkta bugün sorulacak tekrar (20 Ekim 2026); yolu kilitlemez. */
  dueReviews?: number;
  /** Hızlı başlatmanın hazırlığa bağlı, henüz eklenmemiş belgeleri (31 Ekim 2026); 0 ise şerit yok. */
  pendingMaterials?: number;
  /** Yol etiketlerinin hafta başlangıcı. Yoksa bugün. */
  createdAt?: string | null;
  /** İsteğe bağlı sınav saati ve yeri (30 Ekim 2026): yolun sonunda "31 Eki 10:00 · Sınav". */
  examTime?: string | null;
  examPlace?: string | null;
  /** Biten adımın bitiş günü (İstanbul, YYYY-MM-DD): yolda "Tamamlandı · 29 Eki". */
  nodeDoneOn?: Record<string, string>;
}) {
  const router = useRouter();
  useFreshOnRestore(renderId, router);
  // İlerleme önbelleği (1 Aralık 2026): etkinlik bu çizimden sonra bittiyse sayfa sunucudan yenilenir.
  useProgressFreshness(prepProgressScope(prepId), renderedAt, router);
  // Ayırt edici adım adları tek işlevden (1 Aralık 2026): yol, "Sıradaki" kartı ve adım sayfası aynı adı yazar.
  const stepLabels = useMemo(() => pathStepLabels(nodes), [nodes]);
  const stepLabelOf = (node: HomeNode) => stepLabels.get(node.id) ?? PLAN_NODE_META[node.kind].title;
  const skipKindSet = useMemo(() => new Set(pathSkipKinds), [pathSkipKinds]);
  const goalsEnabled = process.env.NEXT_PUBLIC_YKS_PROGRAM_GOAL === "1";
  const goal = goalsEnabled ? programGoal : null;
  const target = goalsEnabled && examGoal?.exam.toUpperCase() === examType ? examGoal : null;
  const remainingWork = (goal || target || (goalsEnabled && examType === "YKS")) ? remainingProgramWork(
    nodes, skipKindSet, istanbulDay(renderedAt == null ? undefined : new Date(renderedAt)), examDate, topicBadges, goal && examDate ? programPractice : [],
  ) : null;
  /**
   * Sıralı yol (3 Aralık 2026, Merkezi Kredi): etkin adım = sırayla ilk geçilmemiş (bitmemiş, atlanmamış) adım. Yalnız o
   * `Aç ({X} Kredi)` ya da `Atla (0 Kredi)` ile geçilir; ilerideki adımlar kilitli ama kredi etiketi şeffaf.
   */
  const activeNode = useMemo(() => activePathNode(nodes), [nodes]);
  const activeId = activeNode?.id ?? null;
  const openedIds = useMemo(() => new Set(openedNodeIds), [openedNodeIds]);
  /** Yolda seçilen kilitli adım: kart sırasının ne zaman geleceğini söyler (ileri atlama yok). */
  const [lockedPick, setLockedPick] = useState<HomeNode | null>(
    () => nodes.find((node) => node.id === lockedPickId && pathStepAccess(node, activeId) === "locked") ?? null,
  );
  /** Atlanan adım: "Atlandı"; sonradan `Aç ({X} Kredi)` ile açılır. */
  const [skippedPick, setSkippedPick] = useState<HomeNode | null>(null);
  const [skipping, setSkipping] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  /** Bitmiş adım: kayıtlı içeriği aç ya da sıradaki etkinliğe geç. */
  const [donePick, setDonePick] = useState<HomeNode | null>(null);
  const doneCardRef = useRef<HTMLDivElement | null>(null);
  const lockedCardRef = useRef<HTMLDivElement | null>(null);
  const nextCardRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [planChoice, setPlanChoice] = useState<{ prepId: string; target: "lesson" | "path" } | null>(null);
  const ready = activeNode;
  const hasProgress = nodes.some((node) => node.status === "done" || node.status === "skipped");
  const beginHref =
    hasTopic && !needsIntro && activeNode
      ? examPrepNodeHref(prepId, activeNode.id)
      : startHref;
  const primaryHref = hasProgress ? startHref : beginHref;
  /*
    Alt karttaki etkinlik "Devam et"in gerçekten açtığı düğüm olmalı. 18 Ekim 2026 canlı
    deneme: etiket "Soru-Cevap · Büyüme ve Gelişme" derken bağlantı Beslenme'nin tekrar
    kartlarını açıyordu — sunucu "sıradaki"yi seçilen konuya göre, bu kart ise yoldaki ilk
    açık düğüme göre buluyordu. Bağlantı düğüme gidiyorsa etiket de o düğümden; gitmiyorsa
    (tanı/başlangıç sayfası) eski kural: sıradaki, yoksa bitmemiş ilk düğüm.
  */
  const primaryNodeId = primaryHref.match(/\/dugum\/([^/?#]+)/)?.[1] ?? null;
  const nextNode =
    nodes.find((node) => node.id === primaryNodeId) ??
    ready ??
    nodes.find((node) => node.status !== "done") ??
    null;
  const [shared, setShared] = useState(initialShared);
  const [sharing, setSharing] = useState(false);
  const [view, setView] = useState<PrepView>("yol");
  const views: PrepView[] = ["yol", ...(program ? (["program"] as const) : []), ...(analysis ? (["analiz"] as const) : []), "ilerleme"];
  // Sekme içindeki bir bileşen başka sekmeye geçmek isteyebilir ("Seviyeyi ölç" → yol); sayfa olayla dinler.
  useEffect(() => {
    const onView = (event: Event) => {
      const next = (event as CustomEvent<unknown>).detail;
      if (!isPrepView(next)) return;
      setView(next);
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
    window.addEventListener(PREP_VIEW_EVENT, onView);
    return () => window.removeEventListener(PREP_VIEW_EVENT, onView);
  }, []);
  const [topSlot, setTopSlot] = useState<HTMLElement | null>(null);
  // Üst çubuk yuvası (`cp-sor-top-slot`) Kasım 2026 kabuğunda yok: simgeler sayfanın başında kalır. Sunucu çiziminde
  // de görünür (Faz 12B: önce "üst çubuğa taşınacak" diye gizleniyor, hidrasyondan sonra yerinde belirip yol kartını
  // ~60 px itiyordu; hazırlık sayfasında CLS 0,063). Yuva bir gün geri gelirse simgeler oraya taşınır.
  useEffect(() => {
    setTopSlot(document.getElementById(PREP_TOP_SLOT_ID));
  }, []);
  // Düğüm açılış ölçümü ve ön yükleme (3 Kasım 2026): yoldaki her tıklamanın zamanı saklanır (düğüm sayfası ilk
  // ekranda okur, lesson_timings 'node_*'); sıradaki adımın rotası önceden yüklenir, tıklayınca kabuk anında çizilir.
  useEffect(() => {
    const onClick = () => markNodeClick();
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);
  useEffect(() => {
    if (primaryNodeId && typeof router.prefetch === "function") router.prefetch(examPrepNodeHref(prepId, primaryNodeId));
  }, [router, prepId, primaryNodeId]);
  useEffect(() => {
    if (!lessonPreview) return;
    primeInstantLesson({ prepId, nodeId: lessonPreview.nodeId, preview: lessonPreview.preview });
    if (lessonPreview.nodeId !== primaryNodeId && typeof router.prefetch === "function") router.prefetch(examPrepNodeHref(prepId, lessonPreview.nodeId));
  }, [router, prepId, primaryNodeId, lessonPreview]);
  // kıyas ürünü: büyük başlık kaydırılıp gidince adı yapışkan şeritte görünür.
  const heroRef = useRef<HTMLElement | null>(null);
  const [heroVisible, setHeroVisible] = useState(true);
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setHeroVisible(Boolean(entry?.isIntersecting)), {
      rootMargin: "-64px 0px 0px 0px",
    });
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);
  /**
   * Seviye tespiti yolun ilk düğümü (3 Ekim 2026). Eskiden yolun üstünde
   * "Seviyeni henüz ölçmedik" bandıydı; kıyas ürününün yolunda bant yok.
   */
  const introNode: HomeNode = {
    id: INTRO_NODE_ID,
    kind: "quiz",
    title: "Seviye tespiti",
    dayIndex: 0,
    sortOrder: -1,
    status: "ready",
  };
  /** "⋮" — kıyas ürününün hazırlık menüsü: paylaş, ders oluştur, kaynaklar, ayarlar. */
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [radioOpen, setRadioOpen] = useState(false);
  const [optionsPane, setOptionsPane] = useState<"menu" | "kaynaklar" | "ayarlar" | "tekrar">("menu");
  const [restudyOrder, setRestudyOrder] = useState<"path" | "mixed">("path");
  const [hubTopic, setHubTopic] = useState<string | null | undefined>(undefined);
  /** Pencerenin açılacağı sekme ("Deneme sınavı oluştur" 30 Ekim'den beri doğrudan kuruluma gider). */
  const [hubGroup, setHubGroupState] = useState<StudyToolGroup | undefined>(undefined);
  const topicRows = useMemo(() => topicProgressFromNodes(nodes), [nodes]);
  const mockNode = nodes.find((node) => node.kind === "written_exam") ?? null;
  const progress = useMemo(
    () =>
      progressView ??
      buildPrepProgressView({
        nodes,
        attempts: [],
        topicLabels: labelsFor(topicLabels, topicRows),
        gaps: [],
        examDate,
        targetScore: null,
        dailyMinutes: null,
        measuredReadinessPct: learningTracking?.examReadinessPct ?? null,
      }),
    [progressView, nodes, topicLabels, topicRows, examDate, learningTracking],
  );
  const labels = labelsFor(topicLabels, topicRows);
  const radar = useMemo(
    () =>
      buildPrepRadarView({
        readinessPct: progress.scorePct,
        targetScore: targetScore ?? progress.targetPct,
        coveragePct:
          learningTracking?.coveragePct ??
          (topicCount > 0 ? Math.round((topicsDone / topicCount) * 100) : progress.scorePct),
        accuracyPct: learningTracking?.measuredSuccessPct ?? learningTracking?.topicMasteryPct,
        mockPct: learningTracking?.mockPct ?? progress.mocks[0]?.pct ?? null,
        retentionPct: learningTracking?.retentionPct,
        tempoPct: tempoFromProgress({
          programPct: learningTracking?.programProgressPct ?? progress.scorePct,
          thisWeekMinutes: progress.tempo.thisWeekMinutes,
          dailyGoalMinutes: progress.tempo.dailyGoalMinutes,
          weekActivities: progress.weekActivities,
        }),
      }),
    [learningTracking, progress, targetScore, topicCount, topicsDone],
  );
  /** Sıradaki kart Aç / Atla gösterir: konu seçilmiş, tanı beklemiyor, sıradaki etkin adım (tanı ya da konu sayfası değil). */
  const stepAction = Boolean(nextNode && activeId && nextNode.id === activeId && hasTopic && !needsIntro);
  const revisitId = stepAction && nextNode && !openedIds.has(nextNode.id)
    ? suggestSavedLesson(nodes, nextNode, lastResult) : null;
  const nextMinutes = nextNode
    ? activityDurationMinutes(nextNode.kind, { known: nextNode.sessionMeta?.activityMinutes })
    : LESSON_MIN_MINUTES;
  // İlk bakışta yalnız kayıtlı, henüz başlanmamış bir plan ve gerçekten açılabilir ilk ders.
  // Örn. önce test varsa kilitli derse kestirme vermeyiz. Eksik takvimde mevcut yol aynen kalır.
  const term = studyOwnerId && examDate && renderedAt != null
    ? { prepId, ownerId: studyOwnerId, examDate, renderedAt, topics: labels }
    : null;
  const overview = initialPlan && uiV2 && view === "yol" && planChoice?.prepId !== prepId &&
    !hasProgress && !openedIds.size && !lockedPick && !pendingMaterials && stepAction &&
    nextNode?.kind === "lesson" && !nextNode.planLocked && nextNode.title?.trim() &&
    nextNode.firstLessonCredits != null && Number.isSafeInteger(nextNode.firstLessonCredits) && nextNode.firstLessonCredits >= 0 &&
    Number.isSafeInteger(initialPlan.requiredMinutes) && initialPlan.requiredMinutes > 0 &&
    Number.isSafeInteger(initialPlan.dailyMinutes) && initialPlan.dailyMinutes >= 5 && initialPlan.dailyMinutes <= 480 &&
    Number.isSafeInteger(initialPlan.daysLeft) && initialPlan.daysLeft >= 0
    ? { ...initialPlan, first: nextNode, lessons: nodes.filter(n => n.kind === "lesson" && (n.status === "ready" || n.status === "locked")).length }
    : null;

  useEffect(() => {
    if (planChoice?.prepId !== prepId) return;
    // Dersin düz bağlantısı da bazı havuzlarda üretimi başlatır. Öğrenci fiyatı görüp Aç'ı kendisi seçer.
    const target = planChoice.target === "lesson"
      ? nextCardRef.current?.querySelector<HTMLElement>('[data-testid="path-open-step"]')
      : panelRef.current?.querySelector<HTMLElement>(".cp-path-sections button");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "nearest" });
  }, [planChoice, prepId]);
  const reviewStep = nextNode && isExamReview(nextNode);
  const nextStars = nextNode ? prepStars(nextNode.kind, null, null) : 10;

  useEffect(() => {
    if (!optionsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOptionsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [optionsOpen]);

  useEffect(() => {
    if (!donePick) return;
    doneCardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [donePick]);
  // Kart masaüstünde yolun başında (29 Kasım 2026): aşağıdaki kilitli bir adım seçilince kart görünür alana gelir.
  useEffect(() => {
    if (!lockedPick) return;
    lockedCardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [lockedPick]);

  // Kurulumda "Kendi belgeni de ekle" seçildiyse (?kaynak=ekle) kaynaklar paneli açık gelir.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("kaynak") !== "ekle") return;
    setOptionsPane("kaynaklar");
    setOptionsOpen(true);
  }, []);

  function openOptions(pane: "menu" | "kaynaklar" | "ayarlar" = "menu") {
    setOptionsPane(pane);
    setOptionsOpen(true);
  }

  const pickTopics = useMemo(() => {
    const seen = new Set<string>();
    // `id` seçicinin anahtarı; gerçek kimlik yoksa (`labelOnly`) eşleşme adla yapılır — ad kimlik sanılmasın
    // (30 Ekim 2026, `topic-identity.ts`: iki tarafta kimlik varsa kimlik karar verir).
    const list: { id: string; label: string; documentTopicNodeId?: string | null; labelOnly?: boolean }[] = [];
    function add(id: string | null | undefined, label: string, documentTopicNodeId: string | null = null) {
      const key = label.trim().toLocaleLowerCase("tr-TR");
      if (!key || seen.has(key)) return;
      seen.add(key);
      list.push(id ? { id, label: label.trim(), documentTopicNodeId } : { id: key, label: label.trim(), labelOnly: true });
    }
    for (const topic of topicOptions) add(topic.id, topic.label, topic.documentTopicNodeId ?? null);
    for (const label of topicLabels) add(null, label);
    for (const node of nodes) {
      const label = node.sessionMeta?.topicTitle;
      if (label) add(node.sessionMeta?.topicId || null, label);
    }
    return list;
  }, [topicOptions, topicLabels, nodes]);

  const [lockCardOpen, setLockCardOpen] = useState(false);

  /** Seçilen adımı aç (seçici ve araçlar): sırası gelmemiş adım açılmaz, kilitli kartı çıkar (ileri atlama yok). */
  async function startNode(nodeId: string, href: string) {
    if (starting) return;
    const target = nodes.find((node) => node.id === nodeId) ?? null;
    if (target?.planLocked) {
      setLockCardOpen(true);
      return;
    }
    if (target && pathStepAccess(target, activeId) === "locked") {
      setDonePick(null);
      setSkippedPick(null);
      setLockedPick(target);
      return;
    }
    setStarting(true);
    router.push(href);
  }

  /** `Atla (0 Kredi)`: etkin adım kalıcı olarak atlanır, sıradaki adım açılır; kredi düşmez. */
  async function skipActive(node: HomeNode) {
    if (skipping) return;
    setSkipping(true);
    try {
      const res = await fetch("/api/learning/exam-prep/node", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId, nodeId: node.id, action: "skip" }),
      });
      if (!res.ok) {
        toast.error(PATH_STEP_COPY.skipFailed);
        return;
      }
      toast.success(PATH_STEP_COPY.skipDone);
      setLockedPick(null);
      setSkippedPick(null);
      setDonePick(null);
      router.refresh();
    } catch {
      toast.error(PATH_STEP_COPY.skipFailed);
    } finally {
      setSkipping(false);
    }
  }

  /** `Aç ({X} Kredi)`: adım sayfası üretimi hemen başlatır (`?ac=1`); açılmış adım kaydından 0 Kredi. */
  function openStepHref(node: HomeNode): string {
    const href = examPrepNodeHref(prepId, node.id);
    return openedIds.has(node.id) ? href : `${href}?ac=1`;
  }

  function openNode(node: HomeNode) {
    if (node.id === INTRO_NODE_ID) {
      router.push(examPrepIntroHref(prepId));
      return;
    }
    // Beklemesiz kilit: sayfaya gidilmez, kart burada açılır.
    if (node.planLocked && node.status !== "done") {
      setDonePick(null);
      setLockedPick(null);
      setLockCardOpen(true);
      return;
    }
    const access = pathStepAccess(node, activeId);
    if (access === "locked" || access === "hidden") {
      setDonePick(null);
      setSkippedPick(null);
      setLockedPick(node);
      return;
    }
    setLockedPick(null);
    if (access === "opened") {
      setSkippedPick(null);
      setDonePick(node);
      return;
    }
    setDonePick(null);
    if (access === "skipped") {
      setSkippedPick(node);
      return;
    }
    setSkippedPick(null);
    // Etkin adım: tek dokunuşla açılmaz (kredi düşer); kart `Aç` / `Atla` seçimini gösterir.
    if (access === "active" && !openedIds.has(node.id)) {
      // Kart zaten ekrandaysa kaydırma görünmez ve dokunuş "hiçbir şey yapmadı" sanılıyordu (11 Aralık 2026, L-9A her
      // tuş taraması): odak kartın "Aç" düğmesine geçer, kart kısa bir vurgu alır (hareket azaltmada vurgu yok).
      const card = nextCardRef.current;
      card?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      card?.querySelector<HTMLElement>('[data-testid="path-open-step"]')?.focus({ preventScroll: true });
      if (card) {
        card.dataset.attention = "1";
        window.setTimeout(() => {
          delete card.dataset.attention;
        }, 1200);
      }
      return;
    }
    if (!hasTopic) {
      router.push(`/deneme-sinavlari/${prepId}/konu`);
      return;
    }
    if (needsIntro) {
      router.push(`/deneme-sinavlari/${prepId}/tanisma`);
      return;
    }
    router.push(examPrepNodeHref(prepId, node.id));
  }

  function savedHref(node: HomeNode) {
    if (node.kind === "written_exam") return examPrepNodeResultHref(prepId, node.id);
    return examPrepSavedReviewHref(prepId, node.id);
  }

  // Paylaşım yalnızca konu başlıklarını görünür kılar; ilerleme ve cevaplar
  // hiçbir zaman paylaşılmaz — katılan kişi kendi kopyasını alır.
  async function toggleShare() {
    const next = !shared;
    setSharing(true);
    try {
      const res = await fetch("/api/school", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId, share: next }),
      });
      if (!res.ok) throw new Error();
      setShared(next);
      toast.success(
        next
          ? "Hazırlığın okul akışında görünüyor."
          : "Paylaşım kaldırıldı.",
      );
    } catch {
      toast.error("İşlem tamamlanamadı.");
    } finally {
      setSharing(false);
    }
  }

  /*
    Sadeleştirme (29 Kasım 2026, ürün sahibi: "her ekranda tek baskın eylem; yardımcı araçlar tek 'Araçlar' menüsünde,
    etiketsiz simge yok"). Önce aynı ekranda Sınıfla Paylaş, üç etiketsiz simge (sor, soru çöz, +), dört simgeli
    düğme (Ders, Düello, Sabah kâğıdı, Daha fazla), İkiz Sınav kartı ve Sınav Radyosu yarışıyordu. Hepsi burada açılan
    pencerede, etiketleriyle; ana eylem sıradaki adımın "Devam et"i.
  */
  const toolbar = (
      <div
        className="cp-prep-actions"
        role="toolbar"
        aria-label="Hazırlık işlemleri"
      >
        <button
          type="button"
          className="cp-prep-tools-open cx-glass"
          aria-haspopup="dialog"
          aria-expanded={optionsOpen}
          data-testid="prep-tools-open"
          onClick={() => openOptions("menu")}
        >
          <LayoutGrid className="h-4 w-4" aria-hidden />
          {PREP_TOOLS_LABEL}
        </button>
      </div>
  );
  // Sıradaki konunun 1 dakikalık çizimli videosu (menüde); her konu bloğunda da yerinde kalır. Konu bölümlerle aynı
  // çözümleyiciden (`sectionSketchHref`): kimlik (konu satırı ya da belge konu düğümü), yoksa ad.
  const nextTopicTitle = nextNode?.sessionMeta?.topicTitle ?? "";
  const nextSketchHref =
    nextNode && (nextTopicTitle || nextNode.sessionMeta?.topicId)
      ? (sectionSketchHref(prepId, { id: "topic:next", title: nextTopicTitle, nodes: [nextNode] }, topicOptions) ?? "")
      : "";
  // Sayaç turun kendisiyle aynı kuraldan: yazılı deneme kayıttan açılmadığı için sayılmaz.
  const restudyCount = nodes.filter(isRestudyTourNode).length;

  const lastNode = lastResult ? nodes.find((node) => node.id === lastResult.nodeId) ?? null : null;

  return (
    <div
      {...studioScreen(31)}
      className="cp-exam-page cp-exam-trail-page cp-prep-layout"
      data-view={view}
    >
      {topSlot ? createPortal(toolbar, topSlot) : toolbar}

      {/* kıyas ürünü (17 Ekim 2026): geniş ekranda solda sabit bilgi kartı (başlık, özet, sekmeler,
          düğmeler), sağda yol. Telefonda sıra bugünkü gibi: sekmeler üstte yapışkan. */}
      <aside className="cp-prep-aside">

      {/* kıyas ürünü: sekmeler en üstte ve yapışkan; başlık kaydırınca bu şeridin üstünde kalır. */}
      <div className="cp-prep-tabbar">
        <p className={cn("cp-prep-tabbar-title", heroVisible && "is-hidden")} aria-hidden={heroVisible}>
          {title}
        </p>
        <div
          className={cn("cp-prep-tabs", views.length > 2 && "cp-prep-tabs--many")}
          role="tablist"
          aria-label="Hazırlık görünümü"
          data-count={views.length}
        >
          {views.map((key) => {
            const Icon = key === "yol" ? Route : key === "program" ? CalendarClock : key === "analiz" ? Gauge : LineChart;
            const label = PREP_VIEW_LABEL[key].full;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                id={`cp-prep-tab-${key}`}
                aria-selected={view === key}
                aria-controls="cp-prep-panel"
                data-tab={key}
                className={cn(view === key && "is-active cx-glass")}
                onClick={() => setView(key)}
              >
                <Icon className="cp-prep-tab-icon" aria-hidden />
                {label}
                {/* Sekmenin sayısı içindeki "Hazırlık puanı"nın kendisi; ayrı bir konu oranı yazılmaz (Paket I #7). */}
                {key === "ilerleme" ? <span className="cp-prep-tabs-pct">%{progress.scorePct}</span> : null}
              </button>
            );
          })}
        </div>
      </div>

      <header className="cp-prep-hero" ref={heroRef}>
        {examType && examType !== "Serbest" ? <p className="cp-prep-hero-kicker">{examType}</p> : null}
        <h1>{title}</h1>
        {/* Üç ölçü, üç ad, tek kaynak (30 Ekim 2026, Paket I #7, prep-metrics.ts): Hazırlık ölçülen başarı
            (yanlışla düşebilir), ders sayısı İlerleme'deki "ders" ile aynı ("Hazırsın" ekranı ders değil),
            Tamamlama biten adım oranı (düşmez). Eskiden burada bütün biten düğümler "ders" diye sayılıyordu. */}
        {/* Tek ilerleme göstergesi (29 Kasım 2026): "Hazırlık" ile "Tamamlama" yan yana iki yüzde kafa karıştırıyordu.
            Burada yolun tamamlanan kısmı; ölçülen hazırlık puanı ve kırılımı İlerleme sekmesinde. */}
        <div className="cp-prep-progress" data-testid="prep-progress" title={METRIC_HINT.completion}>
          <p className="cp-prep-hero-meta">
            <span className="cp-prep-progress-pct">
              {METRIC_LABEL.completion}: %{progress.completionPct}
            </span>
            {/* Yüzdenin iki sayısı (29 Kasım 2026): payda yolun bütün bölümleri; "8 adımlık ünitede %6" sorusu kalmasın. */}
            {progress.completionTotal ? (
              <span data-testid="prep-progress-steps">
                {progress.completionDone} / {progress.completionTotal} adım
              </span>
            ) : null}
            <span>
              <Check className="h-4 w-4" aria-hidden />
              {progress.lessonsDone ? `${progress.lessonsDone} ders tamamlandı` : "Henüz ders tamamlanmadı"}
            </span>
          </p>
          <div
            className="cp-prep-progress-bar"
            role="progressbar"
            aria-label="Çalışma yolunun tamamlanan kısmı"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.completionPct}
          >
            <span style={{ width: `${Math.max(0, Math.min(100, progress.completionPct))}%` }} />
          </div>
        </div>
        {(goal || target || remainingWork?.week || remainingWork?.month) && (
          <section aria-label={goal ? "YKS bölüm hedefin" : target ? examType + " hedefin" : "Çalışma önceliklerin"}
            className="cp-exam-source-note [overflow-wrap:anywhere]">
            {target && <strong>{examType} hedefin {target.kind === "puan"
              ? target.value.toLocaleString("tr-TR") + " puan"
              : "ilk " + target.value.toLocaleString("tr-TR")}</strong>}
            {goal && <><strong>{goal.label}</strong>
            <p>Hedefin ilk {goal.targetRank.toLocaleString("tr-TR")} ·{" "}
              <ExternalAnchor href={goal.url} className="underline">
                {goal.year} taban sırası {goal.rank.toLocaleString("tr-TR")}
              </ExternalAnchor>
            </p>
            <p>{programPractice.length ? "Netler yalnızca bu hazırlıktaki alıştırmalarına ait." : "Bölüm için gereken net bilinmiyor. Öncelikler mevcut planına dayanıyor."}</p></>}
            {remainingWork?.count && <p>Takviminde kalan · {remainingWork.count}</p>}
            {remainingWork?.week && <p>{remainingWork.week}</p>}
            {remainingWork?.month && <p>{remainingWork.month}</p>}
          </section>
        )}
        {/* Belgesiz hazırlıkta içerik konunun genel bilgisinden geliyor.
            Öğrenci bunu bilmezse "notumda bu varmış" diye okur. */}
        {documentId ? null : officialNote ? (
          <p className="cp-exam-source-note" data-testid="official-source-note">{officialNote}</p>
        ) : (
          programme ? <>
            <ProgrammeNote source={programme} />
            <p className="cp-exam-source-note">Program yalnızca konu başlıkları için kullanıldı. Anlatım genel bilgiye dayanır.</p>
          </> : <p className="cp-exam-source-note">{TOPIC_ONLY_NOTICE}</p>
        )}
      </header>
      </aside>

      <div ref={panelRef} className="cp-prep-main" id="cp-prep-panel" role="tabpanel" aria-labelledby={`cp-prep-tab-${view}`}>
      {/* Hızlı başlatma (31 Ekim 2026): kurulumdan sonra okunmakta olan belgeler arkada okunup yoluna eklenir. */}
      {/* Her zaman bağlı: ekleme bitince sayfa yenilense de "eklendi" bildirimi görünür kalsın; bekleyen yoksa çizmez. */}
      <PendingMaterialsBanner prepId={prepId} initialPending={pendingMaterials} />
      {examResult ? <ExamResultCard {...examResult} prepTitle={title} term={term} /> :
        term ? <NextTerm key={prepId} term={term} forecast={progressView?.forecast} /> : null}
      {view === "yol" && lastNode ? (
        <section className="cp-prep-last" aria-label="Son etkinlik">
          <div className="cp-prep-badges">
            {lastResult?.pct != null ? <span className="cp-prep-badge cp-prep-badge--score">%{lastResult.pct}</span> : null}
            <span className="cp-prep-badge">{stepLabelOf(lastNode)}</span>
          </div>
          <h2 className="cp-prep-last-title">{nodeHeading(lastNode)}</h2>
          <Link href={examPrepNodeResultHref(prepId, lastNode.id)} className="cp-prep-last-go">
            Sonuçları gör
          </Link>
        </section>
      ) : null}

      {view === "yol" && process.env.NEXT_PUBLIC_BILGE_LABS === "on" ? <LabReviewList prepId={prepId} /> : null}
      {view === "yol" && express ? <PrepExpressCard prepId={prepId} {...express} /> : null}
      {view === "yol" ? <PrepDueReviewCard prepId={prepId} count={dueReviews} /> : null}


      {view === "program" && program ? (
        <div className="cp-prep-panel" data-testid="prep-panel-program">
          <h2 className="cp-prep-panel-title">{PREP_VIEW_LABEL.program.full}</h2>
          {program}
        </div>
      ) : null}
      {view === "analiz" && analysis ? (
        <div className="cp-prep-panel" data-testid="prep-panel-analiz">
          <h2 className="cp-prep-panel-title">{PREP_VIEW_LABEL.analiz.full}</h2>
          {analysis}
        </div>
      ) : null}

      {view === "ilerleme" ? (
        <ExamPrepProgress
          view={progress}
          daysLabel={daysLabel}
          warnings={topicWarnings}
          reviewsHref={uiV2 ? examPrepReviewsHref(prepId) : null}
          mockHref={mockNode ? examPrepNodeHref(prepId, mockNode.id) : null}
          onCreate={(label) => setHubTopic(label)}
          radar={radar}
        />
      ) : null}

      {overview ? (
        <section className="cp-exam-start-card cp-path-next cp-path-next--focus" aria-label="Çalışma planın" data-testid="saved-plan-overview">
          <div className="cp-prep-badges">
            <span className="cp-prep-badge cp-prep-badge--next">Planın hazır</span>
            {topicCount > 0 ? <span className="cp-prep-badge">{topicCount} konu</span> : null}
            <span className="cp-prep-badge">{overview.lessons} ders</span>
          </div>
          <h2 className="cp-path-next-title">İlk dersin · {nodeHeading(overview.first)}</h2>
          <p className="cp-path-next-note">
            İlk ders · {creditLabel(overview.first.firstLessonCredits!)}. Tahmini toplam süre {planDuration(overview.requiredMinutes)}. Günde {overview.dailyMinutes} dakika.
            {" "}{overview.daysLeft === 0 ? "Sınav bugün." : `Sınava ${overview.daysLeft} gün kaldı.`}
          </p>
          <div className="cp-path-next-actions cp-path-next-actions--stack !grid">
            <button type="button" className="cp-exam-continue cp-exam-continue--primary"
              onClick={() => setPlanChoice({ prepId, target: "lesson" })}>İlk derse başla</button>
            <button type="button" className="cp-exam-continue"
              onClick={() => setPlanChoice({ prepId, target: "path" })}>Planımı gör</button>
          </div>
        </section>
      ) : view === "yol" && !nodes.length ? (
        <div className="cp-exam-empty cp-exam-empty--discover" role="status">
          <p>
            <strong>Çalışma yolu henüz kurulmadı</strong>
          </p>
          <p className="text-sm text-[var(--cp-muted)]">
            Bir konu seçip kısa tanı ölçümünü bitir; podcast, alıştırma ve deneme sırası burada açılsın.
          </p>
          <div className="cp-exam-empty-actions">
            <Link href={primaryHref} className="cp-exam-continue cp-exam-continue--primary">
              {PREP_HOME_COPY.continue}
            </Link>
            {introPending ? (
              <Link href={examPrepIntroHref(prepId)} className="cp-exam-continue">
                Önce tanı ölçümü
              </Link>
            ) : null}
          </div>
        </div>
      ) : view === "yol" ? (
        <>
          <PathSections
            nodes={nodes}
            lead={introPending ? introNode : null}
            currentId={nextNode?.id ?? null}
            pickedId={lockedPick?.id ?? donePick?.id ?? null}
            scores={nodeScores}
            topicPercents={topicPercents}
            topicBadges={topicBadges}
            onOpen={openNode}
            readinessClaim={readinessClaim}
            examDate={examDate}
            examTime={examTime}
            examPlace={examPlace}
            doneOn={nodeDoneOn}
            pathOrigin={pathOriginDay(createdAt)}
            prepId={prepId}
            topics={topicOptions}
            stepLabels={stepLabels}
            skipKinds={skipKindSet}
            openedIds={openedIds}
          />
          <section className="cp-prep-goal" aria-label="Hazırlık düzeyi">
            <h2>Gerçek sınavda nasıl yapacağını merak ediyor musun?</h2>
            <p>Hazır olduğunda öğren.</p>
            {/* Düğme doğrudan deneme kurulumuna gider (30 Ekim 2026, Paket I #12): eskiden "Ders oluştur"
                penceresini açıyordu, öğrenci denemeyi orada ikinci kez aramak zorunda kalıyordu. */}
            <Link href={mockExamSetupHref(prepId)} className="cp-prep-goal-go">
              <Timer className="h-4 w-4" aria-hidden />
              Deneme sınavı oluştur
            </Link>
          </section>
          {pathFooter}
        </>
      ) : null}

      {/* kıyas ürününün alt kartı (18 Ekim 2026, yan yana bakıldı): kilitli adım seçiliyse neden
          açılmadığı; değilse "SIRADAKİ" + tür etiketi, başlık, "Başka birini seç" ve "Devam et". */}
      {overview ? null : view === "yol" && nodes.length && donePick ? (
        <div
          ref={doneCardRef}
          className="cp-exam-start-card cp-path-next cp-path-next--focus"
          role="region"
          aria-label="Tamamlanan adım"
        >
          <div className="cp-prep-badges">
            <span className="cp-prep-badge">Tamamlandı</span>
            <span className="cp-prep-badge cp-step-opened">{PATH_STEP_COPY.opened}</span>
            <span className="cp-prep-badge">{stepLabelOf(donePick)}</span>
          </div>
          <h2 className="cp-path-next-title">{nodeHeading(donePick)}</h2>
          <p className="cp-path-next-note">Kayıtlı içerik yeniden açılır; kredi düşmez.</p>
          <NextCardActions
            stack
            primary={
              <Link href={savedHref(donePick)} className="cp-exam-continue cp-exam-continue--primary">
                📖 Dersi / İçeriği Tekrar İncele (Kredisiz)
              </Link>
            }
          >
            <Link href={primaryHref} className="cp-path-next-custom">
              ⏭️ Sıradaki Etkinliğe Git
            </Link>
          </NextCardActions>
        </div>
      ) : view === "yol" && nodes.length && skippedPick ? (
        <div className="cp-exam-start-card cp-path-next cp-path-next--focus cp-path-next--skipped" role="region" aria-label="Atlanan adım">
          <div className="cp-prep-badges">
            <span className="cp-prep-badge cp-step-skipped">{PATH_STEP_COPY.skipped}</span>
            <span className="cp-prep-badge">{stepLabelOf(skippedPick)}</span>
          </div>
          <h2 className="cp-path-next-title">{nodeHeading(skippedPick)}</h2>
          <p className="cp-path-next-note">{PATH_STEP_COPY.skippedNote}</p>
          <NextCardActions
            stack
            primary={
              <Link href={openStepHref(skippedPick)} className="cp-exam-continue cp-exam-continue--primary" data-testid="path-open-skipped">
                {openStepLabel(skippedPick.kind, isExamReview(skippedPick) || openedIds.has(skippedPick.id))}
              </Link>
            }
          >
            <button type="button" className="cp-exam-continue" onClick={() => setSkippedPick(null)}>
              Sıradakine dön
            </button>
          </NextCardActions>
        </div>
      ) : view === "yol" && nodes.length && lockedPick ? (
        <div ref={lockedCardRef} className="cp-exam-start-card cp-path-next cp-path-next--locked" role="status">
          <div className="cp-prep-badges">
            <span className="cp-prep-badge">
              <Lock className="h-3 w-3" aria-hidden /> Kilitli
            </span>
            <span className="cp-prep-badge" data-testid="path-locked-credit">
              {stepPriceLabel(stepLabelOf(lockedPick), lockedPick)}
            </span>
          </div>
          <h2 className="cp-path-next-title">{nodeHeading(lockedPick)}</h2>
          <p className="cp-path-next-note">{PATH_STEP_COPY.locked}</p>
          <NextCardActions
            primary={
              <button type="button" className="cp-exam-continue cp-exam-continue--primary" onClick={() => setLockedPick(null)}>
                Sıradakine dön
              </button>
            }
          >
            <button type="button" className="cp-path-next-custom" onClick={() => setPickerOpen(true)}>
              Başka Bir Konu veya Etkinlik Seç
            </button>
          </NextCardActions>
        </div>
      ) : view === "yol" && nodes.length ? (
        <div ref={nextCardRef} className="cp-exam-start-card cp-path-next cp-path-next--focus">
          {nextNode ? (
            <div className="cp-prep-badges">
              <span className="cp-prep-badge cp-prep-badge--next">Sıradaki adım</span>
              <span className="cp-prep-badge">{stepLabelOf(nextNode)}</span>
            </div>
          ) : null}
          <h2 className="cp-path-next-title">
            {nextNode ? nodeHeading(nextNode) : "Tüm etkinlikler bitti"}
          </h2>
          {nextNode ? (
            <p className="cp-path-next-meta">
              {reviewStep ? <span>Tek soru · Puanlanmaz</span> : <>
                <span>~{nextMinutes} dk</span>
                <span aria-hidden>·</span>
                <StarsBadge stars={nextStars} />
              </>}
            </p>
          ) : null}
          {revisitId && lastResult ? (
            <p className="cp-path-next-note">
              Bu konudaki son etkinliğinde doğruluğun %{lastResult.pct}. Önce anlatıma dönebilirsin.
              <Link prefetch={false} className="inline-flex min-h-11 items-center underline" href={examPrepSavedReviewHref(prepId, revisitId)}>
                Dersi tekrar incele · 0 Kredi
              </Link>
            </p>
          ) : null}
          <NextCardActions
            primary={
              stepAction && nextNode ? (
                // "Aç" ve "Atla"da uygulamada hafif titreşim (4 Aralık 2026); web'de hiçbir şey yapmaz.
                <span className="cp-step-actions" data-testid="path-step-actions" onClickCapture={() => void triggerHaptic("light")}>
                  <Link href={openStepHref(nextNode)} className="cp-exam-continue cp-exam-continue--primary" data-testid="path-open-step">
                    {openedIds.has(nextNode.id) ? `Devam et (${creditLabel(stepChargeNow(nextNode.kind, true))})` :
                      nextNode.firstLessonCredits != null ? `Aç (${creditLabel(nextNode.firstLessonCredits)})` : openStepLabel(nextNode.kind, Boolean(reviewStep))}
                  </Link>
                  {openedIds.has(nextNode.id) && !reviewStep ? null : (
                    <button
                      type="button"
                      className="cp-exam-continue cp-step-skip"
                      data-testid="path-skip-step"
                      disabled={skipping}
                      aria-busy={skipping || undefined}
                      onClick={() => void skipActive(nextNode)}
                    >
                      {PATH_STEP_COPY.skip}
                    </button>
                  )}
                </span>
              ) : (
                <Link href={primaryHref} className="cp-exam-continue cp-exam-continue--primary">
                  {PREP_HOME_COPY.continue}
                </Link>
              )
            }
          >
            <button
              type="button"
              className="cp-path-next-custom"
              onClick={() => setHubTopic(nextNode?.sessionMeta?.topicTitle ?? null)}
            >
              Başka birini seç
            </button>
            <button type="button" className="cp-path-next-custom" onClick={() => setPickerOpen(true)}>
              Başka Bir Konu veya Etkinlik Seç
            </button>
          </NextCardActions>
        </div>
      ) : null}
      </div>

      {optionsOpen ? (
        <div className="cp-oral-modal-back" onClick={() => setOptionsOpen(false)}>
          <div
            className="cp-oral-modal cp-prep-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="prep-sheet-title"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Ana menüde "Geri" yok: başlık kartla ve listelerle aynı sol kenarda (boş yer tutucu başlığı içeri itiyordu). */}
            <header className="cp-oral-bar cp-prep-sheet-bar" data-pane={optionsPane}>
              {optionsPane === "menu" ? null : (
                <button
                  type="button"
                  className="cp-oral-icon"
                  aria-label="Geri"
                  onClick={() => setOptionsPane("menu")}
                >
                  <CtaArrow direction="back" />
                </button>
              )}
              <h2 id="prep-sheet-title">
                {optionsPane === "kaynaklar"
                  ? PREP_HOME_COPY.materials
                  : optionsPane === "ayarlar"
                    ? "Ayarlar"
                    : optionsPane === "tekrar" ? "Ücretsiz tekrar" : PREP_TOOLS_LABEL}
              </h2>
              <button
                type="button"
                className="cp-oral-icon"
                aria-label="Kapat"
                onClick={() => setOptionsOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            {optionsPane === "menu" ? (
              <>
                <div className="cp-prep-sheet-card">
                  <p className="cp-prep-sheet-owner">
                    Oluşturan: <strong>{creatorLabel}</strong>
                    {schoolName && (shared || joinedFromSchool) ? <span> · 🏛️ {schoolName}</span> : null}
                    {shared && joinCount > 0 ? <span> · {joinCount} katılım</span> : null}
                  </p>
                  <p className="cp-prep-sheet-kicker">{examType}</p>
                  <p className="cp-prep-sheet-title">{title}</p>
                  <p className="cp-prep-sheet-meta">
                    {/* Neyi saydığı açık (29 Kasım 2026): bitmiş konu / bütün konular. */}
                    {topicCount > 0 ? `${topicsDone} / ${topicCount} konu tamamlandı` : `${METRIC_LABEL.completion} %${progressPct}`}
                    {examDate ? ` · sınav ${formatDayLong(examDate)}${examTime ? ` ${examTime}` : ""}` : ""}
                    {examPlace ? ` · ${examPlace}` : ""}
                    {daysLabel ? ` · ${daysLabel}` : ""}
                  </p>
                  {!uiV2 && scheduleSummary ? (
                    <p className="cp-prep-sheet-meta">Plan: {scheduleSummary}</p>
                  ) : null}
                </div>
                <h3 className="cp-prep-sheet-heading">Çalışma araçları</h3>
                <ul className="cp-prep-sheet-list" data-testid="prep-tools-list">
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setOptionsOpen(false);
                        setHubTopic(null);
                      }}
                    >
                      <Plus className="h-4 w-4" aria-hidden />
                      {PREP_HOME_COPY.createLesson}
                    </button>
                  </li>
                  <li>
                    <Link href={`/deneme-sinavlari/${prepId}/sohbet`}>
                      <MessageCircle className="h-4 w-4" aria-hidden />
                      Bu sınav için öğretmene sor
                    </Link>
                  </li>
                  {/* Soru çöz (23 Ekim 2026): fotoğraf ya da yazılı soru; şıklı soru bu hazırlığın tekrar listesine eklenebilir. */}
                  <li>
                    <Link href={`/soru-coz?hazirlik=${prepId}`}>
                      <Camera className="h-4 w-4" aria-hidden />
                      Soru çöz (fotoğraf ya da yazı)
                    </Link>
                  </li>
                  <li>
                    <Link href={`/deneme-sinavlari/${prepId}/duello`}>
                      <Swords className="h-4 w-4" aria-hidden />
                      Düello
                    </Link>
                  </li>
                  {/* Faz 5 §3.2: kurulum çıkmış soru yoksa yükleme yolunu gösterir. */}
                  <li>
                    <Link href={examPrepTwinExamHref(prepId)} data-testid="prep-twin-entry">
                      <Target className="h-4 w-4" aria-hidden />
                      {TWIN_EXAM_PLAIN_LABEL}
                    </Link>
                  </li>
                  {/* 1 Aralık 2026: Çalışma Stüdyosu ile aynı envanter; Podcast da burada (konu seçimiyle açılır). */}
                  <li>
                    <Link href={`/deneme-sinavlari/${prepId}/podcast`}>
                      <Headphones className="h-4 w-4" aria-hidden />
                      Podcast
                    </Link>
                  </li>
                  <li>
                    <Link href={nextSketchHref || `/deneme-sinavlari/${prepId}/video?mode=sketch_reel`}>
                      <Clapperboard className="h-4 w-4" aria-hidden />1 Dk Çizimli Video Özeti
                    </Link>
                  </li>
                  {radioItems.length ? (
                    <li>
                      <button
                        type="button"
                        data-testid="prep-radio-entry"
                        onClick={() => {
                          setOptionsOpen(false);
                          setRadioOpen(true);
                        }}
                      >
                        <Headphones className="h-4 w-4" aria-hidden />
                        {PREP_RADIO_NAME} (ücretsiz dinle)
                      </button>
                    </li>
                  ) : null}
                  {restudyCount > 0 ? (
                    <li>
                      <button type="button" onClick={() => setOptionsPane("tekrar")}>
                        <RotateCcw className="h-4 w-4" aria-hidden />
                        {restudyCount} bitmiş adımı yeniden çöz (ücretsiz)
                      </button>
                    </li>
                  ) : null}
                  <li>
                    {/* Faz 7 (20 Kasım 2026): sınıfla paylaşımın tek girişi. */}
                    <ClassShareButton prepId={prepId} variant="row" />
                  </li>
                  {canShare ? (
                    <li>
                      <button type="button" disabled={sharing} onClick={() => void toggleShare()}>
                        <Share2 className="h-4 w-4" aria-hidden />
                        {shared ? "Okul paylaşımını kaldır" : "Okulundaki arkadaşlarınla paylaş"}
                      </button>
                    </li>
                  ) : null}
                </ul>
                <h3 className="cp-prep-sheet-heading">Hazırlık</h3>
                <ul className="cp-prep-sheet-list">
                  <li>
                    <button type="button" onClick={() => setOptionsPane("kaynaklar")}>
                      <FolderOpen className="h-4 w-4" aria-hidden />
                      {PREP_HOME_COPY.materials}
                    </button>
                  </li>
                  {activeTopicLabel ? (
                    <li>
                      <Link href={`/deneme-sinavlari/${prepId}/konu`}>
                        <RefreshCw className="h-4 w-4" aria-hidden />
                        Çalışılan konu: {activeTopicLabel}
                      </Link>
                    </li>
                  ) : null}
                  <li>
                    <Link href={`/deneme-sinavlari/${prepId}/zor-sorular`}>
                      <Flame className="h-4 w-4" aria-hidden />
                      {PREP_HOME_COPY.challenge}
                    </Link>
                  </li>
                  <li>
                    <Link href={examPrepCramSheetHref(prepId)}>
                      <Zap className="h-4 w-4" aria-hidden />
                      Sınav Sabahı Kağıdı
                    </Link>
                  </li>
                  {uiV2 ? (
                    <li>
                      <Link href={examPrepReviewsHref(prepId)}>
                        <RotateCcw className="h-4 w-4" aria-hidden />
                        Yanlışlar
                        {openMisconceptions > 0 ? ` (${openMisconceptions})` : ""}
                      </Link>
                    </li>
                  ) : null}
                  {uiV2 ? (
                    <li>
                      <Link href={examPrepAssessmentHref(prepId)}>
                        <ClipboardCheck className="h-4 w-4" aria-hidden />
                        Sınav öncesi değerlendirme
                      </Link>
                    </li>
                  ) : null}
                  <li>
                    <button type="button" onClick={() => setOptionsPane("ayarlar")}>
                      <Settings className="h-4 w-4" aria-hidden />
                      Ayarlar
                    </button>
                  </li>
                  {/* 21 Kasım 2026: silme Ayarlar sekmesinin dibindeydi, bulunmuyordu; listenin sonunda, onay penceresiyle. */}
                  <li>
                    <PrepDeleteButton
                      prepId={prepId}
                      title={title}
                      variant="row"
                      redirectTo="/deneme-sinavlari"
                    />
                  </li>
                </ul>
              </>
            ) : null}

            {optionsPane === "tekrar" ? (
              <section {...studioScreen(147)} className="exam-restudy-panel" aria-labelledby="restudy-title">
                <span aria-hidden="true" className="v2-gem v2-gem-3" />
                <h3 id="restudy-title">Nasıl <em>tekrarlayalım?</em></h3>
                <p>Tamamladığın {restudyCount} adımı tekrar açmak ücretsiz.</p>
                <div role="group" aria-label="Tekrar sırası">
                  <button type="button" aria-pressed={restudyOrder === "path"} onClick={() => setRestudyOrder("path")}>Aynı sırayla</button>
                  <button type="button" aria-pressed={restudyOrder === "mixed"} onClick={() => setRestudyOrder("mixed")}>Karışık</button>
                </div>
                <Link href={examPrepRestudyHref(prepId, restudyOrder)}>Tekrara başla <CtaArrow /></Link>
              </section>
            ) : null}

            {optionsPane === "kaynaklar" ? (
              <div className="cp-prep-sheet-pane">
                {programme && <ProgrammeNote source={programme} />}
                <MaterialsList materials={materials} />
                <PrepMaterialAdder prepId={prepId} count={materials.length} />
                {/* Konu haritası belgenin kendisine ait; yenilemek için oraya
                    gidiliyor. Buradan yenilenemiyor çünkü bu hazırlığın
                    konuları kurulurken kopyalandı. */}
                {documentId ? (
                  <Link href={`/dokumanlar/${documentId}`} className="cp-back-pill">
                    Kaynağı aç{documentName ? ` · ${documentName}` : ""}
                  </Link>
                ) : (
                  // İçeriğin öğrencinin belgesinden gelmediğini gizlemek, "notumda
                  // bu varmış" yanılgısının ta kendisi olurdu.
                  <Link href="/dokumanlar" className="cp-back-pill">
                    Belge ekle
                  </Link>
                )}
              </div>
            ) : null}

            {optionsPane === "ayarlar" ? (
              <div className="cp-prep-sheet-pane">
                <PrepBasicsPanel prepId={prepId} title={title} targetScore={targetScore} />
                {settings ? <ExamPrepSettingsPanel prepId={prepId} initial={settings} /> : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Sınav Radyosu (Faz 7): giriş "Araçlar"da; çubuk menü kapansa da açık kalsın diye burada bağlı. */}
      <PrepRadio prepId={prepId} prepTitle={title} items={radioItems} hideEntry open={radioOpen} onOpenChange={setRadioOpen} />

      <FirstTopicLockCard
        prepId={prepId}
        summary={firstTopicLock}
        open={lockCardOpen}
        onClose={() => setLockCardOpen(false)}
      />

      {pickerOpen ? (
        <FreeActivityPicker
          prepId={prepId}
          nodes={nodes}
          topics={pickTopics}
          busy={starting}
          onClose={() => setPickerOpen(false)}
          onOpen={(pick) => {
            setPickerOpen(false);
            if (pick.locked) {
              toast.success("Etkinlik yoluna eklendi; önceki adım Aç ya da Atla ile geçilince açılır.");
              router.refresh();
            } else if (pick.nodeId) void startNode(pick.nodeId, pick.href);
            else router.push(pick.href);
          }}
        />
      ) : null}

      {hubTopic !== undefined ? (
        <StudyToolsHub
          prepId={prepId}
          nodes={nodes}
          openMisconceptions={openMisconceptions}
          preferred={settings?.preferences.modalities ?? []}
          topics={labels}
          topicOptions={topicOptions}
          topicLabel={hubTopic}
          onTopic={setHubTopic}
          initialGroup={hubGroup}
          onClose={() => {
            setHubTopic(undefined);
            setHubGroupState(undefined);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Yol düğümü (13 Kasım 2026, 3C): düz 40 px daire, düğümler arasında 2 px dikey çizgi. Tamamlanan imza gradyanıyla ve
 * onayla, sıradaki marka dolgusu ve çevresinde 4 px marka halkası, kilitli bg-2 ve kilit. Eski 3B kaideli düğme ve
 * zikzak çizgi kalktı; düğümün yanındaki yazılar aynı.
 */
function PathNodeDot({ node, current }: { node: HomeNode; current: boolean }) {
  const state =
    node.status === "done" ? "done" : node.status === "skipped" ? "skipped" : current ? "current" : node.status === "locked" ? "locked" : "ready";
  return (
    <span className="cx-node" data-state={state} aria-hidden>
      {state === "done" ? (
        <Check strokeWidth={2.5} />
      ) : state === "skipped" ? (
        <SkipForward />
      ) : state === "locked" ? (
        <Lock />
      ) : (
        <NodeGlyph node={node} />
      )}
    </span>
  );
}

/**
 * Alttaki sabit kartın eylemleri (13 Kasım 2026). Masaüstünde bugünkü gibi: marka düğmesi üstte tam genişlik,
 * ikincil eylemler altında. Telefonda (<768 px) kart küçülür: ikincil eylemler aynı düğmelerle (etiketler aynı)
 * "⋯" ile açılan menüde; marka düğmesi kalan genişliği doldurur. Düğmeler çoğaltılmaz, yalnız yerleşim değişir.
 */
/** Yıldız kazancı mono rozet: "+10 YILDIZ" (P2, 12 Aralık 2026; emoji yok). */
function StarsBadge({ stars }: { stars: number }) {
  return (
    <span className="cp-stars-badge" aria-label={`+${stars} yıldız`}>
      +{stars} YILDIZ
    </span>
  );
}

function NextCardActions({
  primary,
  children,
  stack = false,
}: {
  primary: React.ReactNode;
  children: React.ReactNode;
  stack?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);
  return (
    <div
      ref={ref}
      className={cn("cp-path-next-actions", stack && "cp-path-next-actions--stack", open && "is-more-open")}
    >
      {/* Etiketli (29 Kasım 2026): yalnız "⋯" simgesiydi; ikincil seçimler masaüstünde de bu menüde. */}
      <button
        type="button"
        className="cx-next-more cx-glass"
        aria-label={NEXT_MORE_LABEL}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreHorizontal aria-hidden />
        <span className="cx-next-more-label">Diğer</span>
      </button>
      <div id={menuId} className="cx-next-secondary" onClick={() => setOpen(false)}>
        {children}
      </div>
      {primary}
    </div>
  );
}

/** Yolda adımın kapanması (B2): az önce biten adım ve sıradaki adım. */
type PathPlay = { closing: string; opening: string | null };

/**
 * Yolda adımın kapanması (B2, 13 Kasım 2026): öğrenci bir adımı bitirip yola döndüğünde az önce biten adımın içine ✓
 * çizilir (220 ms), çizgi sıradakine dolar (380 ms) ve sıradakinin halkası belirir (toplam 600 ms). Bir kez ve yalnız
 * yeni biten adım için. "Önce" değeri yalnız bu sekmenin oturumunda (`cx:path:<hazırlık>`); yeni API yok. Sayfa
 * sunucudan çizilip ilk kez canlanıyorsa (yeniden yükleme) an oynamaz: yol zaten son hâliyle ekranda.
 */
function usePathMoment(prepId: string, nodes: readonly HomeNode[], currentId: string | null): PathPlay | null {
  const [play, setPlay] = useState<PathPlay | null>(null);
  // Hazırlığın "önce" değeri bileşenin ömründe bir kez okunur: geliştirme modundaki çift etki çalıştırması anı silmesin.
  const [baseline] = useState(() => new Map<string, PathMemory | null>());
  const [hydrating] = useState(() => typeof document !== "undefined" && document.querySelector(".cp-path-list") !== null);
  const doneKey = useMemo(
    () =>
      nodes
        .filter((node) => node.status === "done")
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((node) => node.id)
        .join("|"),
    [nodes],
  );
  useLayoutEffect(() => {
    const done = doneKey ? doneKey.split("|") : [];
    const now: PathMemory = { done };
    if (!baseline.has(prepId)) baseline.set(prepId, hydrating ? null : readMoment(pathMemoryKey(prepId), isPathMemory));
    const before = baseline.get(prepId) ?? null;
    writeMoment(pathMemoryKey(prepId), now);
    if (!before) {
      baseline.set(prepId, now);
      return;
    }
    const fresh = done.filter((id) => !before.done.includes(id));
    if (!fresh.length) return;
    // Birden çok adım bittiyse yolun en ilerisindeki: sıradakine bağlanan o.
    const closing = fresh[fresh.length - 1]!;
    let disposed = false;
    setPlay({ closing, opening: currentId && currentId !== closing ? currentId : null });
    const handle = startMoment(MOMENT_MS.settle, () => {
      if (!disposed) baseline.set(prepId, now);
      setPlay(null);
    });
    return () => {
      disposed = true;
      handle.end();
    };
  }, [prepId, doneKey, currentId, baseline, hydrating]);
  return play;
}

function PathSections({
  nodes,
  lead = null,
  currentId,
  pickedId = null,
  scores = {},
  topicPercents = {},
  topicBadges = {},
  onOpen,
  readinessClaim,
  examDate = null,
  examTime = null,
  examPlace = null,
  doneOn = {},
  pathOrigin,
  prepId,
  topics = [],
  stepLabels,
  openedIds,
  skipKinds,
}: {
  nodes: HomeNode[];
  lead?: HomeNode | null;
  currentId: string | null;
  pickedId?: string | null;
  scores?: Record<string, number>;
  topicPercents?: Record<string, number>;
  /** Faz 4: konu başlığı (küçük harf) → rozet (`topicMasteryView`); ekranlarla aynı etiket. */
  topicBadges?: Record<string, MasteryBadge>;
  onOpen: (node: HomeNode) => void;
  readinessClaim: boolean | null;
  examDate?: string | null;
  examTime?: string | null;
  examPlace?: string | null;
  doneOn?: Record<string, string>;
  pathOrigin: string;
  prepId: string;
  topics?: SectionMediaTopic[];
  /** Ayırt edici adım adları (`pathStepLabels`), kimlikle. */
  /** Açılmış adımlar: "Sıradaki" satırı şimdi harcanacak krediyi yazar (`stepChargeNow`). */
  openedIds?: ReadonlySet<string>;
  stepLabels?: ReadonlyMap<string, string>;
  /** Ücretsiz hesapta açılamayan Plus türleri: bölümün "N adım" sayısı üst sayaçla aynı işlevden. */
  skipKinds?: ReadonlySet<string>;
}) {
  const today = pathOriginDay(null);
  const moment = usePathMoment(prepId, nodes, currentId);
  // 7 günden kısa plan (30 Ekim 2026): hafta yok, gün var ("Bugün", "Yarın", "Cum 31 Eki").
  const shortPlan = isShortPlan(pathOrigin, examDate);
  const dated = useMemo(
    () => applyDisplayDates(nodes, { origin: pathOrigin, examDate }),
    [nodes, pathOrigin, examDate],
  );
  const sections = useMemo(() => buildPathSections(dated, currentId, { skipKinds }), [dated, currentId, skipKinds]);
  // Bölümün tarih aralığındaki resmî tatiller: uzun planda düğüm tatile düşmese de Nisan–Haziran
  // tatilleri görünür (30 Ekim 2026). Tatil yine esnek gün.
  const holidayNotes = useMemo(
    () =>
      sectionHolidayNotes(
        sections.map((section) => section.nodes.map((node) => node.sessionMeta?.calendarDate ?? "")),
        pathOrigin,
        examDate,
      ),
    [sections, pathOrigin, examDate],
  );
  const examDayLine = examDate ? examDayLabel({ date: examDate, time: examTime, place: examPlace }) : "";
  const far = useMemo(
    () => farNodeIds([...dated].sort((a, b) => a.sortOrder - b.sortOrder), currentId),
    [dated, currentId],
  );
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [tailOpen, setTailOpen] = useState(false);
  const activeIndex = sections.findIndex((section) => section.active);
  const tailAt = activeIndex < 0 ? sections.length : activeIndex + 1 + 2;
  const hidden = tailOpen ? [] : sections.slice(tailAt);
  function isOpen(section: (typeof sections)[number], index: number) {
    if (Object.prototype.hasOwnProperty.call(opened, section.id)) return opened[section.id]!;
    if (section.active) return true;
    if (lead && index === 0) return true;
    if (!sections.some((item) => item.active) && index === sections.length - 1) return true;
    return false;
  }
  return (
    <div className="cp-path-sections">
      {sections.map((section, index) => {
        if (index >= tailAt && !tailOpen) return null;
        const open = isOpen(section, index);
        const topicKey = section.title.trim().toLocaleLowerCase("tr-TR");
        // Sınıf düzeyi her haftada yinelenmez (2 Kasım 2026): yalnız değiştiği ilk haftada bağlam olarak yazılır.
        const grade = gradeOfLabel(section.title);
        const sectionGrade = grade && (index === 0 || gradeOfLabel(sections[index - 1]?.title ?? "") !== grade) ? grade : null;
        const topicPct = Object.prototype.hasOwnProperty.call(topicPercents, topicKey)
          ? topicPercents[topicKey]
          : null;
        const mastery =
          typeof topicPct === "number"
            ? topicPct
            : section.complete
              ? sectionMasteryPct(section.nodes, scores)
              : null;
        const line = sectionStatusLine(section, mastery);
        const topicBadgeKind = Object.prototype.hasOwnProperty.call(topicBadges, topicKey) ? topicBadges[topicKey] : null;
        // Bitmiş bölüm bitiş günlerini yazar, "Yarın" değil; süren bölüm kalan adımların planlı günlerini.
        const when = section.complete
          ? sectionDoneLabel(section.nodes.map((node) => doneOn[node.id] ?? ""))
          : sectionWhenLabel(
              section.nodes
                .filter((node) => node.status !== "done")
                .map((node) => node.sessionMeta?.calendarDate ?? ""),
              pathOrigin,
              today,
              { examDate },
            );
        const holidayNote = holidayNotes[index] ?? null;
        // Her konu bloğunda aynı kısayol (1 Aralık 2026): konu sayısından ve bölümün açık olmasından bağımsız.
        const sketchHref = sectionSketchHref(prepId, section, topics);
        return (
          <section
            key={section.id}
            className={cn(
              "cp-path-section",
              section.active && "is-active",
              section.complete && "is-done",
              section.locked && "is-locked",
              open && "is-open",
            )}
          >
            <button
              type="button"
              className="cp-path-section-toggle"
              aria-expanded={open}
              onClick={() => setOpened((current) => ({ ...current, [section.id]: !open }))}
            >
              <span className="cp-path-section-copy">
                <strong>
                  <EmojiLabel text={topicOnlyLabel(section.title)} />
                </strong>
                <span className="cp-path-section-meta">
                  {sectionGrade ? <span className="cp-path-section-grade">{sectionGrade} · </span> : null}
                  {when ? <span className="cp-path-section-when">{when}</span> : null}
                  {when ? " · " : null}
                  {line}
                  {topicBadgeKind ? (
                    <>
                      {" "}
                      <span className={`cp-badge cp-badge--${BADGE_TONE[topicBadgeKind]}`}>{BADGE_LABEL[topicBadgeKind]}</span>
                    </>
                  ) : null}
                </span>
                {holidayNote ? <span className="cp-path-section-holiday">{holidayNote}</span> : null}
              </span>
              <ChevronDown className={cn("cp-path-section-chevron", open && "is-open")} aria-hidden />
            </button>
            {open ? (
              <StudyPath
                nodes={section.nodes}
                sectionTitle={section.title}
                lead={index === 0 ? lead : null}
                currentId={currentId}
                pickedId={pickedId}
                scores={scores}
                onOpen={onOpen}
                readinessClaim={readinessClaim}
                farIds={far}
                keepOrder
                today={today}
                doneOn={doneOn}
                weekday={shortPlan}
                moment={moment}
                stepLabels={stepLabels}
                openedIds={openedIds}
              />
            ) : null}
            {sketchHref ? (
              <Link href={sketchHref} className="cp-path-sketch" data-testid="path-sketch">
                <Clapperboard size={16} aria-hidden /> 1 Dk Çizimli Video Özeti
              </Link>
            ) : null}
          </section>
        );
      })}
      {hidden.length ? (
        <button type="button" className="cp-path-section-more" onClick={() => setTailOpen(true)}>
          {(() => {
            const count = distinctTopicCount(hidden);
            const lead = hidden.every((section) => section.locked) ? "Kalan kilitli konular" : "Kalan konular";
            const label = count ? `${lead} (${count} konu)` : `${lead.replace("konular", "adımlar")} (${hidden.length} bölüm)`;
            // Gizli bölümlerin haftası da yazılır (UX tur 2, bulgu 7): görünen "1. Hafta"dan sonra
            // açılınca "3. Hafta" gelince arada hafta atlanmış gibi duruyordu.
            const span = sectionWhenLabel(
              hidden.flatMap((section) =>
                section.nodes.filter((node) => node.status !== "done").map((node) => node.sessionMeta?.calendarDate ?? ""),
              ),
              pathOrigin,
              today,
              { examDate },
            );
            return span ? `${label} · ${span}` : label;
          })()}
        </button>
      ) : null}
      {examDayLine ? (
        <p className="cp-path-exam-day" aria-label={`Sınav günü: ${examDayLine}`}>
          <Target size={16} aria-hidden /> {examDayLine}
        </p>
      ) : null}
    </div>
  );
}

function StudyPath({
  nodes,
  sectionTitle = null,
  lead = null,
  currentId,
  pickedId = null,
  scores = {},
  onOpen,
  readinessClaim,
  farIds,
  keepOrder = false,
  today,
  doneOn = {},
  weekday = false,
  moment = null,
  stepLabels,
  openedIds,
}: {
  nodes: HomeNode[];
  /** Ayırt edici adım adları (`pathStepLabels`): aynı konudaki ikinci test "Pekiştirme testi". */
  openedIds?: ReadonlySet<string>;
  stepLabels?: ReadonlyMap<string, string>;
  /** Bölüm başlığı: düğüm etiketi aynı konu adını tekrar etmesin (UX tur 2, bulgu 9). */
  sectionTitle?: string | null;
  /** Yolun başındaki seviye tespiti (tanı bitmemişse). */
  lead?: HomeNode | null;
  currentId: string | null;
  /** Seçilen kilitli adım (kıyas ürününde çerçeveyle işaretli). */
  pickedId?: string | null;
  /** Biten adımın yüzdesi. */
  scores?: Record<string, number>;
  onOpen: (node: HomeNode) => void;
  readinessClaim: boolean | null;
  /** Yolun tamamına göre uzak adımlar. Bölüm yalnız kendi düğümlerini çizer. */
  farIds?: Set<string>;
  /** Konu kartı düğümleri zaten yürüme sırasında. */
  keepOrder?: boolean;
  today: string;
  /** Biten adımın bitiş günü; etiket "Tamamlandı · 29 Eki". */
  doneOn?: Record<string, string>;
  /** Kısa planda gün adı da yazılır ("Cum 31 Eki"). */
  weekday?: boolean;
  /** Yolda adımın kapanması (B2): oynarken az önce biten ve sıradaki adım. */
  moment?: PathPlay | null;
}) {
  // Önerilen sıra aşamalardan geliyor (tanı → öğren → pekiştir); yol aynı
  // sırayı tek bir zikzak olarak çiziyor, aşama başlıkları kıyas ürünündeki gibi yok.
  const ordered = useMemo(
    () => [
      ...(lead ? [lead] : []),
      ...(keepOrder ? nodes : groupNodesByPhase(nodes).flatMap((group) => group.nodes)),
    ],
    [nodes, lead, keepOrder],
  );
  const points = ordered.map((node) => ({ node }));
  // 2 adım ileri (20 Ekim 2026): sonrası sonuçlara göre değişebilir, soluk çizilir; not ilkinde.
  // Pencere kilidin açıldığı sırayla (sort_order, konu konu) sayılır; yol aşamaya göre çiziliyor.
  const far = useMemo(
    () => farIds ?? farNodeIds([...nodes].sort((a, b) => a.sortOrder - b.sortOrder), currentId),
    [farIds, nodes, currentId],
  );
  const firstFarId = ordered.find((node) => far.has(node.id))?.id ?? null;
  // kıyas ürünündeki aşağı ok: sıradaki düğüm ekranın dışındaysa oraya kaydırır.
  const currentRef = useRef<HTMLLIElement | null>(null);
  const [currentVisible, setCurrentVisible] = useState(true);
  useEffect(() => {
    const item = currentRef.current;
    if (!item || typeof IntersectionObserver === "undefined") return;
    // Satırın ucu görünse bile etkinlik düğmesi Bilge veya alt menü altında kalabilir.
    const target = item.querySelector("button") ?? item;
    const root = document.documentElement;
    let observer: IntersectionObserver | undefined;
    let bottom = -1;
    const sync = () => {
      const inset = parseFloat(getComputedStyle(root).scrollPaddingBottom) || 0;
      if (inset === bottom) return;
      bottom = inset;
      observer?.disconnect();
      observer = new IntersectionObserver(([entry]) => {
        setCurrentVisible((entry?.intersectionRatio ?? 0) >= 0.5);
      }, { threshold: 0.5, rootMargin: `0px 0px -${bottom}px 0px` });
      observer.observe(target);
    };
    sync();
    const bars = new MutationObserver(sync);
    bars.observe(root, { attributes: true, attributeFilter: ["data-askbar-state", "class"] });
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("resize", sync);
      bars.disconnect();
      observer?.disconnect();
    };
  }, [currentId]);


  return (
    <div className="cp-zpath">
      <p className="sr-only">{STUDY_PATH_HINT}</p>
      <ol className="cp-path-list" aria-label={PREP_HOME_COPY.path}>
        {points.map(({ node }, pointIndex) => {
          // Türün adı tek işlevden (1 Aralık 2026): aynı konudaki ikinci test "Pekiştirme testi", "Konu testi" değil.
          const kindTitle = stepLabels?.get(node.id) ?? PLAN_NODE_META[node.kind].title;
          const level = isLevelNode(node.id);
          // Bitmiş adım "Yarın" değil "Tamamlandı · 29 Eki" (30 Ekim 2026).
          const dateLabel = pathNodeWhenLabel(
            { status: node.status, calendarDate: node.sessionMeta?.calendarDate },
            { today, doneOn: doneOn[node.id], weekday },
          );
          const dayLabel = node.status === "done" ? dateLabel
            : node.sessionMeta?.outsideWindow ? "Boş saat yok"
            : node.sessionMeta?.startTime && dateLabel ? `${dateLabel} · ${node.sessionMeta.startTime}` : dateLabel;
          // Resmî tatil esnek gündür (28 Ekim 2026): yük yarıya iner, rozet söyler. Bitmiş adımda yok.
          const holiday =
            node.status !== "done" && node.sessionMeta?.calendarDate
              ? turkishHolidayOn(node.sessionMeta.calendarDate)
              : null;
          // Aynı günün ardışık adımlarında gün etiketi bir kez yazılır (UX tur 2: "Bugün" üç kez yineleniyordu).
          const prevPoint = pointIndex > 0 ? points[pointIndex - 1] : null;
          const prevDayLabel = prevPoint && !isLevelNode(prevPoint.node.id)
            ? pathNodeWhenLabel(
                { status: prevPoint.node.status, calendarDate: prevPoint.node.sessionMeta?.calendarDate },
                { today, doneOn: doneOn[prevPoint.node.id], weekday },
              )
            : null;
          const readinessNote =
            node.kind === "readiness" && readinessClaim === true
              ? ", ölçülen verilere göre hazırsın"
              : node.kind === "readiness" && readinessClaim === false
                ? ", eksikler bu ekranda"
                : "";
          return (
            <li
              key={node.id}
              ref={node.id === currentId ? currentRef : undefined}
              className={cn(
                "cp-exam-trail-item",
                far.has(node.id) && "is-far",
                node.id === currentId && "is-current",
                node.status === "skipped" && "is-skipped",
              )}
              data-closing={moment?.closing === node.id || undefined}
              data-opening={moment?.opening === node.id || undefined}
            >
              {/* Az önce biten adımdan sıradakine dolan çizgi (B2); son adımın çizgisi yok. */}
              {moment?.closing === node.id && pointIndex < points.length - 1 ? (
                <span className="cx-path-fill" aria-hidden />
              ) : null}
              <button
                type="button"
                className={cn(
                  "cp-exam-trail-node",
                  `cp-exam-trail-node--${node.status}`,
                  `cp-path-node--${nodeShape(node)}`,
                  node.kind === "podcast" && "cp-exam-trail-node--podcast",
                  node.id === currentId && "is-current",
                  node.id === pickedId && "is-picked",
                )}
                data-kind={level ? "level" : node.kind}
                aria-pressed={node.id === pickedId ? true : undefined}
                aria-label={
                  level
                    ? `${levelNodeAria(studyNodeAria(node.status))}${dayLabel ? `, ${dayLabel}` : ""}`
                    : `${pathNodeLabel(nodeHeading(node), kindTitle, sectionTitle)}, ${studyNodeAria(node.status)}${
                        node.status === "done" && scores[node.id] != null ? `, %${scores[node.id]}` : ""
                      }${readinessNote}${node.planLocked ? ", kilitli" : ""}${far.has(node.id) ? `, ${PATH_FAR_NOTE.toLocaleLowerCase("tr")}` : ""}${
                        dayLabel ? `, ${dayLabel}` : ""
                      }`
                }
                title={level ? "Seviye tespiti" : pathNodeLabel(nodeHeading(node), kindTitle, sectionTitle)}
                onClick={() => onOpen(node)}
              >
                <PathNodeDot node={node} current={node.id === currentId} />
                {node.planLocked ? (
                  <span className="cp-path-plan-lock" data-testid="path-plan-lock" aria-hidden>
                    🔒
                  </span>
                ) : null}
              </button>
              <div className="cx-path-copy">
              {dayLabel && node.id !== currentId && dayLabel !== prevDayLabel ? (
                <span className="cp-path-when" aria-hidden title={holiday ?? undefined}>
                  {dayLabel}
                  {holiday ? " · 🇹🇷 Esnek gün" : null}
                </span>
              ) : null}
              {node.status === "skipped" && node.id !== currentId ? (
                <span className="cp-path-node-title cp-path-skipped" aria-hidden data-testid="path-node-skipped">
                  {level ? "Seviye tespiti" : kindTitle} · <span className="cp-step-skipped">{PATH_STEP_COPY.skipped}</span>
                </span>
              ) : null}
              {node.status !== "done" && node.status !== "skipped" && node.id !== currentId ? (
                <span className="cp-path-node-title" aria-hidden data-testid="path-node-title">
                  {level ? "Seviye tespiti" : node.status === "locked" ? stepPriceLabel(kindTitle, node) : kindTitle}
                  
                </span>
              ) : null}
              {node.status === "done" && node.id !== currentId ? (
                <span className="cp-path-done-label" aria-hidden>
                  {scores[node.id] != null ? <b className="cp-path-done-pct">%{scores[node.id]}</b> : null}
                  {kindTitle}
                  <span className="cp-step-opened"> · {PATH_STEP_COPY.opened}</span>
                </span>
              ) : null}
              {node.id === firstFarId ? (
                <span className="cp-path-far-note" aria-hidden>
                  {PATH_FAR_NOTE}
                </span>
              ) : null}
              {/* kıyas ürünü: sıradaki düğümün yanında "SIRADAKİ" ve konunun adı. */}
              {node.id === currentId ? (
                <span className="cp-path-current-label" aria-hidden>
                  <span className="cp-prep-badge cp-prep-badge--next">Sıradaki</span>
                  <span className="cp-path-current-title">{nodeHeading(node)}</span>
                  <span className="cp-path-current-meta">
                    {holiday ? (
                      <span className="cp-prep-badge cp-prep-badge--holiday" title={holiday}>
                        {HOLIDAY_BADGE}
                      </span>
                    ) : null}
                    {dayLabel ? `${dayLabel} · ` : null}
                    {isExamReview(node) ? <>Tek soru · {creditLabel(0)}</> : <>~
                      {activityDurationMinutes(node.kind, { known: node.sessionMeta?.activityMinutes })} dk · +
                      {prepStars(node.kind, null, null)} YILDIZ · {creditLabel(openedIds?.has(node.id) ? 0 : node.firstLessonCredits ?? stepChargeNow(node.kind, false))}
                    </>}
                  </span>
                </span>
              ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {currentId && !currentVisible ? (
        <button
          type="button"
          className="cp-path-jump"
          aria-label="Sıradaki etkinliğe git"
          onClick={() => currentRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
        >
          <ChevronDown className="h-5 w-5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

function MaterialsList({ materials }: { materials: PrepMaterial[] }) {
  if (!materials.length) {
    return (
      <p className="cp-exam-materials text-sm text-[var(--cp-muted)]">
        {PREP_HOME_COPY.materialsEmpty}
      </p>
    );
  }
  return (
    <ul className="cp-exam-materials">
      {materials.map((material) => (
        <li key={material.id}>
          <Link href={material.href} className="cp-exam-material">
            <strong>{material.name}</strong>
            <span>{material.kindLabel}</span>
            {material.coverageNote ? (
              <span className="cp-exam-material-coverage" data-coverage-badge>
                {material.coverageNote}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Faz 5 §3.2: ikiz sınav modu açık gelen deneme kurulumu. */
export function examPrepTwinExamHref(prepId: string): string {
  return `/deneme-sinavlari/${prepId}/deneme/kurulum?mod=ikiz`;
}
