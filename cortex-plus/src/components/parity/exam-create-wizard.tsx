"use client";

import { CREDIT_COSTS, creditLabel } from "@/lib/credits/config";
import { studioScreen } from "@/lib/studio-screen";
import { uploadPreviewLine, type UploadPageKinds } from "@/lib/billing/upload-preview";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { isFreePageLimitError, isPhotoQuotaError } from "@/lib/documents/process-errors";
import { FREE_PREP_LIMIT_CODE, FREE_PREP_LIMIT_MESSAGE, freePageCapLine } from "@/lib/billing/free-tier-copy";
import {
  clampExamLabel,
  postDocumentProcess,
  requestDocumentProcessing,
} from "@/lib/documents/process-session";
import { clampText } from "@/lib/text/clamp-text";
import { gapKey, unconfirmedGaps, needsRepair, pageIssue, offerPlan, type PageIssue } from "@/lib/learning/exam-intake-decisions";
import { cutAtWord, levelForExamLabel } from "@/lib/curriculum/topic-map";
import {
  BookOpen,
  Check,
  ChevronRight,
  ClipboardPaste,
  FileText,
  Link2,
  Plus,
  Smartphone,
  X,
} from "lucide-react";
import { CortexLogoMotion } from "@/components/brand/cortex-logo-motion";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { PrepTicket, TeacherSay, WizardHeader, type TicketRow } from "@/components/parity/exam-wizard-chrome";
import { subjectLook } from "@/lib/ui/subject-look";
import {
  DAILY_MINUTE_CHOICES,
  DEFAULT_EXAM_LEAD_DAYS,
  EXAM_OCCASIONS,
  STUDY_BANDS,
  DOCUMENT_ANALYSIS_STAGES,
  EXAM_TRACKS,
  examTrackForGoal,
  officialSetupHrefForTrack,
  PREP_HOME_COPY,
  STUDY_MODALITY_CHOICES,
  WIZARD_COPY,
  examHeavyBadgeVisible,
  WIZARD_STEP_ORDER,
  MATERIAL_READY,
  focusStepNeeded,
  batchUploadFailedLine,
  fileProgressLine,
  headMaterialLine,
  photoSetProgressLine,
  readingNow,
  listSegments,
  redundantUnitHeader,
  topicSourcesChip,
  unitSubtopicsToShow,
} from "@/lib/learning/exam-wizard-copy";
import {
  currentDraftOwner,
  DRAFT_OWNER_HEADER,
  dropExamWizardDraft,
  fetchExamWizardDraft,
  pickNewerDraft,
  pushExamWizardDraft,
  readExamWizardDraft,
  startedDraft,
  writeExamWizardDraft,
  type ExamWizardDraft,
  type WizardDraftStep,
} from "@/lib/learning/exam-wizard-draft";
import { setFocusPrepCookieClient } from "@/lib/learning/focus-prep";
import { targetPlanHint } from "@/lib/learning/target-plan";
import { WizardProcessingPanel } from "@/components/parity/wizard-processing-panel";
import { freeMaterialLimitLine, materialDetailLine } from "@/lib/learning/prep-material-copy";
import {
  formatDocumentProcessProgress,
  processProgressRatio,
} from "@/lib/documents/process-progress-label";
import { messageFromProcessBody } from "@/lib/documents/process-user-message";
import {
  clearPendingDocProcess,
  readPendingDocProcesses,
  writePendingDocProcess,
} from "@/lib/documents/pending-doc-process";
import { PARALLEL_UPLOADS, createLimiter, inSelectionOrder, runPool, uniqueSelection, type PoolOutcome } from "@/lib/documents/upload-batch";
import {
  useDocumentLimits,
  useStudentShellAccount,
} from "@/lib/student/student-shell-context";
import { CreditGate } from "@/components/paywall/credit-gate";
import { COMMON_SUBJECTS } from "@/lib/learning/subjects";
import {
  DOCUMENT_PICK_REJECTED,
  DOCUMENT_UPLOAD_HINT,
} from "@/lib/documents/upload-labels";
import { PhoneUploadPanel } from "@/components/parity/phone-upload-panel";
import { useScreenAwake, useUniversalDocumentUpload } from "@/lib/documents/use-universal-upload";
import type { PipelineItem } from "@/lib/documents/upload-engine";
import {
  DEFAULT_FAMILIARITY,
  FAMILIARITY_OPTIONS,
  parseFamiliarity,
  type Familiarity,
} from "@/lib/learning/session-signals";
import { DOCUMENT_UPLOAD_ACCEPT, uploadSizeProblem } from "@/lib/documents/upload-accept";
import { isPdfSplitTail } from "@/lib/documents/pdf-split-client";
import { defaultPageRange, shouldAskPageRange, type PageRange } from "@/lib/documents/page-coverage";
import { PdfPageRangePrompt, type PageRangeRequest } from "@/components/parity/pdf-page-range-prompt";
import { PasteTextPanel } from "@/components/parity/paste-text-panel";
import { UrlImportPanel } from "@/components/parity/url-import-panel";
import { officialExamsForTrack } from "@/lib/curriculum/calendar";
import { OfficialCurriculumPanel, type OfficialCurriculumPick } from "@/components/parity/official-curriculum-panel";
import type { CurriculumRef } from "@/lib/curriculum/types";
import { PhotoQualityPrompt } from "@/components/parity/photo-quality-prompt";
import { CameraCaptureInput, PhotoPageTray } from "@/components/parity/photo-page-tray";
import { TRAY_COPY, photoOnlySelection } from "@/lib/upload/photo-tray";
import { RepairPhotoPicker } from "./repair-photo-picker";
import { usePhotoTray } from "@/lib/upload/use-photo-tray";
import { GuestDocumentOffer } from "@/components/parity/guest-document-offer";
import { readTourProgress } from "@/lib/marketing/guest-tour-progress";
import { firstRunExamLeadDays } from "@/lib/platform/first-run";
import { readFirstRunAnswers } from "@/lib/platform/first-run-storage";
import { fileFindings, ScanCore, ScanFindings, useScanMoment, type ScanFinding } from "@/components/learning/scan-core";
import { EXAM_PLACE_MAX, parseExamPlace, parseExamTime } from "@/lib/learning/exam-time";
import {
  MaterialNotesCard,
  freshMaterialNotes,
  materialNoteKeys,
  type MaterialNotes,
} from "@/components/parity/material-notes-card";
import "@/styles/exam-create-wizard.css";

type Step =
  | "subject"
  | "date"
  | "target"
  | "material"
  | "language"
  | "building"
  | "shaping"
  | "topics"
  | "modality"
  | "familiarity"
  | "focus"
  | "plan";

const STEP_ORDER: Step[] = [...WIZARD_STEP_ORDER];
const BUILD_STAGES = [...DOCUMENT_ANALYSIS_STAGES];
/*
  Birden çok dosyanın ortak konu haritası birkaç turda biter. 18 Ekim 2026'da iki
  dosyalı kurulumda ilk iki deneme "konular hâlâ hazırlanıyor" (409) aldı ve öğrenci
  açıklamasız materyal ekranına düştü; üçüncü "Devam et" ancak geçti. Harita
  hazırlanıyor dedikçe aynı ekranda bekleyip yeniden sorarız; kota ve gerçek hatalar
  yine aşağıdaki dallarda.
*/
const COURSE_MAP_RETRIES = 6;
const COURSE_MAP_RETRY_DELAY_MS = 2_500;
/** Kurulumda yüklemesi süren dosyanın kimliği bu kadar beklenir (okuması değil); gelmezse kurulum onsuz sürer. */
const UPLOAD_SETTLE_MS = 45_000;
/** Yol açılmazsa tam sayfa geçişi (29 Kasım 2026: ilk tıklamada aynı ekranda kalıyordu). */
const START_NAVIGATION_FALLBACK_MS = 4_000;
const MODALITIES = STUDY_MODALITY_CHOICES;
type ChosenModality = (typeof STUDY_MODALITY_CHOICES)[number]["id"];

/** Eski taslakta tek seçim vardı ("auto" ya da bir biçim); yenisinde liste. */
function draftModalities(draft: { modality: string; modalities?: string[] }): ChosenModality[] {
  const known = new Set<string>(MODALITIES.map((option) => option.id));
  const list = draft.modalities ?? (draft.modality === "auto" ? [] : [draft.modality]);
  return [...new Set(list.filter((item): item is ChosenModality => known.has(item)))];
}

/** Eski "style" alanı: yalnız okuyorsa kuram, yalnız pratik yapıyorsa örnek, yoksa karışık. */
function modalityStyle(modalities: ChosenModality[]): "theory" | "examples" | "mixed" {
  if (modalities.length === 1 && modalities[0] === "reading") return "theory";
  if (modalities.length === 1 && modalities[0] === "practice") return "examples";
  return "mixed";
}

type WizardMaterial = {
  issue?: PageIssue;
  id: string;
  fileName: string;
  sizeBytes: number | null;
  pageCount: number | null;
  /** Büyük belgenin baş kopyası (document-head.ts): belgenin toplam sayfası; kalanı arkada okunuyor. */
  ofPages?: number | null;
};

type TopicMeta = {
  sourceCount: number;
  examHeavy: boolean;
  important: boolean;
  sections: string[];
  /** Short student-facing why/what line from oneshot outline. */
  description?: string | null;
  unitTitle?: string | null;
  /** Ana ünitenin alt başlıkları (Faz 10): ünitenin altında küçük liste; ünite seçilince hepsi gelir. */
  subtopics?: string[];
};

type TopicUnit = { title: string; topicIndexes: number[] };

function unitTitleForIndex(units: TopicUnit[], index: number): string | null {
  for (const unit of units) {
    if (unit.topicIndexes.includes(index)) return unit.title;
  }
  return null;
}

function remapUnitIndexes(units: TopicUnit[], from: number, to: number): TopicUnit[] {
  return units.map((unit) => ({
    ...unit,
    topicIndexes: unit.topicIndexes.map((index) => {
      if (index === from) return to;
      if (from < to && index > from && index <= to) return index - 1;
      if (from > to && index >= to && index < from) return index + 1;
      return index;
    }),
  }));
}

function dropUnitIndex(units: TopicUnit[], removed: number): TopicUnit[] {
  return units
    .map((unit) => ({
      ...unit,
      topicIndexes: unit.topicIndexes
        .filter((index) => index !== removed)
        .map((index) => (index > removed ? index - 1 : index)),
    }))
    .filter((unit) => unit.topicIndexes.length > 0);
}

type ExcludedNote = { title: string; reason: string };
type MissingTopic = { title: string; weightPercent: number | null; examHeavy: boolean };

const EMPTY_META: TopicMeta = {
  sourceCount: 0,
  examHeavy: false,
  important: false,
  sections: [],
  description: null,
};

function formatSyllabusDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  const names = [
    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
  ];
  const name = names[Number(month) - 1];
  if (!name || !day || !year) return iso;
  return `${Number(day)} ${name} ${year}`;
}

const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
];

const FILE_EXTENSIONS = [".pdf", ".txt", ".png", ".jpg", ".jpeg", ".webp", ".heic", ".heif", ".docx", ".pptx"];

function acceptedUpload(file: File): boolean {
  if (ALLOWED_TYPES.includes(file.type)) return true;
  const name = file.name.toLowerCase();
  return FILE_EXTENSIONS.some((extension) => name.endsWith(extension));
}

const WEEKDAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const MONTHS = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

function isoOf(date: Date) {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(days: number) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date;
}

const WEEKDAYS_LONG = [
  "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar",
];

/** Kısa görünür etiket: "17 Eylül Per". */
function longLabel(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${d} ${MONTHS[m - 1]} ${WEEKDAYS[(date.getDay() + 6) % 7]}`;
}

/** İki ISO gün arasındaki gün sayısı (yerel takvim günü). */
function daysBetweenIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** Ekran okuyucu için tam tarih: "17 Eylül 2026 Perşembe". */
function fullLabel(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${d} ${MONTHS[m - 1]} ${y} ${WEEKDAYS_LONG[(date.getDay() + 6) % 7]}`;
}

/** Taslakta devam edilecek bir şey var mı: ilk adımı geçmiş ya da ders/materyal seçmiş. */
export function draftHasProgress(draft: Pick<ExamWizardDraft, "step" | "subject" | "materials">): boolean {
  return draft.step !== "subject" || Boolean(draft.subject?.trim()) || (draft.materials?.length ?? 0) > 0;
}

export function ExamCreateWizard({
  firstSetup = null,
  initialDocumentId = null,
  recentSubjects = [],
  onUseChat,
  prepLimitReached = false,
  gradeLevel = null,
  profileGoal = null,
}: {
  initialDocumentId?: string | null;
  firstSetup?: { subject: string; curriculum: boolean } | null;
  /** Kayıtta seçilen hedef ("YKS hazırlık"); sınav türü önceden seçili gelir. */
  profileGoal?: string | null;
  /** Profilde sınıf yoksa tarih adımında bant ve sınav türü sorulur. */
  gradeLevel?: string | null;
  /**
   * Ücretsiz hesabın tek hazırlık hakkı dolu (3 Ekim 2026). kıyas ürünündeki gibi
   * ders seçilince yükseltme kapısı açılır; sunucu da kurulumu reddeder.
   */
  prepLimitReached?: boolean;
  /** Öğrencinin daha önce çalıştığı dersler — en üstte önerilir. */
  recentSubjects?: string[];
  /** "Materyalim yok" yolu: sohbetle kurulum. */
  /** "Belgem yok": seçilen ders, tarih ve hedef sohbete taşınır (yeniden sorulmaz). */
  /** `prompt`: hazır müfredat seçiminden gelen ilk mesaj; sohbet onu kendiliğinden gönderir (29 Ekim 2026). */
  onUseChat: (picked: { subject: string; examDate: string; target: number; prompt?: string }) => void;
}) {
  const router = useRouter();
  const account = useStudentShellAccount();
  const { isAdmin } = useDocumentLimits();
  // Kurucu da ücretli sayılır (31 Ekim 2026); önizlemede ("ücretsiz gibi gör") isAdmin false, sıra korunur.
  const paidUploads = account?.audience === "plus" || account?.audience === "sigma" || isAdmin;
  const materialLimitLine = freeMaterialLimitLine({
    isAdmin,
    tier:
      account?.audience === "plus" || account?.audience === "sigma"
        ? account.audience
        : "free",
  });
  // 3 Ekim 2026, kıyas ürünü sırası: ders → tarih → hedef → o dersin materyali.
  // Her hazırlık bir derse ve kendi materyaline bağlı; başka derslerin
  // belgeleri bu yola karışmaz. Materyali olmayan öğrenci sohbete geçer
  // (materyal adımının altındaki düğme).
  const [step, setStep] = useState<Step>(firstSetup ? "material" : "subject");

  const [subject, setSubject] = useState(firstSetup?.subject ?? "");
  const [subjectQuery, setSubjectQuery] = useState("");
  const [tracksOpen, setTracksOpen] = useState(false);
  const trackToggle = useRef<HTMLButtonElement>(null);
  const tracksId = useId();
  const [examTrack, setExamTrack] = useState<(typeof EXAM_TRACKS)[number]["id"] | null>(() =>
    examTrackForGoal(profileGoal),
  );
  const [examDate, setExamDate] = useState(() => isoOf(addDays(DEFAULT_EXAM_LEAD_DAYS)));
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const [acceptedGaps, setAcceptedGaps] = useState<string[]>([]);
  const scannedDocs = useRef(new Set<string>());
  const pendingPdfs = useRef(new Set<File | string>());
  const [dailyMinutes, setDailyMinutes] = useState(45);
  /** İsteğe bağlı sınav saati ve yeri (30 Ekim 2026): planda ve Takvimim'de "31 Eki 10:00 · Sınav". */
  const [examTime, setExamTime] = useState("");
  const [examPlace, setExamPlace] = useState("");
  const [studyBand, setStudyBand] = useState<(typeof STUDY_BANDS)[number]["id"] | null>(null);
  const [examOccasion, setExamOccasion] = useState<(typeof EXAM_OCCASIONS)[number]["id"]>("okul");
  const [target, setTarget] = useState(75);
  const [language, setLanguage] = useState<"tr" | "en">("tr");
  const [modalities, setModalities] = useState<ChosenModality[]>([]);
  const [familiarity, setFamiliarity] = useState<Familiarity>(DEFAULT_FAMILIARITY);
  /** true: tüm konulara eşit. false: focusTopics seçili. */
  const [equalFocus, setEqualFocus] = useState(true);

  // Faz 4: belge başına metin sayfası / fotoğraf sayısı (ön kontrol ya da dosya türü) — yükleme önizleme şeridi.
  const [pageKinds, setPageKinds] = useState<Record<string, UploadPageKinds>>({});
  const [materials, setMaterialsState] = useState<WizardMaterial[]>(
    initialDocumentId
      ? [{ id: initialDocumentId, fileName: "Seçili materyal", sizeBytes: null, pageCount: null }]
      : [],
  );
  const materialsRef = useRef(materials);
  function setMaterials(
    next: WizardMaterial[] | ((current: WizardMaterial[]) => WizardMaterial[]),
  ) {
    const resolved = typeof next === "function" ? next(materialsRef.current) : next;
    materialsRef.current = resolved;
    setMaterialsState(resolved);
  }
  const [uploading, setUploading] = useState(false);
  // Telefondan gelenler okunurken de ekran kararmasın (seçilen dosyalarda kanca kendisi tutar).
  useScreenAwake(uploading);
  const [processDetail, setProcessDetail] = useState<string | null>(null);
  const [processPercent, setProcessPercent] = useState<number | null>(null);
  const [processAlert, setProcessAlert] = useState<string | null>(null);
  const [failedMaterials, setFailedMaterials] = useState<
    { documentId: string; fileName: string; sizeBytes: number | null; error: string }[]
  >([]);
  const [fileProgress, setFileProgress] = useState<{
    done: number;
    total: number;
    current: string | null;
  } | null>(null);
  /**
   * Yolda olan yüklemeler (hızlı başlatma, 31 Ekim 2026): öğrenci hazır olanlarla ilerlerken bunlar sürer; kurulumda
   * kimliği bilinenler hazırlığa bekleyen olarak bağlanır, hazırlık sayfası okutup ekler.
   */
  const inFlightRef = useRef(new Map<unknown, { documentId: string | null; uploaded: Promise<string | null> }>());
  /** Büyük belgenin baş kopyası → ana belge (document-head.ts). */
  const headOfRef = useRef(new Map<string, string>());
  /**
   * Okuması pencere işçisine devredilen büyük belgeler (31 Ekim 2026): baş kopyası haritada, kendisi hazırlığa bekleyen
   * olarak bağlanır; kurulum onun okunmasını beklemez.
   */
  const windowedRef = useRef(new Set<string>());
  /** Okuması ağ / zaman aşımıyla yarıda kalan belgeler: kurulumda bekleyen olarak gider, hazırlık sayfası sürdürür. */
  const stalledRef = useRef(new Set<string>());
  /** Konu haritasının kurulduğu belgeler: kurulum yalnız bunlarla; sonradan bitenler bekleyen. */
  const mappedIdsRef = useRef<string[] | null>(null);
  const [startNote, setStartNote] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  /**
   * Tarama anı (C1, 13 Kasım 2026): dosya bırakılınca ya da seçilince çekirdek en çok 2,2 sn oynar, seçilen dosyalar
   * sırayla belirir. Yalnız görsel: yükleme anla aynı anda başlar. An bitince bugünkü ilerleme satırları döner; bu
   * seçimden okunan dosya ve sayfa sayısı veri geldikçe çekirdeğin altında yazılır (`before`: seçimden önceki
   * materyaller).
   */
  const scan = useScanMoment();
  const [scanBatch, setScanBatch] = useState<{ files: ScanFinding[]; before: string[] } | null>(null);
  /**
   * Ekleme panelleri (29 Ekim 2026: metin, bağlantı, müfredat; telefon). 29 Kasım 2026: aynı anda yalnız biri açık —
   * telefon paneli ayrı bir anahtardı, QR açıkken metin ya da bağlantı paneli de açılabiliyordu.
   */
  const [importPanel, setImportPanel] = useState<"none" | "phone" | "paste" | "url" | "curriculum">(firstSetup?.curriculum ? "curriculum" : "none");
  const togglePanel = (panel: "phone" | "paste" | "url" | "curriculum") =>
    setImportPanel((current) => (current === panel ? "none" : panel));
  /**
   * "Materyalin hazır." (29 Kasım 2026): üst ortadaki bildirim üst menünün üstüne biniyordu; materyal adımında satır
   * içinde, devam düğmesinin üstünde söylenir.
   */
  const [readyNote, setReadyNote] = useState<string | null>(null);
  const readyTimer = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  /**
   * Sayfa tepsisi (20 Kasım 2026): yalnız fotoğraftan oluşan seçim ve kamerayla çekilen her sayfa yüklenmeden önce
   * tepside bekler; öğrenci sırayı düzeltip "Sayfaları yükle"ye basınca tepsi sırasıyla `takeFiles`'a gider (aynı motor).
   * PDF / Word / sunu ve sürükle-bırak bugünkü gibi hemen yüklenir.
   */
  const tray = usePhotoTray();
  const cameraRef = useRef<HTMLInputElement>(null);
  const trayPending = tray.pages.length > 0;
  const documentIds = materials.map((item) => item.id);
  /**
   * Arkadaki konu haritası (31 Ekim 2026): dil adımına girilince başlar, öğrenci dil / çalışma tarzı / aşinalık
   * sorularını cevaplarken çıkar. `key` haritanın çıkarıldığı belge kümesi; küme değişince yeniden çıkarılır.
   */
  const intakeRef = useRef<{ key: string; state: "running" | "done" | "failed" } | null>(null);
  const stepRef = useRef<Step>("subject");
  const wizardRef = useRef<HTMLDivElement>(null);
  /** Belge kümesi denetimi (Paket I): sürüm ve ilgisiz belge notu, materyal adımından çıkarken bir kez. */
  const [materialNotes, setMaterialNotes] = useState<MaterialNotes | null>(null);
  const [checkingMaterials, setCheckingMaterials] = useState(false);
  const materialCheckSeen = useRef<{ set: string | null; notes: string[] }>({ set: null, notes: [] });

  async function continueFromMaterial() {
    const ids = materialsRef.current.map((item) => item.id);
    const setKey = [...ids].sort().join(",");
    if (ids.length < 2 || materialCheckSeen.current.set === setKey) {
      setStep("language");
      return;
    }
    setCheckingMaterials(true);
    let notes: MaterialNotes = { versions: [], unrelated: [] };
    try {
      const response = await fetch("/api/learning/exam-prep/material-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentIds: ids, subject: subject || undefined }),
      });
      if (response.ok) notes = freshMaterialNotes(await response.json().catch(() => null), ids, materialCheckSeen.current.notes);
    } catch {
      // Denetim isteğe bağlı: okunamazsa uyarısız devam.
    } finally {
      setCheckingMaterials(false);
    }
    materialCheckSeen.current.set = setKey;
    if (!notes.versions.length && !notes.unrelated.length) {
      setStep("language");
      return;
    }
    setMaterialNotes(notes);
  }

  function applyMaterialNotes(dropIds: string[]) {
    if (materialNotes) materialCheckSeen.current.notes.push(...materialNoteKeys(materialNotes));
    const next = materialsRef.current.filter((item) => !dropIds.includes(item.id));
    setMaterials(next);
    materialCheckSeen.current.set = next.map((item) => item.id).sort().join(",");
    setMaterialNotes(null);
    if (next.length) setStep("language");
  }

  const [buildStage, setBuildStage] = useState(-1);
  const [topics, setTopics] = useState<string[]>([]);
  /** Her konunun dayandığı sayfalar; öğrenci neye dayandığını görsün. */
  const [topicPages, setTopicPages] = useState<number[][]>([]);
  const [topicFiles, setTopicFiles] = useState<string[][]>([]);
  const [topicWarnings, setTopicWarnings] = useState<string[]>([]);
  const [topicMeta, setTopicMeta] = useState<TopicMeta[]>([]);
  const [topicUnits, setTopicUnits] = useState<TopicUnit[]>([]);
  /** Resmî müfredattan kurulduysa program / yazılı / senaryo: kotalar sunucuda kayıttan yeniden hesaplanır. */
  const [curriculumRef, setCurriculumRef] = useState<CurriculumRef | null>(null);
  const [excludedTopics, setExcludedTopics] = useState<ExcludedNote[]>([]);
  const [missingTopics, setMissingTopics] = useState<MissingTopic[]>([]);
  const [suggestedExamDate, setSuggestedExamDate] = useState<string | null>(null);
  /** Öğrenci oklarla sırayı değiştirdiyse önkoşul sırası ezilmez. */
  const [orderEdited, setOrderEdited] = useState(false);
  const [focusTopics, setFocusTopics] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [intakeAlert, setIntakeAlert] = useState<string | null>(null);
  /** The course map ran out of attempts: offer a calm "Tekrar dene". */
  const [mapRetry, setMapRetry] = useState(false);
  const [draftResumeBanner, setDraftResumeBanner] = useState(false);
  const draftResetAt = useRef(0);
  // "Baştan başla" sayfa içinde onaylanır (19 Ekim 2026): tarayıcının onay penceresi tasarıma uymuyor,
  // canlıda sekmeyi de kilitledi.
  const [confirmReset, setConfirmReset] = useState(false);
  // Bağlantı yavaşken öğrencinin yeni seçimi, eski sunucu kopyasından önceliklidir.
  const [draftOwner] = useState(currentDraftOwner);
  const draftTouched = useRef(false);
  const touchDraft = () => { draftTouched.current = true; };
  const pendingFiles = useCallback(() => readPendingDocProcesses("exam-wizard")
    .filter(item => draftOwner && item.owner === draftOwner), [draftOwner]);
  const draftHydrated = useRef(false);
  const draftWriteTimer = useRef<number | null>(null);
  const draftPushTimer = useRef<number | null>(null);
  const pendingPush = useRef<ExamWizardDraft | null>(null);

  const cancelDraftTimers = useCallback(() => {
    if (draftWriteTimer.current !== null) window.clearTimeout(draftWriteTimer.current);
    if (draftPushTimer.current !== null) window.clearTimeout(draftPushTimer.current);
    draftWriteTimer.current = null;
    draftPushTimer.current = null;
    pendingPush.current = null;
  }, []);

  const [starting, setStarting] = useState(false);
  /** Aynı anda tek kurulum isteği (çift tıklama ikinci hazırlığı kurmasın). */
  const startingRef = useRef(false);
  const leaveTimer = useRef<number | null>(null);
  const [planning, setPlanning] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const [paywallMessage, setPaywallMessage] = useState(
    "Materyali işlemek için kullanım hakkın doldu.",
  );
  const openPaywall = (message?: string) => {
    if (message) setPaywallMessage(message);
    setPaywall(true);
  };
  const pickSubject = (value: string) => {
    setTracksOpen(false);
    setSubject(value);
    if (prepLimitReached) {
      openPaywall(FREE_PREP_LIMIT_MESSAGE);
      return;
    }
    setStep("date");
  };
  const planTimer = useRef<number | null>(null);
  const shapeTimer = useRef<number | null>(null);
  const alive = useRef(true);

  const resetWizard = useCallback(() => {
    // 1 Kasım 2026: "Baştan başla" sonrası bekleyen kayıt zamanlayıcıları eski seçimleri geri yazıyor,
    // geç dönen sunucu taslağı da "Kaldığın yerden devam ediyorsun" bandını geri açıyordu.
    draftResetAt.current = Date.now();
    cancelDraftTimers();
    void dropExamWizardDraft(globalThis.fetch, draftOwner);
    draftTouched.current = false;
    intakeRef.current = null;
    mappedIdsRef.current = null;
    if (draftOwner) clearPendingDocProcess({ surface: "exam-wizard", owner: draftOwner });
    setExamTrack(examTrackForGoal(profileGoal));
    setStudyBand(null);
    setExamOccasion("okul");
    setFamiliarity(DEFAULT_FAMILIARITY);
    setStep("subject");
    setSubject("");
    setSubjectQuery("");
    setTracksOpen(false);
    setExamDate("");
    setExamTime("");
    setExamPlace("");
    setTarget(75);
    setDailyMinutes(45);
    setReadyFor(null);
    setAcceptedGaps([]);
    setLanguage("tr");
    setModalities([]);
    setEqualFocus(true);
    setMaterials(
      initialDocumentId
        ? [{ id: initialDocumentId, fileName: "Seçili materyal", sizeBytes: null, pageCount: null }]
        : [],
    );
    setProcessDetail(null);
    setProcessAlert(null);
    setFailedMaterials([]);
    setTopics([]);
    setTopicPages([]);
    setTopicFiles([]);
    setTopicWarnings([]);
    setTopicMeta([]);
    setTopicUnits([]);
    setCurriculumRef(null);
    setExcludedTopics([]);
    setMissingTopics([]);
    setSuggestedExamDate(null);
    setOrderEdited(false);
    setFocusTopics([]);
    setTitle("");
    setIntakeAlert(null);
    setDraftResumeBanner(false);
  }, [initialDocumentId, cancelDraftTimers, draftOwner, profileGoal]);

  const applyDraft = useCallback((draft: ExamWizardDraft) => {
    // 2 Kasım 2026: boş taslakta (ilk adım, ders yok) "Kaldığın yerden devam ediyorsun" yalan söylüyordu.
    setDraftResumeBanner(draftHasProgress(draft));
    intakeRef.current = null;
    mappedIdsRef.current = null;
    setReadyFor(null);
    const accepted = draft.acceptedGaps ?? [];
    const incomplete = unconfirmedGaps(draft.materials, accepted).length > 0;
    setStep(incomplete && !["subject", "date", "target"].includes(draft.step) ? "material" : draft.step as Step);
    setAcceptedGaps(accepted);
    setExamTime(draft.examTime ?? "");
    setExamPlace(draft.examPlace ?? "");
    if (draft.examTrack !== undefined) setExamTrack(draft.examTrack);
    setStudyBand(draft.studyBand ?? null);
    setExamOccasion(draft.examOccasion ?? "okul");
    setCurriculumRef(draft.curriculumRef ?? null);
    setSubject(draft.subject);
    setExamDate(draft.examDate);
    setTarget(draft.target);
    setDailyMinutes(draft.dailyMinutes ?? 45);
    setLanguage(draft.language);
    setModalities(draftModalities(draft));
    setFamiliarity(parseFamiliarity(draft.familiarity));
    setEqualFocus(draft.equalFocus);
    setFocusTopics(draft.focusTopics);
    setMaterials(draft.materials);
    setFailedMaterials(draft.failedMaterials);
    setTitle(draft.title);
    setOrderEdited(draft.orderEdited);
    if (!draft.topicsDraft) {
      setTopics([]);
      setTopicPages([]);
      setTopicFiles([]);
      setTopicWarnings([]);
      setTopicUnits([]);
      setTopicMeta([]);
    } else {
      setTopics(draft.topicsDraft.topics);
      setTopicPages(draft.topicsDraft.topicPages ?? []);
      setTopicFiles(draft.topicsDraft.topicFiles ?? []);
      setTopicWarnings(draft.topicsDraft.topicWarnings ?? []);
      setTopicUnits(draft.topicsDraft.units ?? []);
      setTopicMeta(
        draft.topicsDraft.meta ??
          draft.topicsDraft.topics.map((_, index) => ({
            ...EMPTY_META,
            unitTitle: unitTitleForIndex(draft.topicsDraft?.units ?? [], index),
          })),
      );
    }
    const processing = draft.processing;
    const resuming = processing && pendingFiles().some(f => f.documentId === processing.documentId);
    setProcessDetail(processing && resuming ? `Belge işleniyor: ${processing.fileName}` : null);
  }, [pendingFiles]);

  useEffect(() => {
    draftHydrated.current = true;
    const pending = pendingFiles()[0];
    // Açıkça başlatılan örnek dersi eski bir kurulumla değiştirme. Devam eden yüklemeyi
    // yeni derse eklemek yerine, önce o yüklemenin asıl kurulumunu sürdür.
    if (firstSetup && !pending) return;
    if (firstSetup && pending) {
      setSubject("");
      setImportPanel("none");
      setIntakeAlert("Önce devam eden belge işlemini tamamla. İlk planın Hazırlıklarım’da saklı.");
    }
    // Dosyayla açılış (30 Kasım 2026, canlı test: sohbetteki "Bu Dosyadan Ders Yolu Oluştur" kartı, Belgelerim): yalnız
    // bu dosyayı içeren taslak sürdürülür. Önceden yarım kalmış başka bir kurulum açılıyor, yeni dosya hiç görünmüyordu.
    const forThisFile = (draft: ExamWizardDraft | null | undefined) =>
      !initialDocumentId || Boolean(draft?.materials.some((item) => item.id === initialDocumentId));
    const stored = readExamWizardDraft(Date.now(), draftOwner);
    const local = forThisFile(stored) ? startedDraft(stored) : null;

    if (draftTouched.current) return;
    if (local) {
      applyDraft(local);
    } else {
      if (pending) setStep("material");
      // Faz 9.1 (20 Kasım 2026): misafir ana sayfanın turunda sınav gününü seçtiyse (bu sekmenin tur kaydı) ve taslak
      // yoksa tarih adımı bugün + o gün ile açılır. Sunucudaki taslak gelirse onun tarihi geçerli (aşağıda).
      const tourDays = readTourProgress()?.days;
      // T-1 D8 (10 Aralık 2026): mobil ilk açılışta sınav aralığını seçen öğrencinin kurulumu o aralıkla açılır.
      const leadDays = tourDays ?? firstRunExamLeadDays(readFirstRunAnswers());
      if (leadDays) setExamDate(isoOf(addDays(leadDays)));
    }

    // Başka cihazda bırakılan kurulum (18 Ekim 2026): sunucudaki kopya yeniyse onu aç.
    // Buradaki boş tarayıcı kopyası kıyasa girmez; girerse dolu sunucu kopyasını yener.
    let cancelled = false;
    void fetchExamWizardDraft(globalThis.fetch, Date.now(), draftOwner).then((remote) => {
      if (cancelled || draftTouched.current || draftResetAt.current || draftOwner !== currentDraftOwner() ||
          !startedDraft(remote) || !forThisFile(remote)) return;
      if (pickNewerDraft(startedDraft(readExamWizardDraft()), remote) !== remote) return;
      if (pickNewerDraft(startedDraft(local), remote) !== remote) return;
      applyDraft(remote!);
      writeExamWizardDraft(remote!, draftOwner);
    });
    return () => {
      cancelled = true;
    };
  }, [applyDraft, initialDocumentId, draftOwner, pendingFiles, firstSetup]);

  useEffect(() => {
    if (!draftHydrated.current || !draftTouched.current || !draftOwner || draftOwner !== currentDraftOwner()) return;
    cancelDraftTimers();
    // Taslak yalnız ekrandaki "işleniyor" satırı için ilk dosyayı taşır; sürdürme bu cihazın kaydından.
    const pending = pendingFiles()[0];
    const payload: ExamWizardDraft = {
      v: 1,
      step: step as WizardDraftStep,
      subject,
      examDate,
      dailyMinutes,
      examTrack,
      examTime,
      examPlace,
      studyBand,
      examOccasion,
      curriculumRef: curriculumRef ?? undefined,
      acceptedGaps,
      target,
      language,
      modality: modalities[0] ?? "auto",
      modalities,
      familiarity,
      equalFocus,
      focusTopics,
      materials,
      failedMaterials,
      processing:
        pending
          ? {
              documentId: pending.documentId,
              fileName: pending.fileName,
              sizeBytes: pending.sizeBytes,
              startedAt: pending.startedAt,
            }
          : null,
      topicsDraft: topics.length
        ? {
            topics,
            units: topicUnits.length ? topicUnits : undefined,
            topicPages,
            topicFiles,
            topicWarnings,
            meta: topicMeta,
          }
        : undefined,
      title,
      orderEdited,
      updatedAt: new Date().toISOString(),
    };
    if (!startedDraft(payload)) return;
    pendingPush.current = payload;
    draftWriteTimer.current = window.setTimeout(() => {
      writeExamWizardDraft(payload, draftOwner);
      // Sunucu kopyası daha seyrek, çıkışta ise bekleyen son seçim hemen yazılır.
      draftPushTimer.current = window.setTimeout(() => {
        draftPushTimer.current = null;
        pendingPush.current = null;
        void pushExamWizardDraft(payload, globalThis.fetch, draftOwner);
      }, 1200);
    }, 300);
    return () => {
      if (draftWriteTimer.current) window.clearTimeout(draftWriteTimer.current);
    };
  }, [
    step,
    subject,
    examDate,
    dailyMinutes,
    draftOwner,
    cancelDraftTimers,
    pendingFiles,
    examTrack,
    examTime,
    examPlace,
    studyBand,
    examOccasion,
    curriculumRef,
    acceptedGaps,
    target,
    language,
    modalities,
    familiarity,
    equalFocus,
    focusTopics,
    materials,
    failedMaterials,
    topics,
    topicUnits,
    topicPages,
    topicFiles,
    topicWarnings,
    topicMeta,
    title,
    orderEdited,
    processDetail,
  ]);

  // Belgeler sayfasından gelen belgenin adı. Öğrencinin bütün belgeleri
  // eskiden burada seçilebilir listeydi; başka dersin belgesi bu yola
  // karışıyordu (3 Ekim 2026) — kıyas ürününde da yok.
  useEffect(() => {
    if (!initialDocumentId) return;
    void fetch("/api/documents")
      .then((res) => (res.ok ? res.json() : { documents: [] }))
      .then((data: { documents?: WizardMaterial[] }) => {
        const hit = (data.documents ?? []).find((doc) => doc.id === initialDocumentId);
        if (hit) {
          setMaterials((current) =>
            current.map((item) =>
              item.id === hit.id
                ? { ...item, fileName: hit.fileName, sizeBytes: hit.sizeBytes ?? null, pageCount: hit.pageCount ?? null }
                : item,
            ),
          );
        }
      })
      .catch(() => {});
  }, [initialDocumentId]);

  useEffect(() => {
    alive.current = true;
    const flush = () => {
      const last = startedDraft(pendingPush.current);
      cancelDraftTimers();
      if (last) {
        writeExamWizardDraft(last, draftOwner);
        void pushExamWizardDraft(last, globalThis.fetch, draftOwner);
      }
    };
    window.addEventListener("pagehide", flush);
    return () => {
      alive.current = false;
      window.removeEventListener("pagehide", flush);
      flush();
      if (planTimer.current) window.clearTimeout(planTimer.current);
      if (shapeTimer.current) window.clearTimeout(shapeTimer.current);
      if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
      if (readyTimer.current) window.clearTimeout(readyTimer.current);
    };
  }, [cancelDraftTimers, draftOwner]);

  // Taslaktan odak adımına dönülürse ve tek konu varsa doğrudan plan (29 Kasım 2026).
  useEffect(() => {
    if ("focus" === step && topics.length && !focusStepNeeded(topics.length)) setStep("plan");
  }, [step, topics.length]);

  const resumePendingRef = useRef(false);

  const progressStep =
    step === "building" || step === "shaping" ? "topics" : step;
  const stepIndex = Math.max(0, STEP_ORDER.indexOf(progressStep));

  function goBack() {
    if (planning) {
      if (planTimer.current) window.clearTimeout(planTimer.current);
      setPlanning(false);
      return;
    }
    if (step === "building" || step === "shaping") {
      if (shapeTimer.current) window.clearTimeout(shapeTimer.current);
      setStep("familiarity");
      return;
    }
    if ("plan" === step && !focusStepNeeded(topics.length)) {
      setStep("topics");
      return;
    }
    const index = STEP_ORDER.indexOf(step);
    if (index <= 0) return;
    setStep(STEP_ORDER[index - 1]);
  }

  /** Aşinalıktan sonra: harita hazırsa konular, sürüyorsa bekleme ekranı, yoksa (küme değiştiyse) şimdi çıkar. */
  function openTopics() {
    const key = documentIds.join(",");
    const run = intakeRef.current;
    if (run && run.key === key && run.state === "done") {
      setStep("shaping");
      if (shapeTimer.current) window.clearTimeout(shapeTimer.current);
      shapeTimer.current = window.setTimeout(() => {
        if (alive.current) setStep("topics");
      }, 700);
      return;
    }
    if (run && run.key === key && run.state === "running") {
      setStep("building");
      return;
    }
    void runIntake();
  }

  function openPlan() {
    setPlanning(true);
    if (planTimer.current) window.clearTimeout(planTimer.current);
    planTimer.current = window.setTimeout(() => {
      setPlanning(false);
      setStep("plan");
    }, 700);
  }

  // Yeniden denemede güncel dosya ve oturum bilgisi kullanılmalı.
  const retryProcess = useRef(processAndRemember);
  useEffect(() => { retryProcess.current = processAndRemember; });
  const runIntake = useCallback(
    async (options?: { background?: boolean }) => {
      const ids = materials.map((item) => item.id);
      const primary = ids[0];
      if (!primary) return;
      mappedIdsRef.current = ids;
      setCurriculumRef(null);
      const run = { key: ids.join(","), state: "running" as "running" | "done" | "failed" };
      intakeRef.current = run;
      setReadyFor(null);
      setIntakeAlert(null);
      setMapRetry(false);
      // Arkada başlayınca öğrenci dil / çalışma tarzı / aşinalık adımlarında kalır; bekleme ekranı yalnız beklerken.
      if (!options?.background) setStep("building");
      setBuildStage(-1);
      const ticker = setInterval(
        () => setBuildStage((s) => Math.min(s + 1, BUILD_STAGES.length - 1)),
        1400,
      );
      let intakeFailed = false;
      const examType = clampExamLabel(subject);
      const examDay = examDate.trim() || undefined;
      // ONE outline over every file of the course (silent retries, progress only).
      const buildCourseMap = () =>
        requestDocumentProcessing({
          documentId: primary,
          post: (body) =>
            // Started by the student, so a map that ran out of attempts starts fresh.
            postDocumentProcess({ ...body, courseDocumentIds: ids, examType, examDate: examDay, retryMap: true }),
          onProgress: (progress) => {
            const line = formatDocumentProcessProgress(progress);
            if (line) setProcessDetail(line);
          },
        });
      const probe = async () => {
        const response = await fetch("/api/learning/exam-prep/intake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            documentId: primary,
            documentIds: ids,
            probeOnly: true,
            examType,
            examDate: examDay,
          }),
        });
        return { res: response, payload: await response.json().catch(() => ({})) };
      };
      try {
        let course = await buildCourseMap();
        let { res, payload } = course.ok ? await probe() : { res: null, payload: {} };
        // A map was pending (old flat map, or a course outline still in its rounds):
        // outline again and read, a bounded number of times, without leaving this screen.
        for (
          let attempt = 0;
          attempt < COURSE_MAP_RETRIES && course.ok && res?.status === 409;
          attempt += 1
        ) {
          setProcessDetail("Konular birleştiriliyor…");
          await new Promise((resolve) => setTimeout(resolve, COURSE_MAP_RETRY_DELAY_MS));
          course = await buildCourseMap();
          if (course.ok) ({ res, payload } = await probe());
        }
        setProcessDetail(null);
        // Öğrenci bu sırada belge kümesini değiştirdiyse (geri dönüp dosya ekledi) yeni harita çıkıyor: bu sonucu yazma.
        if (intakeRef.current !== run) {
          intakeFailed = true;
          return;
        }
        if (!res) {
          intakeFailed = true;
          const processed = course.body;
          if (processed.canRetry === true) {
            setMapRetry(true);
            setStep("language");
            return;
          }
          if (course.status === 402 && isFreePageLimitError(processed)) {
            openPaywall(typeof processed.error === "string" ? processed.error : undefined);
          } else if (course.status === 402 && !isPhotoQuotaError(processed)) {
            openPaywall("Materyali işlemek için kullanım hakkın doldu.");
          } else {
            setIntakeAlert(messageFromProcessBody(processed));
          }
          setStep("material");
          return;
        }
        if (res.status === 409) {
          intakeFailed = true;
          setIntakeAlert(
            (payload.error as string | undefined) ??
              "Belgenin konuları hâlâ hazırlanıyor. Devam ediyoruz…",
          );
          setStep("material");
          for (const material of materialsRef.current) {
            void retryProcess.current({
              documentId: material.id,
              fileName: material.fileName,
              sizeBytes: material.sizeBytes,
            });
          }
          return;
        }
        if (res.status === 422) {
          intakeFailed = true;
          setIntakeAlert(
            (payload.error as string | undefined) ?? "Konu listesi bu materyal için uygun değil.",
          );
          setTopics([]);
          setTopicUnits([]);
          setTopicMeta([]);
          setStep("topics");
          return;
        }
        if (!res.ok) {
          intakeFailed = true;
          setIntakeAlert("Konular alınamadı. Tekrar dene.");
          setTopics([]);
          setStep("topics");
          return;
        }
        const found: string[] = payload?.draft?.topics ?? [];
        if (!found.length) {
          intakeFailed = true;
          setIntakeAlert("Materyalden konu çıkarılamadı. Başka bir dosya dene veya konuşarak kur.");
          setTopics([]);
          setTopicUnits([]);
          setTopicMeta([]);
          setStep("topics");
          return;
        }
        const units: TopicUnit[] = Array.isArray(payload?.draft?.units)
          ? payload.draft.units.flatMap((unit: unknown) => {
              if (!unit || typeof unit !== "object") return [];
              const row = unit as { title?: unknown; topicIndexes?: unknown };
              if (typeof row.title !== "string" || !Array.isArray(row.topicIndexes)) return [];
              return [
                {
                  title: row.title,
                  topicIndexes: row.topicIndexes.filter(
                    (index: unknown): index is number => typeof index === "number",
                  ),
                },
              ];
            })
          : [];
        setTopicUnits(units);
        setTopics(found);
        setTopicPages(payload?.draft?.topicPages ?? []);
        setTopicFiles(Array.isArray(payload?.draft?.topicFiles) ? payload.draft.topicFiles : []);
        setTopicWarnings(
          Array.isArray(payload?.draft?.topicWarnings) ? payload.draft.topicWarnings : [],
        );
        const counts: unknown[] = Array.isArray(payload?.draft?.topicSourceCounts)
          ? payload.draft.topicSourceCounts
          : [];
        const heavy: unknown[] = Array.isArray(payload?.draft?.topicHeavy)
          ? payload.draft.topicHeavy
          : [];
        const important: unknown[] = Array.isArray(payload?.draft?.topicImportant)
          ? payload.draft.topicImportant
          : [];
        const sections: unknown[] = Array.isArray(payload?.draft?.topicSections)
          ? payload.draft.topicSections
          : [];
        const descriptions: unknown[] = Array.isArray(payload?.draft?.topicDescriptions)
          ? payload.draft.topicDescriptions
          : [];
        const subtopicLists: unknown[] = Array.isArray(payload?.draft?.topicSubtopics)
          ? payload.draft.topicSubtopics
          : [];
        setTopicMeta(
          found.map((_, index) => ({
            sourceCount: typeof counts[index] === "number" ? counts[index] : 0,
            examHeavy: heavy[index] === true,
            important: important[index] === true && heavy[index] !== true,
            sections: Array.isArray(sections[index])
              ? sections[index].filter((item: unknown) => typeof item === "string")
              : [],
            description:
              typeof descriptions[index] === "string" && descriptions[index].trim()
                ? String(descriptions[index]).trim()
                : null,
            unitTitle: unitTitleForIndex(units, index),
            ...(Array.isArray(subtopicLists[index])
              ? { subtopics: unitSubtopicsToShow(found[index] ?? "", subtopicLists[index] as unknown[]) }
              : {}),
          })),
        );
        setExcludedTopics(
          Array.isArray(payload?.draft?.excluded)
            ? payload.draft.excluded.flatMap((item: unknown) => {
                if (!item || typeof item !== "object") return [];
                const row = item as { title?: unknown; reason?: unknown };
                if (typeof row.title !== "string" || typeof row.reason !== "string") return [];
                return [{ title: row.title, reason: row.reason }];
              })
            : [],
        );
        setMissingTopics(
          Array.isArray(payload?.draft?.missingTopics)
            ? payload.draft.missingTopics.flatMap((item: unknown) => {
                if (!item || typeof item !== "object") return [];
                const row = item as {
                  title?: unknown;
                  weightPercent?: unknown;
                  examHeavy?: unknown;
                };
                if (typeof row.title !== "string") return [];
                return [
                  {
                    title: row.title,
                    weightPercent: typeof row.weightPercent === "number" ? row.weightPercent : null,
                    examHeavy: row.examHeavy === true,
                  },
                ];
              })
            : [],
        );
        const suggested =
          typeof payload?.draft?.suggestedExamDate === "string"
            ? payload.draft.suggestedExamDate
            : null;
        setSuggestedExamDate(suggested);
        if (suggested) setExamDate((current) => current || suggested);
        setOrderEdited(false);
        setTitle(payload?.draft?.title || `${subject} sınav hazırlığı`);
      } catch {
        intakeFailed = true;
        if (run !== intakeRef.current || !alive.current) return;
        setIntakeAlert("Konular alınamadı. Tekrar dene.");
        setTopics([]);
        setStep("topics");
      } finally {
        clearInterval(ticker);
        run.state = intakeFailed ? "failed" : "done";
        if (!alive.current) return;
        if (intakeFailed) return;
        if (run === intakeRef.current) setReadyFor(run.key);
        setBuildStage(BUILD_STAGES.length);
        // Öğrenci henüz soruları cevaplıyorsa konular aşinalıktan sonra açılır (`openTopics`).
        if (stepRef.current !== "building") return;
        setStep("shaping");
        if (shapeTimer.current) window.clearTimeout(shapeTimer.current);
        shapeTimer.current = window.setTimeout(() => {
          if (alive.current) setStep("topics");
        }, 700);
      }
    },
    [materials, subject, examDate],
  );

  const documentKey = documentIds.join(",");

  useEffect(() => {
    if (step !== "subject") return;
    const input = wizardRef.current?.querySelector<HTMLInputElement>(".apw-search");
    if (!input) return;
    const viewport = window.visualViewport;
    let frame = 0;
    // The keyboard may move only the visual viewport, without a window resize.
    function reveal() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!input || document.activeElement !== input || window.innerWidth > 900) return;
        const form = input.form ?? input;
        const rect = form.getBoundingClientRect();
        const top = viewport?.offsetTop ?? 0;
        const bottom = top + (viewport?.height ?? window.innerHeight);
        const nav = document.querySelector(".cp-sor-bottomnav")?.getBoundingClientRect();
        const limit = nav?.height ? Math.min(bottom, nav.top) : bottom;
        if (rect.top < top + 12 || rect.bottom > limit - 12) {
          const target = rect.height + 24 <= limit - top ? form : input;
          target.scrollIntoView?.({ block: "center", behavior: "instant" });
        }
      });
    }
    input.addEventListener("focus", reveal);
    window.addEventListener("resize", reveal);
    viewport?.addEventListener("resize", reveal);
    return () => {
      cancelAnimationFrame(frame);
      input.removeEventListener("focus", reveal);
      window.removeEventListener("resize", reveal);
      viewport?.removeEventListener("resize", reveal);
    };
  }, [step]);

  useEffect(() => {
    // Listenin sonundaki bir dersten geçince yeni adım takvimin ortasında açılmasın.
    const wizard = wizardRef.current;
    if (stepRef.current !== step && wizard && wizard.getBoundingClientRect().top < 0) {
      wizard.scrollIntoView({ block: "start", behavior: "instant" });
    }
    stepRef.current = step;
  }, [step]);

  // Dil adımına girilince konu haritası arkada başlar: öğrenci dil, çalışma tarzı ve aşinalığı seçerken çıkar.
  useEffect(() => {
    if (step !== "language" || mapRetry || !documentKey) return;
    if (intakeRef.current?.key === documentKey) return;
    void runIntake({ background: true });
  }, [step, mapRetry, documentKey, runIntake]);

  function rememberMaterial(material: WizardMaterial) {
    touchDraft();
    // Ana belge bitti: harita henüz kurulmadıysa baş kopyası yerine belgenin tamamı kullanılır; kurulduysa baş
    // kopyası haritada kalır, ana belge bekleyen olarak hazırlığa eklenir (pendingUploadIds).
    const head = [...headOfRef.current.entries()].find(([, parent]) => parent === material.id)?.[0];
    if (head && !mappedIdsRef.current?.includes(head) && materialsRef.current.some((item) => item.id === head)) {
      setMaterials(materialsRef.current.map((item) => (item.id === head ? material : item)));
      return true;
    }
    const current = materialsRef.current;
    if (current.some((item) => item.id === material.id)) {
      setMaterials(current.map((item) => (item.id === material.id ? { ...item, ...material } : item)));
      return true;
    }
    // Belge sayısında ürün sınırı yok (31 Ekim 2026): sayfa, fotoğraf ve kredi hakkı sınırlar.
    setMaterials([...current, material]);
    return true;
  }

  async function processAndRemember(
    input: {
      documentId: string;
      fileName: string;
      sizeBytes: number | null;
    },
    /** Paralel toplu yüklemede dosya başına ilerleme satırı yazılmaz; "3/7 dosya hazır" satırı yeter. */
    options: { quiet?: boolean; onPages?: (done: number, total: number) => void; fastStart?: boolean } = {},
  ): Promise<PoolOutcome> {
    const quiet = options.quiet === true;
    if (draftOwner !== currentDraftOwner()) return false;
    if (draftOwner) writePendingDocProcess({
      owner: draftOwner,
      documentId: input.documentId,
      fileName: input.fileName,
      sizeBytes: input.sizeBytes,
      startedAt: new Date().toISOString(),
      surface: "exam-wizard",
    });
    if (!quiet) {
      setProcessDetail("Belge işleniyor…");
      setProcessPercent(4);
    }
    const processExamType = clampExamLabel(subject);
    const processExamDate = examDate.trim() || undefined;
    // Faz 2 (madde 5): seçilen sayfa aralığı. Aralık 1'den başlamıyorsa hızlı başlatma (baş kopyası) kapalı.
    const pageRange = pageRangeByDocRef.current.get(input.documentId) ?? null;
    // Taranan belgelerde baş kopyası eksik sayfaları gizler. Bütün seçili sayfaların sonucunu bekle.
    const fastStart = options.fastStart === true && !scannedDocs.current.has(input.documentId) && (!pageRange || pageRange.start === 1);
    const failedPages = new Set<number>();
    const result = await requestDocumentProcessing({
      documentId: input.documentId,
      post: (body) =>
        postDocumentProcess({
          ...body,
          examType: processExamType,
          examDate: processExamDate,
          // Extract now; the one course outline runs when topics are requested.
          deferMap: true,
          ...(fastStart ? { fastStart: true } : {}),
          ...(pageRange ? { pageRange } : {}),
        }),
      // Baş kopyası çıktı ve okuma pencere işçisine devredildi: yoklama burada biter.
      stopWhen: (progress) => progress.windowed === true,
      onProgress: (progress) => {
        if (Array.isArray(progress.failedPages)) for (const page of progress.failedPages) failedPages.add(page);
        takeHead(progress.head, input.documentId, Number(progress.pageCount) || null);
        if (options.onPages) {
          const total = Number(progress.pageCount);
          const next = Number(progress.nextPage);
          if (Number.isFinite(total) && total > 0 && Number.isFinite(next)) options.onPages(Math.max(0, next - 1), total);
        }
        if (quiet) return;
        const line = formatDocumentProcessProgress(progress);
        if (line) setProcessDetail(line);
        const ratio = processProgressRatio(progress);
        if (ratio != null) setProcessPercent(Math.round(ratio * 100));
      },
    });
    if (draftOwner !== currentDraftOwner()) return false;
    const processed = result.body;
    // Silent mid-flight retries — toast/retry UI only after exhaustion below.
    if (result.status === 402) {
      clearPendingDocProcess({ documentId: input.documentId });
      setProcessDetail(null);
      setProcessPercent(null);
      // Hak doldu: toplu yüklemede yeni dosya başlamaz ("stop"), süren dosyalar biter.
      if (isFreePageLimitError(processed)) {
        openPaywall(typeof processed.error === "string" ? processed.error : undefined);
        return "stop";
      }
      if (isPhotoQuotaError(processed)) {
        const description = materialLimitLine ?? undefined;
        toast.error(
          typeof processed.error === "string" ? processed.error : "Bu ayki fotoğraf hakkın doldu.",
          { description },
        );
        setProcessAlert(
          typeof processed.error === "string" ? processed.error : "Bu ayki fotoğraf hakkın doldu.",
        );
        return "stop";
      }
      openPaywall("Materyali işlemek için kullanım hakkın doldu.");
      return "stop";
    }
    if (!result.ok) {
      const code = typeof processed.code === "string" ? processed.code : "";
      const keepPending =
        result.status === 0 ||
        code === "processing_timeout" ||
        code === "retryable_exhausted" ||
        (result.status >= 500 && result.status < 600);
      const message = messageFromProcessBody(processed);
      // Exhaustion only: show retry screen, keep progress (pending doc).
      setProcessAlert(message);
      setProcessDetail(keepPending ? "İlerlemen duruyor — kaldığın yerden devam edebilirsin." : null);
      setProcessPercent(null);
      if (keepPending) {
        stalledRef.current.add(input.documentId);
        return false;
      }
      clearPendingDocProcess({ documentId: input.documentId });
      setFailedMaterials((current) => {
        const rest = current.filter((item) => item.documentId !== input.documentId);
        return [
          ...rest,
          {
            documentId: input.documentId,
            fileName: input.fileName,
            sizeBytes: input.sizeBytes,
            error: message,
          },
        ];
      });
      return false;
    }
    clearPendingDocProcess({ documentId: input.documentId });
    stalledRef.current.delete(input.documentId);
    setProcessAlert(null);
    setProcessDetail(null);
    setProcessPercent(null);
    if (result.status === 202 && processed.windowed === true) {
      windowedRef.current.add(input.documentId);
      return true;
    }
    setFailedMaterials((current) =>
      current.filter((item) => item.documentId !== input.documentId),
    );
    const reported = typeof processed.pageCount === "number" ? processed.pageCount : null;
    const pageCount = pageRange && reported != null ? Math.min(reported, pageRange.end - pageRange.start + 1) : reported;
    const lastPage = pageCount == null ? null : (pageRange?.start ?? 1) - 1 + pageCount;
    if (Array.isArray(processed.failedPages)) for (const page of processed.failedPages) failedPages.add(page);
    const issue = pageIssue([...failedPages], Math.min(lastPage ?? 0, pageRange?.end ?? Infinity), pageRange?.start);
    rememberMaterial({
      id: input.documentId,
      fileName: input.fileName,
      sizeBytes: input.sizeBytes,
      pageCount,
      issue,
    });
    // Toplu yüklemede dosya başına "hazır" bildirimi yok ("3/7 dosya hazır" satırı söylüyor); belgenin
    // kendi notu (ör. "ilk 5 sayfa işlendi") yine gösterilir.
    if (!quiet) {
      setReadyNote(typeof processed.notice === "string" && processed.notice.trim() ? processed.notice.trim() : "");
      if (readyTimer.current) window.clearTimeout(readyTimer.current);
      readyTimer.current = window.setTimeout(() => {
        if (alive.current) setReadyNote(null);
      }, 6000);
    }
    if (quiet && typeof processed.notice === "string" && processed.notice.trim()) {
      toast.message(`${input.fileName}: ${processed.notice.trim()}`);
    }
    return true;
  }

  useEffect(() => {
    const pending = pendingFiles();
    if (!pending.length || resumePendingRef.current) return;
    resumePendingRef.current = true;
    setUploading(true);
    // Sekme kapanınca yarım kalan dosyaların hepsi sürer (paralel toplu yükleme birden çok bırakabilir).
    const many = pending.length > 1;
    void runPool(pending, many ? PARALLEL_UPLOADS : 1, (entry) =>
      processAndRemember(
        { documentId: entry.documentId, fileName: entry.fileName, sizeBytes: entry.sizeBytes },
        { quiet: many },
      ),
    ).finally(() => {
      setUploading(false);
      resumePendingRef.current = false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount resume once
  }, []);

  /**
   * Büyük belgenin baş kopyası geldi (document-head.ts): harita henüz kurulmadıysa hemen materyal olur, öğrenci
   * "Hazır olanlarla devam et" ile ilerler. Harita kurulduysa yok sayılır: ana belge bekleyen olarak eklenir.
   */
  function takeHead(raw: unknown, parentId: string, totalPages: number | null) {
    if (!raw || typeof raw !== "object") return;
    const head = raw as { documentId?: unknown; fileName?: unknown; pageCount?: unknown };
    if (typeof head.documentId !== "string" || headOfRef.current.has(head.documentId)) return;
    headOfRef.current.set(head.documentId, parentId);
    if (mappedIdsRef.current) return;
    rememberMaterial({
      id: head.documentId,
      fileName: typeof head.fileName === "string" && head.fileName ? head.fileName : "Belge",
      sizeBytes: null,
      pageCount: typeof head.pageCount === "number" ? head.pageCount : null,
      ofPages: totalPages,
    });
  }

  /** Faz 2 (madde 5): belge başına seçilen sayfa aralığı ve bekleyen aralık sorusu (sırayla, birer birer). */
  const pageRangeByDocRef = useRef(new Map<string, PageRange>());
  const [rangeAsk, setRangeAsk] = useState<(PageRangeRequest & { resolve: (range: PageRange) => void }) | null>(null);
  const rangeQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  function askPageRange(request: PageRangeRequest): Promise<PageRange> {
    const next = rangeQueueRef.current.then(
      () => new Promise<PageRange>((resolve) => setRangeAsk({ ...request, resolve })),
    );
    rangeQueueRef.current = next.catch(() => undefined);
    return next;
  }

  /** Sunucunun sayfa/hak ön kontrolü (yalnız bilgi verir); ücretsiz sayfa hakkı dolduysa "stop". */
  async function preflightPdf(documentId: string, fileName?: string): Promise<PoolOutcome | null> {
    try {
      const preflightRes = await fetch("/api/documents/preflight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });
      const preflight = (await preflightRes.json().catch(() => ({}))) as {
        code?: string;
        pageCount?: number;
        freePages?: { total: number; remaining: number } | null;
        creditUse?: { percent: number; pagesAffordable: number | null } | null;
        fits?: boolean;
        scannedPages?: number;
        textPages?: number;
        scannedPagesNote?: string;
        quota?: { unlimited?: boolean; remaining?: number | null; tier?: string };
        error?: string;
        /** Merkezi Kredi (3 Aralık 2026): 150 sayfayı aşan belgede aralık uyarısı; kredi düşmedi. */
        warning?: string;
      };
      if (preflightRes.status === 402 && isFreePageLimitError(preflight)) {
        openPaywall(preflight.error);
        return "stop";
      }
      if (preflight.scannedPages) scannedDocs.current.add(documentId);
      if (typeof preflight.textPages === "number" || typeof preflight.scannedPages === "number") {
        setPageKinds((current) => ({
          ...current,
          [documentId]: { textPages: preflight.textPages ?? 0, photoPages: preflight.scannedPages ?? 0 },
        }));
      }
      const free = preflight.freePages;
      // Faz 2 (madde 5): belge sessizce kırpılmaz. Varsayılan aralığa sığmayan PDF'te öğrenci aralığı seçer; yükleme
      // cevabı bekler. Aralık sorulmadıysa ve hak yetmiyorsa eski bilgi satırı çıkar.
      const affordable = free?.remaining ?? preflight.creditUse?.pagesAffordable ?? null;
      if (typeof preflight.pageCount === "number" && shouldAskPageRange(preflight.pageCount, affordable)) {
        const range = await askPageRange({
          fileName: fileName ?? "Belge",
          total: preflight.pageCount,
          initial: defaultPageRange(preflight.pageCount, affordable),
          affordable,
        });
        pageRangeByDocRef.current.set(documentId, range);
      } else if (free && typeof preflight.pageCount === "number" && preflight.pageCount > free.remaining) {
        toast.message(freePageCapLine(preflight.pageCount, free.remaining));
      }
      // Merkezi Kredi (3 Aralık 2026): belge tek kesinti (sayfa kademesi). 150 sayfa sınırı ayrı uyarıyla söylenir.
      const use = preflight.creditUse;
      if (preflight.warning) {
        toast.message(preflight.warning);
      } else if (use?.pagesAffordable != null && typeof preflight.pageCount === "number") {
        toast.message(
          use.pagesAffordable > 0
            ? `Kalan hakkın bu belgenin ilk ${use.pagesAffordable} sayfasına yetiyor; kalanı için ek paket alabilirsin.`
            : "Bu belge için hakkın kalmadı; ek paket alabilir ya da dönem yenilenince yükleyebilirsin.",
        );
      } else if (use && use.percent >= 3) {
        toast.message(`Bu belge dönem hakkının yaklaşık %${use.percent}'ini kullanacak.`);
      }
      // Taranmış sayfa hakkı yetmese de belge reddedilmiyor (3 Ekim 2026):
      // metinli sayfalar işlenir, hakkı aşan resim sayfaları atlanır.
      if (preflightRes.ok && preflight.fits === false && !preflight.quota?.unlimited) {
        const remaining = preflight.quota?.remaining ?? 0;
        const scanned = preflight.scannedPages ?? 0;
        toast.message(
          `Bu PDF'in ${scanned} sayfası resim. Bu ay kalan taranmış sayfa hakkın: ${remaining}; hakkı aşan resim sayfaları okunmayacak, metinli sayfalar işlenecek.`,
        );
      }
    } catch {
      // Preflight is advisory — process path still enforces quota.
    }
    return null;
  }

  const isPdfFile = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  /** Toplu seçimde dosya başına "hazır" bildirimi ve ilerleme satırı yazılmaz; tek dosyada yazılır. */
  const quietUploadRef = useRef(true);

  /*
    Ortak yükleme motoru (31 Ekim 2026, use-universal-upload.ts): fotoğraf seti (ücretli hesapta ilk sayfalar ayrı
    parça), şeritler, dosya başına 3 yeniden deneme, ekranı uyanık tutma. Büyük PDF'te (fotoğraf seti parçası değilse)
    sunucu ilk sayfaların baş kopyasını hemen döndürür.
  */
  const upload = useUniversalDocumentUpload(
    { lanes: paidUploads ? PARALLEL_UPLOADS : 1, photoSet: true, fastStart: paidUploads },
    {
      validate: (file) => {
        if (!acceptedUpload(file)) return DOCUMENT_PICK_REJECTED;
        // 50 MB'tan büyük PDF motorda parçalarına bölündü (31 Ekim 2026); Word/sunu 50 MB'a kadar.
        return uploadSizeProblem(file);
      },
      onUploadStart: (item: PipelineItem) => {
        let settle: (id: string | null) => void = () => {};
        const flight = {
          documentId: null as string | null,
          uploaded: new Promise<string | null>((resolve) => {
            settle = resolve;
          }),
        };
        inFlightRef.current.set(item.file, flight);
        return (documentId) => {
          flight.documentId = documentId;
          settle(documentId);
          if (!documentId) inFlightRef.current.delete(item.file);
        };
      },
      process: async ({ documentId, item, onPages }) => {
        try {
          if (isPdfFile(item.file)) {
            const stop = await preflightPdf(documentId, item.file.name);
            if (stop) return stop;
          } else if (item.file.type.startsWith("image/")) {
            // Kamerayla çekilen fotoğraf: sayfa başına fotoğraf ücreti (Faz 4).
            setPageKinds((current) => ({ ...current, [documentId]: { textPages: 0, photoPages: 1 } }));
          }
          return await processAndRemember(
            { documentId, fileName: item.file.name, sizeBytes: item.file.size },
            {
              quiet: quietUploadRef.current || Boolean(item.part),
              onPages,
              // Büyük tek PDF'te baş kopyası; fotoğraf seti zaten istemcide bölündü. Bölünmüş kitapta yalnız ilk parça
              // (sonraki parçalar bekleyen olarak pencere pencere eklenir).
              fastStart: paidUploads && !item.part && isPdfFile(item.file) && !isPdfSplitTail(item.file),
            },
          );
        } finally {
          inFlightRef.current.delete(item.file);
        }
      },
    },
    // Bulanık / karanlık fotoğraf sorusu (Paket J3 #13): `PhotoQualityPrompt` materyal adımında çizilir.
    { photoQuality: true },
  );

  // Tarama anı cevap bekleyen bir soruyu örtmez ve materyal adımı dışında oynamaz: fotoğraf sorusu gelince ya da adım
  // değişince an hemen biter.
  const endScan = scan.end;
  useEffect(() => {
    if (upload.photoQuality || step !== "material") endScan();
  }, [upload.photoQuality, step, endScan]);

  async function takeFiles(list: FileList | File[] | undefined, repair?: WizardMaterial) {
    // Belge sayısında ürün sınırı yok (31 Ekim 2026): seçilen her dosya alınır; hak dolunca durulur.
    const picked = list ? [...list] : [];
    if (!picked.length) return;
    if (repair?.issue && (picked.length !== repair.issue.pages.length || picked.some(file => !file.type.startsWith("image/")))) {
      toast.error(`Lütfen sırayla ${repair.issue.pages.length} sayfa fotoğrafı seç.`);
      return;
    }
    setUploading(true);
    const pdfs = picked.filter(isPdfFile);
    for (const pdf of pdfs) pendingPdfs.current.add(pdf);
    try {
      // Onarımda her fotoğraf seçilen sayfa sırasına karşılık gelir.
      const batch = repair?.issue || picked.length === 1 ? picked : await uniqueSelection(picked);
      if (picked.length > batch.length) toast.info("Aynı dosyanın kopyaları bir kez yüklenir.");
      const existing = new Set(materialsRef.current.map((material) => material.id));
      quietUploadRef.current = batch.length > 1;
      setScanBatch({ files: fileFindings(batch), before: [...existing] });
      scan.play();
      // Aynı adlı bir başka yükleme, eksik sayfaların yerini alamaz.
      const repairIds = new Set<string>();
      const result = await upload.run(batch, repair?.issue ? { onDocument: id => repairIds.add(id) } : undefined);
      // Seçim sırası: fotoğraf seti seçimdeki ilk fotoğrafın yerinde (kursun ilk belgesi sırayla belirlenir).
      setMaterials((current) => inSelectionOrder(current, existing, result.order));
      if (repair?.issue) {
        const current = materialsRef.current;
        const source = current.find(m => m.id === repair.id);
        const replacements = current.filter(m => !existing.has(m.id) && repairIds.has(m.id)).map(m => m.id);
        const updated = { ...repair, issue: { ...repair.issue, replacements } };
        if (source && gapKey(source) === gapKey(repair) && !result.stopped && !result.failed.length &&
            replacements.length === result.succeeded && !needsRepair(updated, current)) {
          // Asıl PDF saklanır. Okunamayan satırlar içerik oluşturmaz, ek fotoğraflar ayrı kaynak olur.
          setMaterials(current.flatMap(m => m.id !== repair.id ? [m] : updated.issue.readable ? [updated] : []));
          toast.success("Eksik sayfalar eklendi.");
        } else {
          // Başarısız ekler, sonradan "76 sayfayla başla" seçilirse plana karışmasın.
          // Yalnız bu denemenin seçimini kaldır. Kütüphaneden belge silme.
          setMaterials(current.filter(m => !replacements.includes(m.id)));
          scan.end();
          if (!result.stopped && !result.failed.length) {
            toast.error("Yeni sayfaların tamamı okunamadı. Fotoğrafları kontrol edip yeniden seç.");
          }
        }
      }
      // Tek bildirim: yüklenemeyen dosyalar (okunamayanlar "Tekrar dene" listesinde ayrıca durur).
      if (batch.length === 1 && result.failed.length) toast.error(result.firstError ?? "Bağlantı hatası.");
      else if (result.failed.length) toast.error(batchUploadFailedLine(result.failed));
      // Yüklenemeyen dosya varsa an hemen biter: bildirim ve bugünkü satırlar seçilen dosyaları "taranıyor" gösteremez.
      if (result.failed.length) scan.end();
    } finally {
      for (const pdf of pdfs) pendingPdfs.current.delete(pdf);
      setUploading(false);
    }
  }

  /*
    Telefondan gelen dosyalar (31 Ekim 2026: QR kodu artık çok dosya alır). Pencere açık kalır; her dosya geldiği
    anda sıraya girer ve toplu yüklemeyle aynı şerit sayısıyla işlenir. Sayaç seçilen dosyalarınkiyle aynı satırda.
  */
  const phoneLimiter = useRef<ReturnType<typeof createLimiter> | null>(null);
  const phoneBatch = useRef({ total: 0, done: 0, finished: 0, failed: [] as string[] });

  function takePhoneDocument(remote: { documentId: string; fileName: string }) {
    phoneLimiter.current ??= createLimiter(paidUploads ? PARALLEL_UPLOADS : 1);
    const run = phoneLimiter.current;
    const batch = phoneBatch.current;
    batch.total += 1;
    setUploading(true);
    setFileProgress({ done: batch.done, total: batch.total, current: null });
    const flightKey = `phone:${remote.documentId}`;
    if (/\.pdf$/i.test(remote.fileName)) pendingPdfs.current.add(flightKey);
    inFlightRef.current.set(flightKey, { documentId: remote.documentId, uploaded: Promise.resolve(remote.documentId) });
    void run(() =>
      processAndRemember({ documentId: remote.documentId, fileName: remote.fileName, sizeBytes: null }, { quiet: true }),
    )
      .then((outcome) => {
        if (outcome === true) batch.done += 1;
        else batch.failed.push(remote.fileName);
      })
      .catch(() => batch.failed.push(remote.fileName))
      .finally(() => {
        inFlightRef.current.delete(flightKey);
        pendingPdfs.current.delete(flightKey);
        batch.finished += 1;
        setFileProgress({ done: batch.done, total: batch.total, current: null });
        if (batch.finished < batch.total) return;
        if (batch.failed.length) toast.error(batchUploadFailedLine(batch.failed));
        phoneBatch.current = { total: 0, done: 0, finished: 0, failed: [] };
        setUploading(false);
        setFileProgress(null);
      });
  }

  /**
   * Hızlı başlatma: kurulum haritanın belgeleriyle; o anda yolda olan ya da sonradan biten belgeler hazırlığa bekleyen
   * olarak bağlanır. Yüklemesi süren dosyanın kimliği gelene kadar kısa süre beklenir (okuması beklenmez).
   */
  async function pendingUploadIds(mapped: readonly string[]): Promise<string[]> {
    const waiting = [...inFlightRef.current.values()].filter((flight) => !flight.documentId);
    if (waiting.length) {
      setStartNote(WIZARD_COPY.waitingUploads);
      await Promise.race([
        Promise.all(waiting.map((flight) => flight.uploaded)),
        new Promise((resolve) => setTimeout(resolve, UPLOAD_SETTLE_MS)),
      ]);
      setStartNote(null);
    }
    const known = new Set(mapped);
    const failedIds = new Set(failedMaterials.map((item) => item.documentId));
    const ids = [
      ...materialsRef.current.map((material) => material.id),
      ...[...inFlightRef.current.values()].map((flight) => flight.documentId),
      ...stalledRef.current,
      ...windowedRef.current,
    ].filter((id): id is string => typeof id === "string" && !known.has(id) && !failedIds.has(id) && !headOfRef.current.has(id));
    return [...new Set(ids)];
  }

  /** Resmî programdan anında konu haritası: materyal okunmaz, model çağrılmaz; doğrudan konu adımı. */
  function takeOfficialCurriculum(pick: OfficialCurriculumPick) {
    const { map, program, ref } = pick;
    setImportPanel("none");
    intakeRef.current = null;
    setCurriculumRef(ref);
    setTopics(map.topics);
    setTopicUnits(map.units);
    setTopicPages([]);
    setTopicFiles([]);
    setTopicWarnings([]);
    setTopicMeta(
      map.topics.map((_, index) => {
        const quota = map.quotaByTopic[index] ?? 0;
        const outcomes = map.topicCodes[index]?.length ?? 0;
        return {
          sourceCount: 0,
          examHeavy: false,
          important: false,
          sections: [],
          description: [
            outcomes ? `${outcomes} kazanım` : "",
            quota ? `resmî tabloda ${quota} soru${map.averaged ? " (ortalama)" : ""}` : "",
          ]
            .filter(Boolean)
            .join(" · ") || null,
          unitTitle: unitTitleForIndex(map.units, index),
        };
      }),
    );
    setExcludedTopics([]);
    setMissingTopics([]);
    setOrderEdited(true);
    setIntakeAlert(null);
    setFocusTopics([]);
    setEqualFocus(true);
    mappedIdsRef.current = null;
    setReadyFor(null);
    setTitle(cutAtWord(pick.title || `${program.label} sınav hazırlığı`, 120));
    setStep(pick.previewPlan ? "plan" : "topics");
  }

  async function startPlan() {
    if (!examDate || !topics.length || startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    let leaving = false;
    try {
      const mappedIds = mappedIdsRef.current?.length ? mappedIdsRef.current : documentIds;
      const pendingDocumentIds = await pendingUploadIds(mappedIds);
      // Önizlemeyle ilerlenebilir. Tarama sonucu gelmeden eksik bir kaynağı plana bağlama.
      if (!alive.current || draftOwner !== currentDraftOwner()) return;
      if (rangeAsk || upload.photoQuality || unconfirmedGaps(materialsRef.current, acceptedGaps).length) {
        setMaterialNotes(null);
        setImportPanel("none");
        setStep("material");
        return;
      }
      if (pendingPdfs.current.size || resumePendingRef.current || pendingFiles().some(file => /\.pdf$/i.test(file.fileName))) {
        if (pendingFiles().some(file => stalledRef.current.has(file.documentId))) {
          setStep("material");
          return;
        }
        toast.message("Kalan belgeler okunuyor. Sayfaları kontrol edince planı başlatabilirsin.");
        return;
      }
      const res = await fetch("/api/learning/exam-prep/create", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(draftOwner ? { [DRAFT_OWNER_HEADER]: draftOwner } : {}) },
        body: JSON.stringify({
          title: cutAtWord(title.trim() || `${subject} sınav hazırlığı`, 120) || clampText(title.trim(), 120),
          examType: clampExamLabel(subject) ?? "Serbest",
          topics,
          examDate,
          targetScore: target,
          dailyMinutes,
          documentId: mappedIds[0],
          documentIds: mappedIds,
          ...(pendingDocumentIds.length ? { pendingDocumentIds } : {}),
          topicOrderManual: orderEdited,
          hardTopics: equalFocus ? [] : focusTopics,
          familiarity,
          learningPreferences: {
            style: modalityStyle(modalities),
            modality: modalities[0] ?? "auto",
            modalities,
            language,
            ...(examTrack ? { examTrack } : {}),
            ...(!gradeLevel && studyBand ? { studyBand } : {}),
            ...(!gradeLevel ? { examOccasion } : {}),
            ...(parseExamTime(examTime) ? { examTime: parseExamTime(examTime) } : {}),
            ...(parseExamPlace(examPlace) ? { examPlace: parseExamPlace(examPlace) } : {}),
            ...(curriculumRef ? { curriculum: curriculumRef } : {}),
          },
        }),
      });
      if (res.status === 402) {
        const body = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
        openPaywall(body.code === FREE_PREP_LIMIT_CODE ? FREE_PREP_LIMIT_MESSAGE : body.error);
        return;
      }
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(payload.error ?? "Plan kurulamadı.");
        return;
      }
      // Başarılı kurulumda gecikmiş yerel kayıt veya uzak yanıt taslağı geri getirmesin.
      draftResetAt.current = Date.now();
      draftHydrated.current = false;
      cancelDraftTimers();
      void dropExamWizardDraft(globalThis.fetch, draftOwner);
      // Bekleyen belgeler artık hazırlığın (hazırlık sayfası okutup ekler): sihirbazın yarım kalan kaydı silinir,
      // yoksa bir sonraki kurulum onları kendi materyali sanar.
      for (const id of pendingDocumentIds) clearPendingDocProcess({ documentId: id });
      if (typeof payload.prepId === "string") {
        setFocusPrepCookieClient(payload.prepId);
      }
      /*
        Tek tıkla yola (29 Kasım 2026): ilk tıklamada "Kuruluyor…" deyip aynı ekranda kalıyordu. `push` sonrası hemen
        `refresh` bulunduğumuz sayfayı yeniden çiziyordu ve `finally` düğmeyi hemen eski hâline döndürüyordu (ikinci
        tıklama ikinci hazırlığı kurabiliyordu). Şimdi: yalnız `push`; düğme sayfa değişene kadar "Kuruluyor…" ve
        kapalı kalır; yol 4 sn içinde açılmadıysa tam sayfa geçişi.
      */
      const href = `/deneme-sinavlari/${payload.prepId}`;
      leaving = true;
      router.push(href);
      if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
      leaveTimer.current = window.setTimeout(() => {
        if (alive.current) window.location.assign(href);
      }, START_NAVIGATION_FALLBACK_MS);
    } catch {
      toast.error("Bağlantı hatası.");
    } finally {
      if (!leaving) {
        startingRef.current = false;
        setStarting(false);
      }
      setStartNote(null);
    }
  }

  const subjectMatches = useMemo(() => {
    const q = subjectQuery.trim().toLocaleLowerCase("tr");
    const pool = [...new Set([...recentSubjects, ...COMMON_SUBJECTS])];
    if (!q) return pool;
    return pool.filter((s) => s.toLocaleLowerCase("tr").includes(q));
  }, [subjectQuery, recentSubjects]);
  const recentMatches = recentSubjects.filter((s) => subjectMatches.includes(s));
  const commonMatches = COMMON_SUBJECTS.filter((s) => subjectMatches.includes(s));

  const removeFailedMaterial = useCallback((failed: { documentId: string }) => {
    void fetch(`/api/documents/${failed.documentId}`, { method: "DELETE" })
      .then(async (res) => {
        if (!res.ok) {
          toast.error("Kaldırılamadı.");
          return;
        }
        setFailedMaterials((current) =>
          current.filter((item) => item.documentId !== failed.documentId),
        );
        clearPendingDocProcess({ documentId: failed.documentId });
      })
      .catch(() => toast.error("Bağlantı hatası."));
  }, []);

  /**
   * Tarama anından sonra çekirdeğin altındaki bulgu: bu seçimden okunup hazır olan dosya ve bilinen sayfa sayısı
   * ("3 dosya · 48 sayfa"). Yalnız elimizdeki değerler; hazır dosya yoksa hiçbir şey yazılmaz.
   */
  const scanReadout: ScanFinding | null = (() => {
    if (!scanBatch) return null;
    const ready = materials.filter((material) => !scanBatch.before.includes(material.id));
    if (!ready.length) return null;
    const pages = ready.reduce((sum, material) => sum + (material.ofPages ?? material.pageCount ?? 0), 0);
    const files = `${ready.length} dosya`;
    return { id: "readout", kind: "done", text: pages > 0 ? `${files} · ${pages === 1 ? "1 sayfa" : `${pages} sayfa`}` : files };
  })();

  /** Faz 4 önizleme şeridi: yalnız sayfa sayısı bilinen belgelerden; ücretli hesapta (ücretsizde belge kredisiz). */
  const uploadStrip = (() => {
    if (!paidUploads) return null;
    const docs = materials
      .map((material) => pageKinds[material.id] ?? (material.pageCount ? { textPages: material.ofPages ?? material.pageCount, photoPages: 0 } : null))
      .filter((item): item is UploadPageKinds => Boolean(item));
    return docs.length ? uploadPreviewLine(docs) : null;
  })();

  const showProcessingPanel =
    uploading ||
    Boolean(processDetail) ||
    Boolean(processAlert) ||
    failedMaterials.length > 0;

  const gaps = unconfirmedGaps(materials, acceptedGaps);
  const repair = gaps[0];
  const showPlanPrice = curriculumRef && !documentIds.length && !repair && !rangeAsk && !upload.photoQuality;
  const planShortcut = !repair && !planning && !!examDate && offerPlan(step, readyFor, documentKey, topics.length, mapRetry);
  const schoolLevel = levelForExamLabel(subject);
  const schoolSuggestion = !examTrack && !materials.length &&
    (schoolLevel?.startsWith("sinif-") || (!schoolLevel && /^([1-9]|1[0-2])(?:\D|$)/.test(gradeLevel ?? "")));
  const busy = planning || step === "building" || step === "shaping";
  const answered = (at: Step) => stepIndex > STEP_ORDER.indexOf(at);
  const trackLabel = EXAM_TRACKS.find((t) => t.id === examTrack)?.label ?? null;
  const setupHref = officialSetupHrefForTrack(examTrack, profileGoal);
  const daysToExam = examDate ? daysBetweenIso(isoOf(new Date()), examDate) : null;
  const ticketRows: TicketRow[] = [
    { key: "exam", label: "Sınav", value: trackLabel, step: "subject" },
    { key: "subject", label: "Ders", value: subject.trim() || null, step: "subject" },
    {
      key: "date",
      label: "Tarih",
      value: answered("date") && examDate ? longLabel(examDate) : null,
      detail: daysToExam != null && daysToExam > 0 ? `${daysToExam} gün kaldı` : null,
      step: "date",
    },
    { key: "daily", label: "Her gün", value: answered("date") ? `${dailyMinutes} dk` : null, step: "date" },
    { key: "target", label: "Hedef", value: answered("target") ? `%${target}` : null, step: "target" },
    {
      key: "material",
      label: "Materyal",
      value: curriculumRef ? "Resmî müfredat" : materials.length ? `${materials.length} dosya` : null,
      step: "material",
    },
    {
      key: "level",
      label: "Düzey",
      value: answered("familiarity") ? FAMILIARITY_OPTIONS.find((o) => o.id === familiarity)?.title ?? null : null,
      step: "familiarity",
    },
    {
      key: "topics",
      label: "Konular",
      value: topics.length && answered("topics") ? `${topics.length} konu` : null,
      step: "topics",
    },
  ];

  /** Hazırlığın kartındaki satırdan o adıma dönüş (yalnız geçilmiş adımlar; hazırlanıyor ekranlarında yok). */
  function jumpTo(next: string) {
    if (busy) return;
    const at = STEP_ORDER.indexOf(next as Step);
    if (at < 0 || at >= stepIndex) return;
    setStep(next as Step);
  }

  return (
    <div {...studioScreen(27)} className="apw" ref={wizardRef}
      onChangeCapture={touchDraft} onClickCapture={touchDraft} onDropCapture={touchDraft}>
      <WizardHeader
        order={STEP_ORDER}
        current={planning ? "plan" : progressStep}
        onBack={stepIndex > 0 && !busy ? goBack : undefined}
      />
      <div className="apw-main">

      {planShortcut ? (
        <div className="apw-card" data-testid="intake-ready">
          <p role="status" className="apw-card-title">Planın hazır</p>
          <p className="apw-card-hint">Günde {dailyMinutes} dk · Diğer tercihlerini sonra tamamlayabilirsin.</p>
          <button className="apw-cta" type="button" onClick={() => setStep("plan")}>Planı gör</button>
        </div>
      ) : null}

      {draftResumeBanner ? (
        <div className="apw-draft-resume" role="status">
          <span>{confirmReset ? "Seçimlerin silinsin mi?" : "Kaldığın yerden devam ediyorsun."}</span>
          {confirmReset ? (
            <>
              <button
                type="button"
                className="apw-ghost"
                onClick={() => {
                  setConfirmReset(false);
                  resetWizard();
                }}
              >
                Evet, baştan başla
              </button>
              <button type="button" className="apw-ghost" onClick={() => setConfirmReset(false)}>
                Vazgeç
              </button>
            </>
          ) : (
            <button type="button" className="apw-ghost" onClick={() => setConfirmReset(true)}>
              Baştan başla
            </button>
          )}
        </div>
      ) : null}

      {showProcessingPanel ? (
        <WizardProcessingPanel
          // Tarama anı sürerken ilerleme satırı ve çubuğu bekler (an en çok 2,2 sn); uyarılar ve hatalar beklemez.
          processDetail={scan.playing ? null : processDetail}
          processAlert={processAlert}
          processPercent={scan.playing ? null : processPercent}
          failedMaterials={failedMaterials}
          uploading={uploading}
          onDismissAlert={() => setProcessAlert(null)}
          onContinue={(failed) => {
            setUploading(true);
            void processAndRemember(failed).finally(() => setUploading(false));
          }}
          onRetry={(failed) => {
            setUploading(true);
            void processAndRemember(failed).finally(() => setUploading(false));
          }}
          onRemove={removeFailedMaterial}
        />
      ) : null}

      {/* Ana sayfada (kayıttan önce) bırakılan dosya kaybolmadı: materyal adımına kadar tek satırla hatırlatılır. */}
      {step === "subject" || step === "date" || step === "target" ? <GuestDocumentOffer variant="hint" /> : null}

      {step === "subject" ? (
        <section className="apw-step">
          {/* Telefonda sınav seçimi açılır. Ders araması ve öneri kutuları aynı adımda kalır. */}
          <span aria-hidden="true" className="v2-gem v2-gem-5 exam-orbit" />
          <h1>Hangi sınava, hangi derse?</h1>
          <TeacherSay>Birlikte hazırlanalım. Önce sınavını ve dersini söyle; planı adım adım birlikte kuracağız.</TeacherSay>
          <div className="apw-track-picker" onKeyDown={e => {
            if (e.key === "Escape" && tracksOpen) {
              e.preventDefault();
              setTracksOpen(false);
              trackToggle.current?.focus();
            }
          }}>
            <p className="apw-sublabel">Sınav türü</p>
            <button type="button" className="apw-track-toggle apw-quick-btn" ref={trackToggle}
              aria-label={trackLabel ? "Sınav türünü değiştir, " + trackLabel : "Sınav türünü seç"}
              aria-controls={tracksId} aria-expanded={tracksOpen} onClick={() => setTracksOpen(open => !open)}>
              {trackLabel ?? "Sınav seç"}
              <ChevronRight size={18} aria-hidden />
            </button>
            <div className="apw-quick apw-tracks" id={tracksId} role="group" aria-label="Sınav türü">
              {EXAM_TRACKS.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  className={examTrack === track.id ? "apw-quick-btn apw-quick-btn--on" : "apw-quick-btn"}
                  aria-pressed={examTrack === track.id}
                  onClick={() => {
                    setExamTrack(track.id);
                    if (tracksOpen) {
                      setTracksOpen(false);
                      trackToggle.current?.focus();
                    }
                  }}
                >
                  {track.label}
                </button>
              ))}
            </div>
          </div>
          {setupHref ? (
            <a
              className="apw-official-entry"
              data-testid="official-setup-entry"
              href={setupHref}
            >
              <span className="apw-official-entry-icon" aria-hidden>
                <BookOpen className="h-5 w-5" />
              </span>
              <span className="apw-official-entry-text">
                <strong>Dosyam yok — resmî müfredattan seç</strong>
                <span>
                  {EXAM_TRACKS.find((t) => t.id === examTrack)?.label} dersleri ve konuları hazır; belge yüklemeden başla.
                </span>
              </span>
              <ChevronRight className="apw-official-entry-go h-5 w-5" aria-hidden />
            </a>
          ) : null}
          <form className="apw-subject-form" onSubmit={e => {
            e.preventDefault();
            const query = subjectQuery.trim();
            if (query) pickSubject(subjectMatches.find(item => item.toLocaleLowerCase("tr") === query.toLocaleLowerCase("tr")) ?? query);
          }}>
            <label className="apw-sublabel" htmlFor={tracksId + "-subject"}>Ders</label>
            <input
              className="apw-search"
              id={tracksId + "-subject"}
              value={subjectQuery}
              onFocus={() => setTracksOpen(false)}
              onChange={(e) => setSubjectQuery(e.target.value)}
              placeholder="Ders ara ya da kendi dersini yaz"
              aria-label="Ders ara"
              enterKeyHint="next"
            />
            <button type="submit" className="apw-cta apw-subject-next" disabled={!subjectQuery.trim()}>
              Devam et <CtaArrow />
            </button>
          </form>
          {subjectQuery.trim() && !subjectMatches.includes(subjectQuery.trim()) ? (
            <button
              type="button"
              className="apw-add-own"
              onClick={() => {
                pickSubject(subjectQuery.trim());
              }}
            >
              <Plus className="h-4 w-4" aria-hidden />
              &ldquo;{subjectQuery.trim()}&rdquo; dersini ekle
            </button>
          ) : null}
          {/* Aramayla eşleşen yoksa başlık da durmaz (19 Ekim 2026: "Farmakoloji" yazınca iki boş başlık kalıyordu). */}
          {recentMatches.length ? (
            <>
              <h2 className="apw-group">Devam ettiklerin</h2>
              <div className="apw-grid">
                {recentMatches.map((item) => (
                  <SubjectTile key={item} name={item} onPick={() => pickSubject(item)} />
                ))}
              </div>
            </>
          ) : null}
          {commonMatches.length ? (
            <>
              <h2 className="apw-group">Dersler</h2>
              <div className="apw-grid">
                {commonMatches.map((item) => (
                  <SubjectTile key={item} name={item} onPick={() => pickSubject(item)} />
                ))}
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {step === "date" ? (
        <DateStep
          value={examDate}
          onPick={(iso) => setExamDate(iso)}
          onNext={() => setStep("target")}
          askLevel={!gradeLevel}
          studyBand={studyBand}
          onStudyBand={setStudyBand}
          examOccasion={examOccasion}
          onExamOccasion={setExamOccasion}
          dailyMinutes={dailyMinutes}
          onDailyMinutes={setDailyMinutes}
          examTime={examTime}
          onExamTime={setExamTime}
          examPlace={examPlace}
          onExamPlace={setExamPlace}
          examTrack={examTrack}
        />
      ) : null}

      {step === "target" ? (
        <section className="apw-step">
          <h1>Hedefin ne?</h1>
          <TeacherSay>Sınavda kaç alırsan mutlu olursun? Planı bu hedefe göre sıkılaştırırım; sonradan değiştirebilirsin.</TeacherSay>
          <div className="apw-target">
            <span className="apw-target-value">%{target}</span>
            <input
              type="range"
              min={50}
              max={100}
              step={5}
              value={target}
              style={{ ["--apw-range" as string]: `${((target - 50) / 50) * 100}%` }}
              onChange={(e) => setTarget(Number(e.target.value))}
              aria-label="Hedef ustalık yüzdesi"
            />
            <div className="apw-target-scale" role="group" aria-label="Hazır hedefler">
              {[50, 60, 70, 80, 90, 100].map((mark) => (
                <button
                  key={mark}
                  type="button"
                  className={target === mark ? "apw-target-mark apw-target-mark--on" : "apw-target-mark"}
                  aria-pressed={target === mark}
                  onClick={() => setTarget(mark)}
                >
                  %{mark}
                </button>
              ))}
            </div>
            <p className={`apw-target-hint apw-target-hint--${targetPlanHint(target).mode}`} role="status">
              {targetPlanHint(target).badge}
            </p>
          </div>
          <button
            type="button"
            className="apw-cta"
            onClick={() => {
              if (schoolSuggestion) setImportPanel("curriculum");
              setStep("material");
            }}
          >
            {WIZARD_COPY.continue}
          </button>
        </section>
      ) : null}

      {step === "material" ? (
        // Panel açıkken devam düğmesi yapışkan değil (29 Kasım 2026): panelin kendi düğmesinin ("Belge olarak ekle")
        // üstüne biniyordu; düğme panellerin altında akışta durur.
        <section className="apw-step" data-panel-open={importPanel !== "none" ? "true" : undefined}>
          <h1>Çalışma materyalini ekle</h1>
          {importPanel === "curriculum" ? (
            <OfficialCurriculumPanel
              suggestScope={!!schoolSuggestion}
              gradeLevel={gradeLevel}
              // 1 Kasım 2026: sınav türü çipi `examTrack`'e yazar, `subject` ders adıdır ("Matematik").
              // Önceden ders adı sınav türü sanılıyordu; profil sınıfı (10. sınıf) kazanıyordu.
              examLabel={EXAM_TRACKS.find((t) => t.id === examTrack)?.label ?? subject}
              subject={subject}
              onClose={() => setImportPanel("none")}
              onPick={takeOfficialCurriculum}
              onChatFallback={(pick) => onUseChat({ subject: pick.subject, examDate, target, prompt: pick.prompt })}
            />
          ) : null}
          <TeacherSay>
            Ders notunu, slaytını ya da defterinin fotoğrafını ver; konuları senin materyalinden çıkarayım.
            {subject ? <> Yalnızca <strong>{subject}</strong> materyali ekle.</> : null}
          </TeacherSay>
          {/* Konu çıkarma bu ekrana geri düşürdüyse nedeni burada da görünsün;
              eskiden yalnız konular adımında çiziliyordu ve öğrenci açıklamasız
              materyal ekranına dönüyordu (18 Ekim 2026). */}
          {intakeAlert ? (
            <div
              className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-50"
              role="alert"
            >
              <p>{intakeAlert}</p>
              <button
                type="button"
                className="mt-2 text-xs underline underline-offset-2"
                onClick={() => setIntakeAlert(null)}
              >
                Kapat
              </button>
            </div>
          ) : null}

          {/* Misafirken ana sayfaya bırakılan dosya (Faz 5 §1.3): tarayıcıda bekliyor; bu adıma gelince kendiliğinden,
              bildiğimiz yükleme yoluyla eklenir (hak, sayfa sınırı ve okuma her dosyayla aynı). */}
          <GuestDocumentOffer variant="offer" auto disabled={uploading} onTake={(files) => takeFiles(files)} />

          <div
            className={dragOver ? "apw-drop apw-drop--over" : "apw-drop"}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void takeFiles(e.dataTransfer.files);
            }}
          >
            {/* Sayfa tepsisi (20 Kasım 2026): fotoğraflar yüklenmeden önce burada bekler; tarama anı sürerken gizli. */}
            {trayPending && !scan.playing ? (
              <PhotoPageTray
                tray={tray}
                busy={uploading}
                onAddPage={() => cameraRef.current?.click()}
                onUpload={(files) => void takeFiles(files)}
              />
            ) : (
              <>
                {/* Tarama çekirdeği (C1, 13 Kasım 2026): dosya gelince bir an oynar; durağan hâlde hareket yok. */}
                <ScanCore playing={scan.playing} />
                {scan.playing && scanBatch ? (
                  <ScanFindings items={scanBatch.files} />
                ) : (
                  <>
                    {/* Dokunmatik ekranda sürükle-bırak yok (2 Kasım 2026); başlık cihaza göre. */}
                    <p className="apw-drop-title">
                      <span className="apw-only-desktop">Dosyanı buraya bırak</span>
                      <span className="apw-only-touch">Dosya seç</span>
                    </p>
                    <p className="apw-drop-hint">{DOCUMENT_UPLOAD_HINT}</p>
                  </>
                )}
              </>
            )}
            <PhotoQualityPrompt request={upload.photoQuality} onAnswer={upload.answerPhotoQuality} />
            <PdfPageRangePrompt
              request={rangeAsk}
              onConfirm={(range) => {
                const pending = rangeAsk;
                setRangeAsk(null);
                pending?.resolve(range);
              }}
            />
            {/* An bitince (ya da atlanınca) bugünkü ilerleme satırları ve bu seçimin okunan dosya / sayfa sayısı. */}
            {scan.playing ? null : (
              <>
                {upload.photoProgress ? (
                  <p className="apw-drop-hint" role="status" aria-live="polite">
                    {photoSetProgressLine(upload.photoProgress)}
                  </p>
                ) : null}
                {upload.fileProgress && upload.fileProgress.total > 1 ? (
                  <p className="apw-drop-hint" role="status" aria-live="polite">
                    {fileProgressLine(upload.fileProgress.done, upload.fileProgress.total, readingNow(upload.fileProgress.reading))}
                  </p>
                ) : null}
                {fileProgress && fileProgress.total > 0 ? (
                  <p className="apw-drop-hint" role="status" aria-live="polite">
                    {fileProgressLine(fileProgress.done, fileProgress.total, fileProgress.current)}
                  </p>
                ) : null}
                {scanReadout ? <ScanFindings items={[scanReadout]} /> : null}
                {materialLimitLine ? (
                  <p className="apw-drop-hint">{materialLimitLine}</p>
                ) : null}
                <p className="apw-drop-hint">
                  Sekmeyi kapatırsan geri geldiğinde kaldığı yerden devam eder.
                </p>
              </>
            )}
            {trayPending ? null : (
              <div className="apw-drop-picks">
                <button
                  type="button"
                  className="apw-drop-pick apw-drop-pick--main"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  {uploading ? "Yükleniyor…" : "Dosya seç"}
                </button>
                {/* Telefonda defter sayfasını doğrudan çek: her çekim tepsiye bir sayfa ekler. */}
                <button
                  type="button"
                  className="apw-drop-pick apw-drop-pick--camera cx-camera-pick"
                  onClick={() => cameraRef.current?.click()}
                >
                  {TRAY_COPY.camera}
                </button>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              multiple
              className="hidden"
              accept={DOCUMENT_UPLOAD_ACCEPT}
              onChange={(e) => {
                const picked = e.target.files ? [...e.target.files] : [];
                e.target.value = "";
                // Yalnız fotoğraf seçildiyse önce tepsi (sıra, silme, bir sayfa daha); belge varsa hemen yüklenir.
                if (photoOnlySelection(picked)) tray.add(picked);
                else void takeFiles(picked);
              }}
            />
          </div>
          {/* Kamera girişi bölgenin dışında: bölgede tek dosya girişi kalsın (sürükle-bırak ve seçici aynı giriş). */}
          <CameraCaptureInput ref={cameraRef} onFiles={tray.add} />

          {materials.length ? (
            <ul className="apw-materials">
              {materials.map((material) => {
                const detail = material.ofPages
                  ? headMaterialLine(material.pageCount ?? 0, material.ofPages)
                  : materialDetailLine(material);
                return (
                  <li key={material.id} className="apw-doc-chip">
                    <FileText className="h-4 w-4 shrink-0" aria-hidden />
                    <span className="apw-doc-main">
                      <strong>{material.fileName}</strong>
                      {detail ? <small>{detail}</small> : null}
                    </span>
                    <Check className="h-4 w-4 shrink-0" aria-hidden />
                    <button
                      type="button"
                      aria-label="Materyali kaldır"
                      onClick={() =>
                        setMaterials((current) => current.filter((item) => item.id !== material.id))
                      }
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {uploadStrip ? (
            <p className="apw-upload-strip" role="status">
              {uploadStrip}
            </p>
          ) : null}

          <p className="apw-or">Ya da</p>
          <div className="apw-file-actions">
            {materials.length ? (
              <button
                type="button"
                className="apw-drop-pick"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                {WIZARD_COPY.addMore}
              </button>
            ) : null}
            <button
              type="button"
              className="apw-drop-pick"
              disabled={uploading}
              aria-expanded={importPanel === "phone"}
              onClick={() => togglePanel("phone")}
            >
              <Smartphone className="h-4 w-4" aria-hidden />
              {WIZARD_COPY.uploadFromPhone}
            </button>
            {/* Genişlik (29 Ekim 2026): dosyası olmayan öğrenci de materyal ekler. */}
            <button
              type="button"
              className="apw-drop-pick"
              disabled={uploading}
              aria-expanded={importPanel === "paste"}
              onClick={() => togglePanel("paste")}
            >
              <ClipboardPaste className="h-4 w-4" aria-hidden />
              {WIZARD_COPY.pasteText}
            </button>
            <button
              type="button"
              className="apw-drop-pick"
              disabled={uploading}
              aria-expanded={importPanel === "url"}
              onClick={() => togglePanel("url")}
            >
              <Link2 className="h-4 w-4" aria-hidden />
              {WIZARD_COPY.addUrl}
            </button>
          </div>

          {importPanel === "phone" ? (
            <PhoneUploadPanel
              onClose={() => setImportPanel("none")}
              onReady={(remote) => takePhoneDocument(remote)}
            />
          ) : null}
          {importPanel === "paste" ? (
            <PasteTextPanel onClose={() => setImportPanel("none")} onFile={(file) => void takeFiles([file])} />
          ) : null}
          {importPanel === "url" ? (
            <UrlImportPanel
              onClose={() => setImportPanel("none")}
              onReady={(remote) =>
                void processAndRemember({ documentId: remote.documentId, fileName: remote.fileName, sizeBytes: remote.sizeBytes })
              }
            />
          ) : null}
          {materialNotes && [...materialNotes.versions.flatMap((note) => [note.currentId, note.olderId]), ...materialNotes.unrelated.map((note) => note.documentId)].every((id) => documentIds.includes(id)) ? (
            <MaterialNotesCard
              notes={materialNotes}
              nameOf={(id) => materials.find((item) => item.id === id)?.fileName ?? "Belge"}
              onApply={applyMaterialNotes}
            />
          ) : (
            <>
              {/* Hızlı başlatma (31 Ekim 2026): okunmuş materyal varken kalanı beklemeden ilerlenir; kalan sayfalar
                  hazırlığa bekleyen olarak bağlanır ve hazırlık sayfasında arkada eklenir. */}
              {/* Kendiliğinden ilerleme yok (29 Kasım 2026, canlı test): öğrenci birden çok dosya yükleyebilsin, hazır
                  olunca kendisi "Devam et"e bassın. */}
              {uploading && documentIds.length ? (
                <p className="apw-drop-hint" role="note">{WIZARD_COPY.continueEarlyHint}</p>
              ) : null}
              {readyNote !== null ? (
                <p className="apw-ready-note" role="status" data-testid="material-ready">
                  <Check className="h-4 w-4" aria-hidden />
                  <span>
                    {MATERIAL_READY}
                    {readyNote ? <span className="apw-ready-note-detail"> {readyNote}</span> : null}
                  </span>
                </p>
              ) : null}
              {/* Tek devam düğmesi (2 Kasım 2026): müfredat paneli açıkken kendi "Bu konularla devam et"i var;
                  belge yokken altta ikinci, devre dışı bir "Devam et" gösterilmez. Tepside yüklenmemiş sayfa varken
                  ekranın tek ana düğmesi tepsinin "Sayfaları yükle"si (20 Kasım 2026). */}
              {(importPanel === "curriculum" && !documentIds.length) || trayPending ? null : repair?.issue ? (
                <div className="apw-card" data-testid="unreadable-pages">
                  <h2 className="apw-card-title">{repair.fileName}</h2>
                  <p className="apw-card-hint" role="status">
                    Okunamayan sayfalar · {repair.issue.pages.join(", ")}
                  </p>
                  <p className="apw-card-hint">Bu sayfalar plana katılmaz. İstersen sırayla yalnız bu sayfaların fotoğraflarını ekle.</p>
                  {repair.issue.readable > 0 ? (
                    <button type="button" className="apw-cta" disabled={checkingMaterials || uploading} onClick={() => {
                      setAcceptedGaps(current => [...current, gapKey(repair)]);
                      if (gaps.length === 1) void continueFromMaterial();
                    }}>
                      {repair.issue.readable} sayfayla {gaps.length > 1 ? "devam et" : "başla"}
                    </button>
                  ) : null}
                  <RepairPhotoPicker
                    key={gapKey(repair)}
                    pages={repair.issue.pages}
                    busy={checkingMaterials || uploading}
                    onUpload={files => void takeFiles(files, repair)}
                  />
                </div>
              ) : (
              <button
                type="button"
                className="apw-cta"
                disabled={!documentIds.length || checkingMaterials}
                onClick={() => void continueFromMaterial()}
              >
                {checkingMaterials
                  ? "Belgeler karşılaştırılıyor…"
                  : uploading
                    ? WIZARD_COPY.continueEarly
                    : WIZARD_COPY.continue}
              </button>
              )}
            </>
          )}
          <button
            type="button"
            className="apw-drop-pick apw-curriculum-pick"
            aria-expanded={importPanel === "curriculum"}
            onClick={() => togglePanel("curriculum")}
          >
            <span className="apw-official-entry-icon" aria-hidden>
              <BookOpen className="h-5 w-5" />
            </span>
            <span className="apw-official-entry-text">
              <strong>{WIZARD_COPY.pickCurriculum}</strong>
              <span>Konular resmî programdan gelir; belge gerekmez.</span>
            </span>
            <ChevronRight className="apw-official-entry-go h-5 w-5" aria-hidden />
          </button>
          {/* Tek "belgem yok" seçeneği (2 Kasım 2026): resmî müfredat paneli; listede olmayan ders için panelin
              içindeki "Sohbetle kur" bağlantısı konudan çalışmaya götürür. */}
        </section>
      ) : null}

      {step === "language" ? (
        <section className="apw-step">
          <h1>{WIZARD_COPY.languageTitle}</h1>
          <TeacherSay>Dersler, sorular ve podcast bu dilde hazırlanır. Materyalin başka dilde olsa da olur.</TeacherSay>
          <div className="apw-lang">
            {(
              [
                { id: "tr", label: "Türkçe" },
                { id: "en", label: "İngilizce" },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                className={
                  language === option.id ? "apw-tile apw-tile--on" : "apw-tile"
                }
                aria-pressed={language === option.id}
                onClick={() => setLanguage(option.id)}
              >
                <b>{option.id === "tr" ? "TR" : "EN"}</b>
                {option.label}
              </button>
            ))}
          </div>
          {mapRetry ? (
            <p className="apw-lead" role="status">
              Konuları hazırlamak için bir kez daha deneyelim.
            </p>
          ) : null}
          <button
            type="button"
            className={planShortcut ? "apw-ghost" : "apw-cta"}
            onClick={() => (mapRetry ? void runIntake() : setStep("modality"))}
            disabled={!documentIds.length}
          >
            {mapRetry ? "Tekrar dene" : WIZARD_COPY.continue}
          </button>
        </section>
      ) : null}

      {step === "building" ? (
        <section className="apw-step apw-step--center">
          <CortexLogoMotion size={84} mode="loop" className="apw-wait-mark" />
          <h1>{WIZARD_COPY.analyzing}</h1>
          <p className="apw-lead">{processDetail ?? "Konular materyalinin kapsamından çıkarılıyor."}</p>
          <ul className="apw-stages">
            {BUILD_STAGES.map((label, index) => (
              <li
                key={label}
                className={index < buildStage ? "is-done" : undefined}
              >
                <span className="apw-stage-dot" aria-hidden>
                  {index < buildStage ? <Check className="h-3 w-3" /> : null}
                </span>
                {label}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {step === "shaping" ? (
        <section className="apw-step apw-step--center">
          <CortexLogoMotion size={84} mode="loop" className="apw-wait-mark" />
          <h1>{WIZARD_COPY.shapingTitle}</h1>
          <p className="apw-lead">{WIZARD_COPY.shapingLead}</p>
        </section>
      ) : null}

      {planning ? (
        <section className="apw-step apw-step--center">
          <CortexLogoMotion size={84} mode="loop" className="apw-wait-mark" />
          <h1>{WIZARD_COPY.planningTitle}</h1>
          <p className="apw-lead">{WIZARD_COPY.planningLead}</p>
        </section>
      ) : null}

      {!planning && step === "topics" ? (
        <section className="apw-step">
          <h1>
            {topics.length ? "Konuları düzenle" : "Konuları birlikte yazalım"}
          </h1>
          <TeacherSay>{curriculumRef
            ? "Bu konular resmî müfredattan geliyor. Öğretmeninin belirlediği kapsama göre listeyi düzenleyebilirsin."
            : "Materyalinden bu konuları çıkardım. Yanlış olanı değiştir, eksik olanı ekle; yol bu sırayla kurulur."}</TeacherSay>
          {intakeAlert ? (
            <div
              className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-50"
              role="alert"
            >
              <p>{intakeAlert}</p>
              <button
                type="button"
                className="mt-2 text-xs underline underline-offset-2"
                onClick={() => setIntakeAlert(null)}
              >
                Kapat
              </button>
            </div>
          ) : null}
          {suggestedExamDate && suggestedExamDate !== examDate ? (
            <p className="apw-syllabus-date">
              Müfredatta sınav tarihi {formatSyllabusDate(suggestedExamDate)}.
              <button type="button" onClick={() => setExamDate(suggestedExamDate)}>
                {WIZARD_COPY.useSyllabusDate}
              </button>
            </p>
          ) : null}
          <TopicEditor
            topics={topics}
            topicPages={topicPages}
            topicFiles={topicFiles}
            topicWarnings={topicWarnings}
            topicMeta={topicMeta}
            topicUnits={topicUnits}
            excluded={excludedTopics}
            missing={missingTopics}
            documentIds={documentIds}
            onTopics={setTopics}
            onPages={setTopicPages}
            onFiles={setTopicFiles}
            onWarnings={setTopicWarnings}
            onMeta={setTopicMeta}
            onUnits={setTopicUnits}
            onMissing={setMissingTopics}
            onOrderEdited={() => setOrderEdited(true)}
            onRename={(from, to) =>
              setFocusTopics((prev) =>
                prev
                  .map((item) => (item === from ? to : item))
                  .filter((item) => item.trim().length > 0),
              )
            }
            onRemove={(title) =>
              setFocusTopics((prev) => prev.filter((item) => item !== title))
            }
          />
          <button
            type="button"
            className="apw-cta"
            disabled={!topics.length}
            onClick={() => (focusStepNeeded(topics.length) ? setStep("focus") : openPlan())}
          >
            {WIZARD_COPY.continue}
          </button>
        </section>
      ) : null}

      {!planning && step === "modality" ? (
        <section className="apw-step">
          <h1>{WIZARD_COPY.modalityTitle}</h1>
          <TeacherSay>{WIZARD_COPY.modalityLead}</TeacherSay>
          <label className="apw-card-hint apw-daily-minutes">
            Günlük süre{" "}
            <select value={dailyMinutes} onChange={event => setDailyMinutes(Number(event.target.value))}>
              {dailyMinuteChoices(dailyMinutes).map(value => <option key={value} value={value}>{value} dk</option>)}
            </select>
          </label>
          <div className="apw-choices" role="group" aria-label="Çalışma biçimi">
            {MODALITIES.map((option) => {
              const on = modalities.includes(option.id);
              return (
                <CheckRow
                  key={option.id}
                  on={on}
                  title={option.label}
                  blurb={option.blurb}
                  onToggle={() =>
                    setModalities((prev) =>
                      on ? prev.filter((item) => item !== option.id) : [...prev, option.id],
                    )
                  }
                />
              );
            })}
          </div>
          <button
            type="button"
            className={planShortcut ? "apw-ghost" : "apw-cta"}
            onClick={() => setStep("familiarity")}
          >
            {WIZARD_COPY.continue}
          </button>
        </section>
      ) : null}

      {!planning && step === "familiarity" ? (
        <section className="apw-step">
          <h1>{WIZARD_COPY.familiarityTitle}</h1>
          <TeacherSay>{WIZARD_COPY.familiarityLead}</TeacherSay>
          <div className="apw-choices apw-ladder" role="radiogroup" aria-label="Aşinalık">
            {FAMILIARITY_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={familiarity === option.id}
                className={familiarity === option.id ? "apw-choice apw-choice--on" : "apw-choice"}
                onClick={() => {
                  setFamiliarity(option.id);
                  openTopics();
                }}
              >
                <span className="apw-ladder-emoji" aria-hidden>
                  {option.emoji}
                </span>
                <span className="apw-ladder-title">{option.title}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {!planning && step === "focus" ? (
        <section className="apw-step">
          <h1>{WIZARD_COPY.focusTitle}</h1>
          <TeacherSay>{WIZARD_COPY.focusLead}</TeacherSay>
          {/* 29 Kasım 2026 (ürün sahibi): "Tüm konulara eşit odaklan" ile bir konu aynı anda işaretli görünmesin.
              Eşit odakta konu satırları işaretsiz; bir konu seçilince eşit odak kalkar. Hiçbiri ya da hepsi seçiliyse
              yine eşit odak. Tek konuda bu adım hiç açılmaz (`focusStepNeeded`). */}
          <div className="apw-choices" role="group" aria-label="Odak konular">
            <CheckRow
              on={equalFocus}
              title={WIZARD_COPY.equalFocus}
              onToggle={() => {
                setEqualFocus(true);
                setFocusTopics([]);
              }}
            />
            {topics.map((topic) => {
              const on = !equalFocus && focusTopics.includes(topic);
              return (
                <CheckRow
                  key={topic}
                  on={on}
                  title={topic}
                  onToggle={() => {
                    const current = equalFocus ? [] : focusTopics;
                    const next = current.includes(topic)
                      ? current.filter((item) => item !== topic)
                      : [...current, topic];
                    const equal = !next.length || next.length >= topics.length;
                    setEqualFocus(equal);
                    setFocusTopics(equal ? [] : next);
                  }}
                />
              );
            })}
          </div>
          <button type="button" className="apw-cta" onClick={openPlan}>
            {WIZARD_COPY.continue}
          </button>
        </section>
      ) : null}

      {!planning && step === "plan" ? (
        <section className="apw-step">
          <h1>{WIZARD_COPY.planReady}</h1>
          {/* "Konuları düzenle" ile aynı listeyi ikinci kez açmıyoruz (2 Kasım 2026): burada kısa özet. */}
          <TeacherSay>
            <span data-testid="plan-summary">
              {WIZARD_COPY.planSummary(topics.length)}
              {!equalFocus && focusTopics.length ? ` ${WIZARD_COPY.planFocus(focusTopics.length)}` : ""}
            </span>{" "}
            Hazırsan ilk dersi açalım.
          </TeacherSay>
          {/* Ne olacağı (8 Kasım 2026): sayılar zaten Hazırlığın kartında; burada düğmeden sonra olanlar, sırayla. */}
          <ol className="apw-next">
            <li>
              <strong>Yolun kurulur</strong>
              <span>{topics.length} konu ders, test ve tekrar adımlarına bölünür.</span>
            </li>
            <li>
              <strong>İlk dersin yazılmaya başlar</strong>
              <span>Sen yolu açarken arka planda hazırlanır.</span>
            </li>
            <li>
              <strong>Her gün sıradaki adım</strong>
              <span>
                Günde {dailyMinutes} dakika
                {daysToExam != null && daysToExam > 0 ? `; sınava ${daysToExam} gün var.` : "."}
              </span>
            </li>
          </ol>
          {!equalFocus && focusTopics.length ? (
            <div className="apw-chips">
              {focusTopics.map((title) => (
                <span key={title} className="apw-chip apw-chip--on">
                  {title}
                </span>
              ))}
            </div>
          ) : null}
          <button type="button" className="apw-link" onClick={() => setStep("topics")}>
            {WIZARD_COPY.editTopics}
          </button>
          {showPlanPrice && (
            <p className="apw-drop-hint" id={tracksId + "-plan-price"}>
              Belgesiz ders planı · {creditLabel(CREDIT_COSTS.roadmap_without_document)}
            </p>
          )}
          <button
            type="button"
            className="apw-cta"
            aria-describedby={showPlanPrice ? tracksId + "-plan-price" : undefined}
            disabled={starting || !topics.length}
            onClick={() => void startPlan()}
          >
            {starting ? WIZARD_COPY.creating : repair || rangeAsk || upload.photoQuality ? "Sayfaları kontrol et" : PREP_HOME_COPY.startLearning}
          </button>
          {startNote ? (
            <p className="apw-drop-hint" role="status" aria-live="polite">
              {startNote}
            </p>
          ) : null}
        </section>
      ) : null}

      </div>
      {/* Kart ana içerikten sonra: ekran okuyucu önce adımı okur; yerini CSS ızgarası belirler (telefonda üstte, masaüstünde sağda). */}
      <aside className="apw-side">
        <PrepTicket
          subject={subject.trim()}
          rows={ticketRows}
          order={STEP_ORDER}
          current={progressStep}
          onJump={busy ? undefined : jumpTo}
        />
      </aside>

      <CreditGate
        open={paywall}
        onOpenChange={setPaywall}
        message={paywallMessage}
        returnPath="/deneme-sinavlari/olustur"
      />
    </div>
  );
}

function TopicEditor({
  topics,
  topicPages,
  topicFiles,
  topicWarnings,
  topicMeta,
  topicUnits,
  excluded,
  missing,
  documentIds,
  onTopics,
  onPages,
  onFiles,
  onWarnings,
  onMeta,
  onUnits,
  onMissing,
  onOrderEdited,
  onRename,
  onRemove,
}: {
  topics: string[];
  topicPages: number[][];
  topicFiles: string[][];
  topicWarnings: string[];
  topicMeta: TopicMeta[];
  topicUnits: TopicUnit[];
  excluded: ExcludedNote[];
  missing: MissingTopic[];
  documentIds: string[];
  onTopics: (next: string[]) => void;
  onPages: (next: number[][]) => void;
  onFiles: (next: string[][]) => void;
  onWarnings: (next: string[]) => void;
  onMeta: (next: TopicMeta[]) => void;
  onUnits: (next: TopicUnit[]) => void;
  onMissing: (next: MissingTopic[]) => void;
  onOrderEdited: () => void;
  onRename: (from: string, to: string) => void;
  onRemove: (title: string) => void;
}) {
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const original = editIndex == null ? "" : topics[editIndex] ?? "";
  const changeDirty = draft.trim().length > 0 && draft.trim() !== original.trim();
  const addDirty = draft.trim().length > 0;

  function close() {
    setEditIndex(null);
    setAdding(false);
    setDraft("");
    setError(null);
    setChecking(false);
  }

  function duplicate(title: string, ignore: number | null) {
    const key = title.toLocaleLowerCase("tr");
    return topics.some(
      (item, index) => index !== ignore && item.toLocaleLowerCase("tr") === key,
    );
  }

  async function ground(title: string) {
    if (!documentIds.length) {
      return { ok: false as const, message: WIZARD_COPY.topicCheckFailed, pageNumbers: [] as number[] };
    }
    try {
      const res = await fetch("/api/learning/exam-prep/ground-topic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentIds, title }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false as const,
          message: (payload.error as string | undefined) ?? WIZARD_COPY.topicCheckFailed,
          pageNumbers: [] as number[],
        };
      }
      const pageNumbers = Array.isArray(payload.pageNumbers)
        ? payload.pageNumbers.filter((page: unknown) => typeof page === "number")
        : [];
      return { ok: true as const, message: "", pageNumbers };
    } catch {
      return { ok: false as const, message: WIZARD_COPY.topicCheckFailed, pageNumbers: [] as number[] };
    }
  }

  async function saveChange() {
    if (editIndex == null || !changeDirty || checking) return;
    const next = draft.trim();
    if (duplicate(next, editIndex)) {
      setError(WIZARD_COPY.topicDuplicate);
      return;
    }
    setChecking(true);
    setError(null);
    const result = await ground(next);
    setChecking(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onRename(original, next);
    onTopics(topics.map((item, index) => (index === editIndex ? next : item)));
    onPages(
      topicPages.map((pages, index) =>
        index === editIndex ? (result.pageNumbers.length ? result.pageNumbers : pages) : pages,
      ),
    );
    close();
  }

  async function saveAdd() {
    const title = draft.trim();
    if (!title || checking) return;
    if (duplicate(title, null)) {
      setError(WIZARD_COPY.topicDuplicate);
      return;
    }
    setChecking(true);
    setError(null);
    const result = await ground(title);
    setChecking(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const nextIndex = topics.length;
    onTopics([...topics, title]);
    onPages([...topicPages, result.pageNumbers]);
    onFiles([...topicFiles, []]);
    onWarnings([...topicWarnings, ""]);
    const lastUnitTitle =
      topicUnits.length > 0 ? topicUnits[topicUnits.length - 1]?.title ?? null : null;
    onMeta([...topicMeta, { ...EMPTY_META, unitTitle: lastUnitTitle }]);
    if (topicUnits.length) {
      onUnits(
        topicUnits.map((unit, unitIndex) =>
          unitIndex === topicUnits.length - 1
            ? { ...unit, topicIndexes: [...unit.topicIndexes, nextIndex] }
            : unit,
        ),
      );
    }
    onMissing(missing.filter((item) => item.title !== title));
    close();
  }

  async function addMissing(item: MissingTopic) {
    if (checking) return;
    if (duplicate(item.title, null)) {
      onMissing(missing.filter((row) => row.title !== item.title));
      return;
    }
    setChecking(true);
    const result = await ground(item.title);
    setChecking(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    onTopics([...topics, item.title]);
    onPages([...topicPages, result.pageNumbers]);
    onFiles([...topicFiles, []]);
    onWarnings([...topicWarnings, ""]);
    onMeta([
      ...topicMeta,
      { sourceCount: 0, examHeavy: item.examHeavy, important: false, sections: [] },
    ]);
    onMissing(missing.filter((row) => row.title !== item.title));
  }

  function removeAt(index: number) {
    const title = topics[index];
    if (!title) return;
    onRemove(title);
    onTopics(topics.filter((_, item) => item !== index));
    onPages(topicPages.filter((_, item) => item !== index));
    onFiles(topicFiles.filter((_, item) => item !== index));
    onWarnings(topicWarnings.filter((_, item) => item !== index));
    onMeta(topicMeta.filter((_, item) => item !== index));
    onUnits(dropUnitIndex(topicUnits, index));
  }

  function move(index: number, delta: number) {
    const next = index + delta;
    if (next < 0 || next >= topics.length) return;
    const reordered = [...topics];
    const [title] = reordered.splice(index, 1);
    reordered.splice(next, 0, title);
    const pages = [...topicPages];
    const [page] = pages.splice(index, 1);
    pages.splice(next, 0, page ?? []);
    const files = [...topicFiles];
    const [file] = files.splice(index, 1);
    files.splice(next, 0, file ?? []);
    const warnings = [...topicWarnings];
    const [warning] = warnings.splice(index, 1);
    warnings.splice(next, 0, warning ?? "");
    const meta = [...topicMeta];
    const [metaRow] = meta.splice(index, 1);
    meta.splice(next, 0, metaRow ?? { ...EMPTY_META });
    onTopics(reordered);
    onPages(pages);
    onFiles(files);
    onWarnings(warnings);
    onMeta(meta);
    onUnits(remapUnitIndexes(topicUnits, index, next));
    onOrderEdited();
  }

  const unitHeaders =
    topicUnits.length > 0
      ? topicUnits
      : topicMeta.some((meta) => meta.unitTitle)
        ? topicMeta.reduce<TopicUnit[]>((acc, meta, index) => {
            const title = meta.unitTitle?.trim();
            if (!title) return acc;
            const existing = acc.find((unit) => unit.title === title);
            if (existing) {
              existing.topicIndexes.push(index);
              return acc;
            }
            acc.push({ title, topicIndexes: [index] });
            return acc;
          }, [])
        : [];

  const listedIndexes = new Set(unitHeaders.flatMap((unit) => unit.topicIndexes));
  const orphanIndexes = topics.map((_, index) => index).filter((index) => !listedIndexes.has(index));

  const showHeavyBadge = examHeavyBadgeVisible(topics.map((_, index) => Boolean(topicMeta[index]?.examHeavy)));

  function renderTopicRow(index: number) {
    const topic = topics[index];
    const meta = topicMeta[index] ?? EMPTY_META;
    if (!topic) return null;
    const sources = topicSourcesChip(topicFiles[index]);
    return (
      <li key={`${index}-${topic}`}>
        <span className="apw-topic-field">
          <strong>{topic}</strong>
          {showHeavyBadge && meta.examHeavy ? <em className="apw-topic-heavy">{WIZARD_COPY.examHeavy}</em> : null}
          {sources ? (
            <em className="apw-topic-sources" title={sources.title}>
              {sources.label}
            </em>
          ) : null}
          {meta.important && !meta.examHeavy ? (
            <em className="apw-topic-important">{WIZARD_COPY.important}</em>
          ) : null}
          {meta.description ? (
            <em className="apw-topic-desc">{meta.description}</em>
          ) : null}
          {meta.subtopics?.length ? (
            <ul className="apw-topic-subtopics" aria-label={`${topic} ${WIZARD_COPY.subtopicsLabel}`}>
              {meta.subtopics.map((subtopic) => (
                <li key={subtopic}>{subtopic}</li>
              ))}
            </ul>
          ) : null}
          {topicWarnings[index] ? (
            <em className="apw-topic-warning">{topicWarnings[index]}</em>
          ) : null}
        </span>
        <span className="apw-topic-actions">
          <button
            type="button"
            className="apw-topic-edit"
            aria-label={WIZARD_COPY.moveUp}
            disabled={index === 0}
            onClick={() => move(index, -1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="apw-topic-edit"
            aria-label={WIZARD_COPY.moveDown}
            disabled={index === topics.length - 1}
            onClick={() => move(index, 1)}
          >
            ↓
          </button>
          <button
            type="button"
            className="apw-topic-edit"
            onClick={() => {
              setAdding(false);
              setError(null);
              setEditIndex(index);
              setDraft(topic);
            }}
          >
            {WIZARD_COPY.editTopic}
          </button>
          <button
            type="button"
            className="apw-topic-edit"
            aria-label={WIZARD_COPY.removeTopic}
            onClick={() => removeAt(index)}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </span>
      </li>
    );
  }

  return (
    <>
      {excluded.length ? (
        <ul className="apw-excluded">
          {excluded.map((note) => (
            <li key={note.title}>
              <strong>{note.title}</strong>
              <em className="apw-topic-warning">{note.reason}</em>
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="apw-topics">
        {unitHeaders.length
          ? listSegments(unitHeaders, orphanIndexes).map((segment) =>
              segment.kind === "topic" ? (
                renderTopicRow(segment.index)
              ) : redundantUnitHeader(
                  segment.unit.title,
                  segment.unit.topicIndexes.map((index) => topics[index] ?? ""),
                ) ? (
                renderTopicRow(segment.unit.topicIndexes[0]!)
              ) : (
                <li key={segment.unit.title} className="apw-topic-unit">
                  <h3 className="apw-group">{segment.unit.title}</h3>
                  <ul className="apw-topics">
                    {segment.unit.topicIndexes.map((index) => renderTopicRow(index))}
                  </ul>
                </li>
              ),
            )
          : topics.map((_, index) => renderTopicRow(index))}
      </ul>
      {missing.length ? (
        <ul className="apw-missing">
          {missing.map((item) => (
            <li key={item.title}>
              <span>
                <strong>{item.title}</strong>
                <em>{WIZARD_COPY.missingMaterial}</em>
                {item.examHeavy ? <em className="apw-topic-heavy">{WIZARD_COPY.examHeavy}</em> : null}
              </span>
              <button type="button" disabled={checking} onClick={() => void addMissing(item)}>
                {WIZARD_COPY.addMissing}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <button
        type="button"
        className="apw-topic-add-btn"
        onClick={() => {
          setEditIndex(null);
          setError(null);
          setAdding(true);
          setDraft("");
        }}
      >
        <Plus className="h-4 w-4" aria-hidden /> {WIZARD_COPY.addTopic}
      </button>

      {editIndex != null || adding ? (
        <div className="apw-modal-backdrop" role="presentation" onClick={close}>
          <div
            className="apw-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="apw-topic-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="apw-topic-dialog-title">
              {adding ? WIZARD_COPY.addTopic : WIZARD_COPY.editTopic}
            </h2>
            <input
              value={draft}
              aria-label={adding ? "Yeni konu" : "Konu adı"}
              autoFocus
              onChange={(event) => {
                setDraft(event.target.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") close();
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (adding) void saveAdd();
                else void saveChange();
              }}
            />
            {error ? (
              <p className="apw-modal-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="apw-modal-actions">
              <button type="button" className="apw-ghost" onClick={close}>
                {WIZARD_COPY.cancel}
              </button>
              <button
                type="button"
                className="apw-cta"
                disabled={checking || (adding ? !addDirty : !changeDirty)}
                onClick={() => void (adding ? saveAdd() : saveChange())}
              >
                {checking ? "Bakılıyor…" : WIZARD_COPY.save}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Hızlı seçenekler + ay takvimi. Referans üründeki gibi tarih ayrı bir adım. */
export function DateStep({
  value,
  onPick,
  onNext,
  askLevel,
  studyBand,
  onStudyBand,
  examOccasion,
  onExamOccasion,
  dailyMinutes,
  onDailyMinutes,
  examTime,
  onExamTime,
  examPlace,
  onExamPlace,
  examTrack = null,
}: {
  value: string;
  onPick: (iso: string) => void;
  onNext: () => void;
  askLevel: boolean;
  studyBand: (typeof STUDY_BANDS)[number]["id"] | null;
  onStudyBand: (id: (typeof STUDY_BANDS)[number]["id"]) => void;
  examOccasion: (typeof EXAM_OCCASIONS)[number]["id"];
  onExamOccasion: (id: (typeof EXAM_OCCASIONS)[number]["id"]) => void;
  dailyMinutes: number;
  onDailyMinutes: (minutes: number) => void;
  examTime: string;
  onExamTime: (time: string) => void;
  examPlace: string;
  onExamPlace: (place: string) => void;
  /** Seçilen sınav türü; resmî tarihler yalnız bu sınavınkiler gösterilir. */
  examTrack?: string | null;
}) {
  const [cursor, setCursor] = useState(() => {
    const base = value ? new Date(`${value}T12:00:00`) : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  const quick = [
    { label: "Yarın", days: 1 },
    { label: "3 gün sonra", days: 3 },
    { label: "1 hafta sonra", days: 7 },
    { label: "2 hafta sonra", days: 14 },
    { label: "1 ay sonra", days: DEFAULT_EXAM_LEAD_DAYS },
  ];

  const todayIso = isoOf(new Date());
  const officialExams = officialExamsForTrack(todayIso, examTrack, 8);
  const officialDays = new Set(officialExams.map((exam) => exam.date));
  const firstWeekday = (new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay() + 6) % 7;
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const daysLeft = value ? daysBetweenIso(todayIso, value) : null;
  const now = new Date();
  const atCurrentMonth = cursor.getFullYear() === now.getFullYear() && cursor.getMonth() === now.getMonth();

  function pickDate(iso: string) {
    onPick(iso);
    const at = new Date(`${iso}T12:00:00`);
    setCursor(new Date(at.getFullYear(), at.getMonth(), 1));
  }

  /*
    8 Kasım 2026 yeniden tasarım (ürün sahibi: "günlük çalışma süresiyle sınav tarihi birbirine karışmış; tarihi kendi
    seçebilmeli"). Önce tarih kartı: seçili tarih ve kalan gün, hızlı seçimler, her zaman açık takvim; resmî sınav
    tarihleri ayrı (sınav türü seçilmediyse kapalı başlar). Günlük süre ve saat/yer kendi kartlarında.
  */
  return (
    <section className="apw-step apw-when">
      <h1>Sınav ne zaman?</h1>
      <TeacherSay>Tarihi seç; planı kalan güne göre sıkıştırır ya da rahatlatırım. Her gün ne kadar vakit ayırabileceğini de söyle.</TeacherSay>

      {askLevel ? (
        <div className="apw-card">
          <h2 className="apw-card-title">Sınıf ve sınav türü</h2>
          <div className="apw-seg-wrap" role="group" aria-label="Sınıf veya seviye">
            {STUDY_BANDS.map((band) => (
              <button
                key={band.id}
                type="button"
                className={studyBand === band.id ? "apw-seg apw-seg--on" : "apw-seg"}
                aria-pressed={studyBand === band.id}
                onClick={() => onStudyBand(band.id)}
              >
                {band.label}
              </button>
            ))}
          </div>
          <div className="apw-seg-wrap" role="group" aria-label="Sınav türü">
            {EXAM_OCCASIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={examOccasion === item.id ? "apw-seg apw-seg--on" : "apw-seg"}
                aria-pressed={examOccasion === item.id}
                onClick={() => onExamOccasion(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="apw-card apw-date-card">
        <h2 className="apw-card-title">Sınav tarihi</h2>
        <div className="apw-date-summary" aria-live="polite" data-testid="exam-date-summary">
          {value ? (
            <>
              <span className="apw-date-tile" aria-hidden>
                <small>{MONTHS[Number(value.slice(5, 7)) - 1]}</small>
                <strong>{Number(value.slice(8, 10))}</strong>
              </span>
              <span className="apw-date-text">
                <strong>{fullLabel(value)}</strong>
                <span>
                  {daysLeft === null ? "" : daysLeft <= 0 ? "Bugün" : daysLeft === 1 ? "Yarın · 1 gün kaldı" : `${daysLeft} gün kaldı`}
                </span>
              </span>
            </>
          ) : (
            <span className="apw-date-text">
              <strong>Henüz tarih seçilmedi</strong>
              <span>Aşağıdan hızlı seç ya da takvimden gününe dokun.</span>
            </span>
          )}
        </div>

        <div className="apw-date-chips" role="group" aria-label="Hızlı tarih seçimi">
          {quick.map((option) => {
            const iso = isoOf(addDays(option.days));
            return (
              <button
                key={option.label}
                type="button"
                className={value === iso ? "apw-date-chip apw-date-chip--on" : "apw-date-chip"}
                aria-pressed={value === iso}
                onClick={() => pickDate(iso)}
              >
                <span>{option.label}</span>
                <small>{longLabel(iso)}</small>
              </button>
            );
          })}
        </div>

        <div className="apw-cal">
          <div className="apw-cal-head">
            <button
              type="button"
              aria-label="Önceki ay"
              className="inline-flex items-center justify-center"
              disabled={atCurrentMonth}
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            >
              <CtaArrow direction="prev" />
            </button>
            <strong>
              {MONTHS[cursor.getMonth()]} {cursor.getFullYear()}
            </strong>
            <button
              type="button"
              aria-label="Sonraki ay"
              className="inline-flex items-center justify-center"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            >
              <CtaArrow direction="next" />
            </button>
          </div>
          <div className="apw-cal-grid">
            {WEEKDAYS.map((day) => (
              <span key={day} className="apw-cal-dow">
                {day}
              </span>
            ))}
            {Array.from({ length: firstWeekday }).map((_, i) => (
              <span key={`pad-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const iso = isoOf(new Date(cursor.getFullYear(), cursor.getMonth(), i + 1));
              const disabled = iso <= todayIso;
              const classes = ["apw-cal-day"];
              if (value === iso) classes.push("apw-cal-day--on");
              if (iso === todayIso) classes.push("apw-cal-day--today");
              if (officialDays.has(iso)) classes.push("apw-cal-day--official");
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={disabled}
                  aria-pressed={value === iso}
                  // Ekran okuyucuya yalnızca "10" demek hangi ay/gün olduğunu
                  // gizliyordu; tam tarih okunsun.
                  aria-label={fullLabel(iso)}
                  className={classes.join(" ")}
                  onClick={() => onPick(iso)}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>

        {officialExams.length ? (
          <details className="apw-official-dates" open={Boolean(examTrack)}>
            <summary>
              <span>Resmî sınav tarihleri</span>
              <small>ÖSYM / MEB · takvimde noktalı</small>
            </summary>
            <div className="apw-official-date-list" role="group" aria-label="Resmî sınav tarihleri" data-testid="official-exam-dates">
              {officialExams.map((exam) => (
                <button
                  key={exam.id}
                  type="button"
                  className={value === exam.date ? "apw-official-date apw-official-date--on" : "apw-official-date"}
                  aria-pressed={value === exam.date}
                  title={exam.sourceUrl ? `Belge: ${exam.sourceUrl}` : undefined}
                  onClick={() => pickDate(exam.date)}
                >
                  <span>{exam.label}</span>
                  <small>{longLabel(exam.date)}</small>
                </button>
              ))}
            </div>
          </details>
        ) : null}
      </div>

      <div className="apw-card">
        <h2 className="apw-card-title">Günlük çalışma süresi</h2>
        <p className="apw-card-hint">Her gün ayırabileceğin süre; plan günlere bu süreye göre dağıtılır.</p>
        <div className="apw-seg-wrap apw-seg-wrap--even" role="group" aria-label="Günlük çalışma süresi">
          {dailyMinuteChoices(dailyMinutes).map((minutes) => (
            <button
              key={minutes}
              type="button"
              className={dailyMinutes === minutes ? "apw-seg apw-seg--on" : "apw-seg"}
              aria-pressed={dailyMinutes === minutes}
              onClick={() => onDailyMinutes(minutes)}
            >
              <strong>{minutes}</strong> dk
            </button>
          ))}
        </div>
      </div>

      <div className="apw-card">
        <h2 className="apw-card-title">
          Sınav saati ve yeri <small>(isteğe bağlı)</small>
        </h2>
        <div className="apw-exam-time">
          <label>
            <span>Saat</span>
            <input type="time" value={examTime} onChange={(e) => onExamTime(e.target.value)} aria-label="Sınav saati" />
          </label>
          <label>
            <span>Yer</span>
            <input
              type="text"
              value={examPlace}
              maxLength={EXAM_PLACE_MAX}
              placeholder="Örn. Amfi 2"
              onChange={(e) => onExamPlace(e.target.value)}
              aria-label="Sınav yeri"
            />
          </label>
        </div>
      </div>

      <button type="button" className="apw-cta" disabled={!value} onClick={onNext}>
        {WIZARD_COPY.continue}
      </button>
    </section>
  );
}

/** Ders kutusu: dersin simgesi kendi renginde, adı yanında (8 Kasım 2026). Renk yalnız simgede; seçim mavi kalır. */
function SubjectTile({ name, onPick }: { name: string; onPick: () => void }) {
  const look = subjectLook(name);
  const Icon = look.icon;
  return (
    <button
      type="button"
      className="apw-tile apw-subject-tile"
      style={{ ["--apw-subject" as string]: look.accent }}
      onClick={onPick}
    >
      <span className="apw-subject-icon" aria-hidden>
        <Icon className="h-[1.15rem] w-[1.15rem]" />
      </span>
      <span className="apw-subject-name">{name}</span>
      <ChevronRight className="apw-subject-go h-4 w-4" aria-hidden />
    </button>
  );
}

/** kıyas ürününün kurulumundaki onay kutulu satır: solda kutu, başlık ve altında kısa açıklama. */
function CheckRow({
  on,
  title,
  blurb,
  onToggle,
}: {
  on: boolean;
  title: string;
  blurb?: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      className={on ? "apw-choice apw-check apw-choice--on" : "apw-choice apw-check"}
      onClick={onToggle}
    >
      <span className="apw-check-box" aria-hidden="true">
        {on ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
      </span>
      <span className="apw-check-text">
        <span className="apw-check-title">{title}</span>
        {blurb ? <span className="apw-check-blurb">{blurb}</span> : null}
      </span>
    </button>
  );
}

function dailyMinuteChoices(current: number) {
  return DAILY_MINUTE_CHOICES.some(minutes => minutes === current)
    ? DAILY_MINUTE_CHOICES
    : [...DAILY_MINUTE_CHOICES, current].sort((a, b) => a - b);
}
