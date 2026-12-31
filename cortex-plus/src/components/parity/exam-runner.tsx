"use client";

import { MAX_SKETCHES, readSketches, type Sketches } from "@/lib/learning/mock-exam/sketch";
import { ExamPhotoAnswer } from "./exam-photo-answer";
import { LessonDictation } from "./lesson-dictation";
import { useExamDevice } from "./exam-device";
import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useMemo, useRef, useState } from "react";
import { sendMockTiming } from "@/lib/learning/mock-exam/client-timing";
import { followUp } from "@/lib/learning/response-evidence";
import { markProgressStale } from "@/lib/learning/progress-freshness";
import { useRouter } from "next/navigation";
import {
  Flag,
  LayoutGrid,
  Loader2,
  LogOut,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import { ScratchPad } from "@/components/parity/scratch-pad";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { cn } from "@/lib/utils";
import { possessiveAccusativeSuffix } from "@/lib/text/number-suffix";
import {
  ANSWER_SAVE_DEBOUNCE_MS,
  openAnswerHint,
  questionTypeChip,
  type MockQuestionType,
} from "@/lib/learning/mock-exam";
import {
  clearExamDraft,
  unsyncedExamAnswerIds,
  readChoiceHistory,
  type ChoiceHistory,
  markExamDraftSaved,
  readExamDraft,
  rememberExamDeadline,
  resolveExamResume,
  secondsUntil,
  writeExamDraft,
  type ExamAnswers,
  type ServerExamDraft,
} from "@/lib/learning/mock-exam/exam-draft";
import { fetchWithRetry, SAVE_RETRY_DELAYS_MS, SAVE_TIMEOUT_MS } from "@/lib/learning/retry-fetch";

export type RunnerQuestion = {
  id: string;
  text: string;
  options: string[];
  question_type: string;
  points?: number;
};

/** Tarayıcı deposu: gizli pencerede ya da engellenmiş site verisinde erişim fırlatabilir. */
function examDraftStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ParityExamRunner({
  examId,
  prepId,
  title,
  questions: source,
  sourcePositions,
  excludedCount = 0,
}: {
  examId: string;
  prepId: string;
  title: string;
  questions: RunnerQuestion[];
  /** Taslak imleci, aradan soru çıkarılsa da asıl listedeki konumu kullanır. */
  sourcePositions?: number[];
  excludedCount?: number;
}) {
  const router = useRouter();
  const questions = source.filter((q) => q.question_type !== "multi_mcq");
  const positions = sourcePositions ?? source.flatMap((q, i) => q.question_type === "multi_mcq" ? [] : [i]);
  const excluded = excludedCount + source.length - questions.length;
  const [index, setIndex] = useState(0);
  const [drawings, setDrawings] = useState<Sketches>({});
  const [answers, setAnswers] = useState<ExamAnswers>({});
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [uncertain, setUncertain] = useState<Set<string>>(new Set());
  const [flagChoices, setFlagChoices] = useState(false);
  const [blankMap, setBlankMap] = useState(false);
  const [reviewOrder, setReviewOrder] = useState<number[] | null>(null);
  const [waitingForNetwork, setWaitingForNetwork] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [untimed, setUntimed] = useState(false);
  const [feedback, setFeedback] = useState<{ id: string; value: string; message: string } | null>(null);
  const checkNumber = useRef(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [showFinish, setShowFinish] = useState(false);
  const [showExit, setShowExit] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [announced5, setAnnounced5] = useState(false);
  const [announced1, setAnnounced1] = useState(false);
  const [liveMsg, setLiveMsg] = useState("");
  /** Sınav notlandı: taslak silindi, sayfadan çıkış artık uyarılmaz. */
  const [finished, setFinished] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitting = useRef(false);
  const device = useExamDevice();
  /** Çözümün başladığı an: sayfanın açılışı ya da sunucunun kayıtlı başlangıcı (hangisi önceyse). */
  const startedAtRef = useRef<number>(Date.now());
  /**
   * Güncel durum senkron okunur (31 Ekim 2026): kayıt zamanlayıcısı ve gönderim eski bir çizimin
   * kapanışına takılıp bir önceki cevabı ya da soruyu göndermesin.
   */
  const drawingsRef = useRef<Sketches>({});
  const answersRef = useRef<ExamAnswers>({});
  const choiceHistory = useRef<ChoiceHistory>({});
  const flaggedRef = useRef<Set<string>>(new Set());
  const uncertainRef = useRef<Set<string>>(new Set());
  const announced2 = useRef(false);
  const endMs = useRef<number | null>(null);
  const indexRef = useRef(0);
  /** Sunucunun bitiş anı; taslağa yazılır, açılış isteği düşerse saat buradan sürer. */
  const deadlineRef = useRef<string | null>(null);
  // Normalde tek kayıt isteği. Son saniyelerde eski ağ isteğini beklemeyiz.
  // Sunucuda sıra numarası, istemcide istek kimliği geç yanıtları ayırır.
  const pendingSince = useRef<number | null>(null);
  const saveFlightRef = useRef<{ running: boolean; queued: boolean }>({ running: false, queued: false });

  const current = questions[index];
  const type = (current?.question_type || "mcq") as MockQuestionType;

  const answeredCount = useMemo(
    () =>
      Object.values(answers).filter((val) => {
        if (Array.isArray(val)) return val.length > 0;
        return typeof val === "string" && val.trim().length > 0;
      }).length,
    [answers],
  );

  // Bir soru hem boş hem işaretli olabilir. Tur başlayınca sıra sabit kalır,
  // cevap yazıldığı anda geçerli soru listeden düşmez.
  const toReview = questions.flatMap((q, i) =>
    flagged.has(q.id) || !String(answers[q.id] ?? "").trim() ? [i] : []);
  const reviewAt = reviewOrder?.indexOf(index) ?? -1;
  const previous = reviewAt >= 0 ? reviewOrder?.[reviewAt - 1] : index > 0 ? index - 1 : undefined;
  const next = reviewAt >= 0 ? reviewOrder?.[reviewAt + 1] : index + 1 < questions.length ? index + 1 : undefined;

  function clampIndex(value: number): number {
    return Math.min(Math.max(0, Math.floor(value)), Math.max(0, questions.length - 1));
  }

  function applyDraftState(nextAnswers: ExamAnswers, nextFlagged: string[], nextIndex: number, unsure: string[] = [], sketches: Sketches = {}, history: ChoiceHistory = {}) {
    // Eski denemede birden çok seçim veya artık gösterilmeyen bir soru olabilir.
    const active = new Set(questions.map((q) => q.id));
    const flags = new Set(nextFlagged.filter((id) => active.has(id)));
    const atOrAfter = positions.findIndex((position) => position >= nextIndex);
    const at = clampIndex(atOrAfter === -1 ? questions.length - 1 : atOrAfter);
    const restored: ExamAnswers = {};
    for (const q of questions) {
      const raw = nextAnswers[q.id];
      const value = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw;
      if (typeof value !== "string") continue;
      if (q.options.length && !q.options.includes(value)) continue;
      restored[q.id] = value;
    }
    drawingsRef.current = Object.fromEntries(Object.entries(sketches).filter(([id]) => active.has(id)));
    setDrawings(drawingsRef.current);
    setReviewOrder(null);
    choiceHistory.current = Object.fromEntries(questions.flatMap(q => {
      const path = history[q.id];
      return path?.length && path.every(n => n < q.options.length) && q.options[path[path.length - 1]] === restored[q.id]
        ? [[q.id, path]] : [];
    }));
    answersRef.current = restored;
    flaggedRef.current = flags;
    uncertainRef.current = new Set(unsure.filter(id => flags.has(id)));
    setUncertain(uncertainRef.current);
    indexRef.current = at;
    setAnswers(restored);
    setFlagged(flags);
    setIndex(at);
  }

  function cancelPendingSave() {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    pendingSince.current = null;
    saveFlightRef.current = { running: false, queued: false };
    setSaving(false);
  }

  async function sendSave(urgent = false) {
    if (device.blocked.current || submitting.current || finished) return;
    if (saveFlightRef.current.running && !urgent) {
      saveFlightRef.current.queued = true;
      return;
    }
    const credentials = device.next(examId);
    if (!credentials) {
      setSaveError(true);
      return;
    }
    const flight = { running: true, queued: false };
    saveFlightRef.current = flight;
    const sentAt = readExamDraft(examDraftStorage(), examId)?.updatedAt ?? Date.now();
    setSaving(true);
    setSaveError(false);
    try {
      const res = await fetchWithRetry(
        "/api/learning/exam/session?action=save",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            examId, ...credentials,
            answers: answersRef.current, drawings: drawingsRef.current,
            flaggedIds: [...flaggedRef.current],
            choiceHistory: choiceHistory.current,
            uncertainIds: [...uncertainRef.current],
            cursorIndex: positions[indexRef.current] ?? indexRef.current,
          }),
        },
        { timeoutMs: SAVE_TIMEOUT_MS, retryDelaysMs: SAVE_RETRY_DELAYS_MS },
      );
      if (saveFlightRef.current !== flight) return;
      if (res.ok) markExamDraftSaved(examDraftStorage(), examId, sentAt);
      else if (!submitting.current) {
        const notice = await res.json().catch(() => ({}));
        if (saveFlightRef.current !== flight) return;
        if (notice.code === "expired") setTimeLeft(0);
        else if (!device.interrupt(notice, examId, prepId)) setSaveError(true);
      }
    } catch {
      // Ağ ya da zaman aşımı: cevaplar tarayıcı taslağında, açılışta yeniden gönderilir.
      if (saveFlightRef.current === flight) setSaveError(true);
    } finally {
      if (saveFlightRef.current === flight) {
        setSaving(false);
        flight.running = false;
        if (flight.queued) void sendSave();
      }
    }
  }

  function persist(delayMs = ANSWER_SAVE_DEBOUNCE_MS) {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const now = Date.now();
    if (endMs.current != null && endMs.current - now <= 5000) {
      pendingSince.current = null;
      saveTimer.current = null;
      void sendSave(true);
      return;
    }
    // Kesintisiz yazı normalde beklemeyi her harfte başa alıyordu.
    pendingSince.current ??= now;
    const delay = Math.max(0, Math.min(delayMs, pendingSince.current + 1500 - now));
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      pendingSince.current = null;
      void sendSave();
    }, delay);
  }

  /**
   * Düzenleme (31 Ekim 2026): seçim, yazı, işaret ve soru değişimi tarayıcı taslağına HEMEN yazılır;
   * sunucuya kısa beklemeden sonra. Yenilenen sayfa aynı soruda, aynı cevaplarla açılır.
   */
  function remember() {
    writeExamDraft(examDraftStorage(), examId, {
      answers: answersRef.current, drawings: drawingsRef.current,
      flaggedIds: [...flaggedRef.current],
      choiceHistory: choiceHistory.current,
      uncertainIds: [...uncertainRef.current],
      cursor: positions[indexRef.current] ?? indexRef.current,
      deadlineAt: deadlineRef.current ?? undefined,
    });
    persist();
  }

  function goTo(next: number) {
    const target = clampIndex(next);
    if (target === indexRef.current) return;
    setFlagChoices(false);
    indexRef.current = target;
    setIndex(target);
    remember();
  }

  async function startSession(challenge?: string) {
    let payload: Record<string, unknown>;
    try {
      const data = await device.open(examId, prepId, challenge);
      if (!data) return;
      payload = data;
      cancelPendingSave();
      setSaveError(false);
      setTimeUp(false);
    } catch {
      setSaveError(true);
      return;
    }
    const serverStart = Date.parse(String(payload.startedAt ?? ""));
    if (Number.isFinite(serverStart) && serverStart <= Date.now()) {
      startedAtRef.current = Math.min(startedAtRef.current, serverStart);
    }
    setUntimed(payload.untimed === true);
    // Süre sunucunun bitiş anından (notlandırmanın da okuduğu): yenilenen sayfada kalan saniye aynı.
    const remaining = typeof payload.timeLeftSec === "number" && !payload.untimed ? payload.timeLeftSec : null;
    endMs.current = remaining == null ? null : Date.now() + remaining * 1000;
    setTimeLeft(remaining);
    deadlineRef.current = typeof payload.deadlineAt === "string" ? payload.deadlineAt : null;
    rememberExamDeadline(examDraftStorage(), examId, deadlineRef.current);

    // Hangisi yeniyse o (tarayıcı taslağı ya da sunucu kaydı); öbürünün yalnız eksik cevapları eklenir.
    const server: ServerExamDraft = {
      answers:
        payload.answers && typeof payload.answers === "object" ? (payload.answers as ExamAnswers) : {},
      drawings: readSketches(payload.drawings),
      flaggedIds: Array.isArray(payload.flaggedIds) ? (payload.flaggedIds as string[]) : [],
      choiceHistory: readChoiceHistory(payload.choiceHistory),
      uncertainIds: Array.isArray(payload.uncertainIds) ? (payload.uncertainIds as string[]) : [],
      cursor: typeof payload.cursorIndex === "number" ? payload.cursorIndex : null,
      updatedAt: typeof payload.updatedAt === "string" ? payload.updatedAt : null,
    };
    const adopt = Boolean(challenge || payload.adoptServer || payload.frozen || remaining === 0);
    if (adopt) {
      // Son kayıtla düzenleme aynı milisaniyeye denk gelebilir. Saatler yerine
      // yanıtları karşılaştır, cihaz devrinde eski taslağı tamamen bırak.
      const unsynced = challenge || payload.adoptServer ? [] :
        unsyncedExamAnswerIds(readExamDraft(examDraftStorage(), examId)?.answers ?? answersRef.current, server.answers);
      if (!unsynced.length) clearExamDraft(examDraftStorage(), examId);
      applyDraftState(server.answers, server.flaggedIds, server.cursor ?? 0, server.uncertainIds, server.drawings, server.choiceHistory);
      setShowFinish(false);
      setShowExit(false);
      setShowMap(false);
      if (payload.frozen || remaining === 0) {
        void submit(unsynced);
        return;
      }
    }
    const resume = resolveExamResume(adopt ? null : readExamDraft(examDraftStorage(), examId), server);
    if (!resume.from) return;
    applyDraftState(resume.answers, resume.flaggedIds, resume.cursor, resume.uncertainIds, resume.drawings, resume.choiceHistory);
    if (resume.from === "server" && (Object.keys(resume.answers).length || Object.keys(resume.drawings ?? {}).length || resume.cursor > 0 || resume.flaggedIds.length)) {
      // Sunucunun kaydı bu cihaza da: taslak "kaydedilmiş" durur, sonraki düzenleme onu ilerletir.
      const now = Date.now();
      writeExamDraft(examDraftStorage(), examId, {
        answers: answersRef.current, drawings: drawingsRef.current,
        flaggedIds: [...flaggedRef.current],
        choiceHistory: choiceHistory.current,
        uncertainIds: [...uncertainRef.current],
        cursor: positions[indexRef.current] ?? indexRef.current,
        deadlineAt: deadlineRef.current,
        now,
        savedAt: now,
      });
    }
    if (resume.push) persist(0);
  }

  // Açılış (31 Ekim 2026): önce bu cihazın taslağı (anında; sunucu yanıtı gecikse de cevaplar ve soru
  // yerinde), sonra sunucu. Sunucuda çizimde depo yok; taslak yalnız tarayıcıda, etkide okunur.
  useEffect(() => {
    if (!questions.length) return;
    const local = readExamDraft(examDraftStorage(), examId);
    if (local) {
      applyDraftState(local.answers, local.flaggedIds, local.cursor, local.uncertainIds, local.drawings, local.choiceHistory);
      deadlineRef.current = local.deadlineAt;
      // Geçici saat: bitiş anı geçmişse sunucuyu bekler (taslağa bakarak sınav gönderilmez).
      const left = secondsUntil(local.deadlineAt);
      if (left != null && left > 0) {
        endMs.current = Date.now() + left * 1000;
        setTimeLeft(left);
      }
    }
    void startSession();
    sendMockTiming(examId);
    return () => {
      // Sayfadan ayrılırken bekleyen kayıt hemen gider (taslak zaten yazılı).
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
        void sendSave();
      }
    };
    // Sınav başına bir kez; kayıt işlevleri güncel durumu ref'ten okur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId]);

  // Geri tuşu / yenileme uyarısı (31 Ekim 2026): en az bir cevap verilmiş ve sınav bitmemişken.
  // Uygulama içi geçişler (Çık, sonuç sayfası) engellenmez; cevaplar taslakta, dönünce yerinde.
  const inProgress = answeredCount > 0 && !finished && !device.prompt;
  useEffect(() => {
    if (!inProgress) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [inProgress]);

  useEffect(() => {
    if (timeLeft == null || device.blocked.current) return;
    if (timeLeft <= 0) {
      setTimeUp(true);
      if (navigator.onLine === false) {
        cancelPendingSave();
        setWaitingForNetwork(true);
        return;
      }
      void submit();
      return;
    }
    // Son değişiklik eski ağ isteğinin arkasında bekliyorsa yeni tuş bekleme.
    if (timeLeft <= 5 && !submitting.current &&
        (saveTimer.current != null || saveFlightRef.current.queued)) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = null;
      pendingSince.current = null;
      void sendSave(true);
    }
    if (timeLeft <= 300 && timeLeft > 120 && !announced5) {
      setAnnounced5(true);
      toast.message("Son 5 dakika.");
      setLiveMsg("Son 5 dakika.");
    }
    if (timeLeft <= 120 && !announced2.current && questions.length > answeredCount) {
      announced2.current = true;
      setLiveMsg(`Son iki dakika. ${questions.length - answeredCount} boş soru var.`);
    }
    if (timeLeft <= 60 && !announced1) {
      setAnnounced1(true);
      setLiveMsg("Son 1 dakika.");
    }
    // Arka planda zamanlayıcı durabilir. Kalan süreyi sunucunun verdiği bitişten hesapla.
    const syncClock = () => {
      if (endMs.current != null) setTimeLeft(Math.max(0, Math.ceil((endMs.current - Date.now()) / 1000)));
    };
    const id = setTimeout(syncClock, 1000);
    document.addEventListener("visibilitychange", syncClock);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", syncClock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, announced5, announced1]);

  // Sadece süre çevrimdışıyken bittiğinde otomatik gönder. Sunucuya ulaşmış
  // olabilecek bir isteği tekrarlamadan önce oturum durumunu kontrol ederiz.
  useEffect(() => {
    if (!waitingForNetwork || finished || device.prompt) return;
    const resume = () => {
      setWaitingForNetwork(false);
      void submit();
    };
    if (navigator.onLine) resume();
    else window.addEventListener("online", resume, { once: true });
    return () => window.removeEventListener("online", resume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingForNetwork, finished, device.prompt]);

  async function practiceFeedback(id: string, value: string, written = false) {
    const round = ++checkNumber.current;
    setFeedback(null);
    const credentials = device.next(examId);
    if (!credentials) return;
    let message = "Şu anda kontrol edilemedi. Yanıtını değiştirebilirsin.";
    try {
      const response = await fetch("/api/learning/exam/practice-check", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examId, ...credentials, questionId: id, choice: value, written: written || undefined }),
      });
      const body = await response.json();
      if (response.ok && written) {
        if (body.feedback === "matches") message = "Yanıtın örnek cevapla uyumlu. Bu kontrol puanını etkilemez.";
        if (body.feedback === "retry") message = "Sonucu yeniden kontrol et. İpucuna bakıp tekrar deneyebilirsin.";
        if (body.feedback === "review") message = "Kesinleştiremedim. " + followUp(current.text, type === "numeric" ? "numerical" : "explain");
      } else if (response.ok && typeof body.correct === "boolean") {
        message = body.correct ? "Doğru yanıt." : "Bu seçim doğru değil. İpucuna bakıp tekrar deneyebilirsin.";
      }
    } catch { /* Bağlantı olmasa da seçim taslakta kalır. */ }
    if (round === checkNumber.current && !device.blocked.current && !submitting.current) {
      setFeedback({ id, value, message });
    }
  }

  function setAnswer(value: string) {
    if (!current) return;
    if (untimed) {
      checkNumber.current++;
      setFeedback(null);
    }
    const previousValue = answersRef.current[current.id];
    const before = typeof previousValue === "string" ? current.options.indexOf(previousValue) : -1;
    const after = current.options.indexOf(value);
    if (before >= 0 && after >= 0 && before !== after) {
      const path = choiceHistory.current[current.id] ?? [before];
      choiceHistory.current[current.id] = [...path, after].slice(-20);
    }
    const next = { ...answersRef.current, [current.id]: value };
    answersRef.current = next;
    setAnswers(next);
    remember();
    if (untimed && (type === "mcq" || type === "true_false") && value !== previousValue) {
      void practiceFeedback(current.id, value);
    }
  }

  function setFlag(reason: "again" | "uncertain" | null) {
    if (!current) return;
    const next = new Set(flaggedRef.current);
    const unsure = new Set(uncertainRef.current);
    if (reason) next.add(current.id);
    else next.delete(current.id);
    if (reason === "uncertain") unsure.add(current.id);
    else unsure.delete(current.id);
    setFlagChoices(false);
    uncertainRef.current = unsure;
    setUncertain(unsure);
    flaggedRef.current = next;
    setFlagged(next);
    remember();
  }

  async function submit(unsyncedOnResume: string[] = []) {
    if (submitting.current || finished || device.blocked.current) return;
    const credentials = device.next(examId);
    if (!credentials) {
      await startSession();
      return;
    }
    submitting.current = true;
    cancelPendingSave();
    setLoading(true);
    setShowFinish(false);
    try {
      const res = await fetch("/api/learning/exam/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId, ...credentials, cursorIndex: positions[indexRef.current] ?? indexRef.current,
          answers: answersRef.current, drawings: drawingsRef.current,
          flaggedIds: [...flaggedRef.current],
          choiceHistory: choiceHistory.current,
          uncertainIds: [...uncertainRef.current],
          elapsedSeconds: Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000)),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Teslimden sonra notlandırma başarısız olsa bile sunucudaki yanıtlar kilitli kalır.
        // Düzenlemeyi yalnız yeni start açık bir taslağı doğrularsa geri aç.
        if (!device.interrupt(payload, examId, prepId)) device.interrupt({ code: "recheck" }, examId, prepId);
        return;
      }
      // Notlandı: taslak silinir, bekleyen kayıt gitmez, çıkış uyarısı kalkar.
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = null;
      clearExamDraft(examDraftStorage(), examId);
      setFinished(true);
      markProgressStale(prepId);
      // Soruları öğrencinin gördüğü sırada numarala. Aradan çıkarılan sorular ve
      // yalnız kayıt işaretleri fark sayılmaz. Sonuç ekranına cevap metni taşıma.
      const unsynced = new Set([
        ...unsyncedOnResume,
        ...(Array.isArray(payload?.unsyncedAnswerIds) ? payload.unsyncedAnswerIds : []),
      ]);
      const numbers = questions.flatMap((q, i) => unsynced.has(q.id) ? [i + 1] : []);
      if (numbers.length) {
        toast.message(
          `${numbers.join(", ")} numaralı ${numbers.length === 1 ? "soruda" : "sorularda"} son değişikliklerin kaydedilemedi. Sunucudaki son kayıt değerlendirildi.`,
          { duration: 20_000 },
        );
      }
      router.push(`/deneme-sinavlari/${prepId}/sonuc?examId=${examId}`);
    } catch {
      device.interrupt({ code: "recheck" }, examId, prepId);
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  function speak() {
    if (!current || typeof window === "undefined" || !window.speechSynthesis) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(current.text);
    u.lang = "tr-TR";
    u.onend = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (device.blocked.current || submitting.current || loading || finished || timeUp || showExit || showFinish) return;
      if (e.key === "Escape") {
        setFlagChoices(false);
        setShowMap(false);
        return;
      }
      if (showMap) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "TEXTAREA" || tag === "INPUT") return;
      if (e.key === "ArrowRight" && next != null) goTo(next);
      if (e.key === "ArrowLeft" && previous != null) goTo(previous);
      if (e.key.toLowerCase() === "f") setFlagChoices(open => !open);
      if (type === "mcq") {
        const letters = ["a", "b", "c", "d", "e"];
        const li = letters.indexOf(e.key.toLowerCase());
        if (li >= 0 && current?.options[li]) {
          setAnswer(current.options[li]);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, current, type, answers, flagged, showMap, timeUp, showFinish, showExit, finished, loading, previous, next]);

  if (!questions.length) return <p role="status">Bu denemede geçerli soru kalmadı.</p>;

  if (device.prompt) return device.panel(prepId, startSession);
  if (loading || finished || waitingForNetwork) return (
    <section className="mock-exam-root flex min-h-[65dvh] flex-col items-center justify-center p-6" role="status">
      {loading && <Loader2 aria-hidden className="mb-3 h-8 w-8 animate-spin text-action" />}
      {timeUp && <h2 className="text-xl font-semibold">Süre doldu</h2>}
      <p>{waitingForNetwork ? "Bağlantı geri geldiğinde sınavın gönderilecek. Bu ekranı açık tut." :
        finished ? "Sonucun hazır." : "Yanıtların değerlendiriliyor…"}</p>
    </section>
  );

  const selected = answers[current.id];
  const blanks = questions.length - answeredCount;
  const showBlankAlert = !untimed && timeLeft != null && timeLeft <= 120 && timeLeft > 0 && blanks > 0;
  const timerUrgent = timeLeft != null && timeLeft <= 60;
  const timerWarn = timeLeft != null && timeLeft <= 300 && !timerUrgent;

  // Yükseklik 100dvh'den (31 Ekim 2026): telefonda 100vh tarayıcı çubukları ve klavye açıkken görünen
  // alandan uzun kalıyor, alttaki düğmeler ekranın dışına düşüyordu.
  return (
    <div {...studioScreen(41)} className="mock-exam-root mx-auto flex min-h-[calc(100vh-120px)] supports-[height:100dvh]:min-h-[calc(100dvh-120px)] w-full max-w-3xl flex-col px-4 pb-28 pt-2">
      <div className="sr-only" aria-live="assertive">
        {liveMsg}
      </div>

      {/* Üst çubuk */}
      <header className="mock-exam-topbar sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-[color:var(--cp-border)] bg-[color:color-mix(in_srgb,var(--cp-bg)_92%,transparent)] backdrop-blur">
        <button
          type="button"
          className="mock-exam-tool mock-exam-exit inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-2 text-[color:var(--pm-danger,#ef4444)] hover:bg-white/5"
          aria-label="Sınavdan çık"
          onClick={() => setShowExit(true)}
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline text-sm">Çık</span>
        </button>

        <div
          // P11 (ui.v2.deneme): görünüm kancası; renkler bayrak açıkken token'dan.
          data-timer={timerUrgent ? "urgent" : timerWarn ? "warn" : "ok"}
          className={cn(
            "mock-exam-timer inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-base font-bold tabular-nums",
            timerUrgent && "text-[color:var(--pm-danger,#ef4444)] animate-pulse",
            timerWarn && "text-[color:#f59e0b]",
            !timerWarn && !timerUrgent && "text-[color:var(--cp-text)]",
          )}
          aria-label={untimed ? "Süresiz" : timeLeft != null ? `Kalan süre ${formatClock(timeLeft)}` : "Süre"}
        >
          {!showBlankAlert && <Timer className="h-4 w-4" />}
          {untimed ? "Süresiz" : timeLeft == null ? "…" : formatClock(timeLeft)}
          {showBlankAlert && (
            <button type="button" className="min-h-11 min-w-11 text-xs font-semibold" aria-label={`${blanks} boş soruyu göster`}
              onClick={() => { setBlankMap(true); setShowMap(true); }}>
              <span className="hidden sm:inline">Son 2 dk · </span>{blanks} boş
            </button>
          )}
        </div>

        <button
          type="button"
          className="mock-exam-tool inline-flex h-11 items-center gap-2 rounded-xl px-2 text-sm text-[color:var(--cp-text)] hover:bg-white/5"
          aria-label="Soru haritasını aç"
          onClick={() => { setBlankMap(false); setShowMap(true); }}
        >
          <LayoutGrid className="h-4 w-4" />
          <span className="mock-exam-count font-semibold tabular-nums">
            {index + 1} / {questions.length}
          </span>
        </button>
      </header>

      <div
        className="mock-exam-progress mt-0 h-[3px] bg-[color:color-mix(in_srgb,var(--c-action)_20%,transparent)]"
        aria-hidden
      >
        <div
          className="h-full bg-action transition-[width] duration-150"
          style={{ width: `${(answeredCount / questions.length) * 100}%` }}
        />
      </div>

      <p className="mt-2 min-h-5 text-center text-xs text-[color:var(--cp-muted)]" aria-live="polite">
        {saving ? "Kaydediliyor…" : saveError ? (
          <button
            type="button"
            className="mock-exam-save-error min-h-11 max-w-full rounded-xl px-3 text-[color:var(--pm-danger,#ef4444)]"
            onClick={() => void startSession()}
          >
            Cevap kaydedilemedi · Yeniden dene
          </button>
        ) : excluded > 0 ? `Tek doğru cevabı doğrulanamayan ${excluded} soru çıkarıldı.` : null}
      </p>

      {/* Soru kartı */}
      <article className="mock-exam-card mt-4 rounded-[20px] border border-[color:var(--cp-border)] bg-[color:var(--cp-surface)] p-4 sm:p-6">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="mock-exam-chip rounded-full bg-white/5 px-2.5 py-1 text-xs text-[color:var(--cp-muted)]">
            Soru {index + 1}
          </span>
          <span className="mock-exam-type rounded-full bg-[color:color-mix(in_srgb,var(--c-action)_20%,transparent)] px-2.5 py-1 text-xs text-[color:var(--cp-text)]">
            {/* Puan sağda bir kez yazar; çipte tekrar edilmez ("Klasik · 10 puan … 10 puan"). */}
            {questionTypeChip(type)}
          </span>
          {current.points != null ? (
            <span className="ml-auto text-xs text-[color:var(--cp-muted)]">{current.points} puan</span>
          ) : null}
          <button
            type="button"
            className={cn(
              "mock-exam-tool mock-exam-flag inline-flex h-11 min-w-11 justify-center items-center gap-1.5 rounded-xl px-2 text-sm",
              flagged.has(current.id)
                ? "text-[color:#f59e0b]"
                : "text-[color:var(--cp-muted)] hover:bg-white/5",
            )}
            aria-pressed={flagged.has(current.id)}
            aria-expanded={flagChoices}
            aria-label={uncertain.has(current.id) ? "Emin değilim" : flagged.has(current.id) ? "Tekrar bak" : "İşaretle"}
            onClick={() => setFlagChoices(value => !value)}
          >
            <Flag className="h-4 w-4" fill={flagged.has(current.id) ? "currentColor" : "none"} />
            <span className="hidden sm:inline">{uncertain.has(current.id) ? "Emin değilim" : flagged.has(current.id) ? "Tekrar bak" : "İşaretle"}</span>
            {uncertain.has(current.id) && <span aria-hidden className="sm:hidden">?</span>}
          </button>
          <button
            type="button"
            className="mock-exam-tool inline-flex h-11 items-center gap-1.5 rounded-xl px-2 text-sm text-[color:var(--cp-muted)] hover:bg-white/5"
            aria-label={speaking ? "Dinlemeyi durdur" : "Soruyu dinle"}
            onClick={speak}
          >
            {speaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            Dinle
          </button>
          <ScratchPad key={current.id} value={drawings[current.id] ?? ""} onDrawing={value => {
            const updated = { ...drawingsRef.current };
            if (value) updated[current.id] = value;
            else delete updated[current.id];
            if (Object.values(updated).reduce((n, line) => n + line.length, 0) > MAX_SKETCHES) return false;
            drawingsRef.current = updated;
            setDrawings(updated);
            remember();
            return true;
          }} />
        </div>
        {flagChoices && (
          <div role="group" aria-label="İşaretleme nedeni" className="mb-4 grid grid-cols-2 gap-2">
            {([["again", "Tekrar bak"], ["uncertain", "Emin değilim"]] as const).map(([reason, label]) => {
              const active = flagged.has(current.id) && uncertain.has(current.id) === (reason === "uncertain");
              return <button type="button" key={reason} aria-pressed={active} onClick={() => setFlag(active ? null : reason)}
                className="min-h-11 rounded-xl border border-[var(--cp-border)] px-2 text-sm aria-pressed:border-[var(--c-action)] aria-pressed:text-[var(--c-action)]">
                {active ? "İşareti kaldır" : label}
              </button>;
            })}
          </div>
        )}

        <p className="text-[19px] font-medium leading-[1.6] text-[color:var(--cp-text)]">
          <RichBody text={current.text} inline />
        </p>

        {untimed && (
          <details key={current.id} className="mt-3 rounded-xl bg-[var(--cp-surface-2)] px-3 text-sm">
            <summary className="cursor-pointer py-3 font-semibold text-[var(--cp-action)]">İpucu</summary>
            <p className="pb-3 leading-relaxed">{followUp(current.text, type !== "numeric" ? "explain" : "numerical")}</p>
          </details>
        )}
        <div className="mt-5 space-y-2">
          {type === "mcq" &&
            current.options.map((opt, oi) => {
              const letter = String.fromCharCode(65 + oi);
              const on = selected === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={on}
                  // P10 (ui.v2.sik): ortak şık kancası (deneme sürerken yalnız seçili/boşta).
                  data-cx-option={on ? "selected" : "idle"}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-[15px] transition-colors duration-150",
                    on
                      ? "border-[var(--c-action)] bg-[color:color-mix(in_srgb,var(--c-action)_14%,transparent)]"
                      : "border-[color:var(--cp-border)] bg-[color:var(--cp-surface-2)] hover:bg-white/5",
                  )}
                  onClick={() => setAnswer(opt)}
                >
                  <span
                    data-cx-letter=""
                    className={cn(
                      "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center text-xs font-semibold",
                      "rounded-full",
                      on ? "bg-action text-white" : "bg-white/10 text-[color:var(--cp-muted)]",
                    )}
                  >
                    {letter}
                  </span>
                  <span>
                    <RichBody text={opt} inline />
                  </span>
                </button>
              );
            })}

          {type === "true_false" &&
            (current.options.length ? current.options : ["Doğru", "Yanlış"]).map((opt) => {
              const on = selected === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  // P11 (ui.v2.deneme): yalnız bu ekranın kancası. P10'un ortak şık kancası (`data-cx-option`) burada
                  // yazılmaz: ui.v2.sik açık, ui.v2.deneme kapalıyken D/Y düğmesini harf rozetli şık gibi boyuyordu.
                  aria-pressed={on}
                  data-tf={on ? "on" : "off"}
                  className={cn(
                    "mock-exam-tf w-full rounded-full px-5 py-3 text-[15px] font-semibold transition-colors",
                    on
                      ? "bg-action text-white"
                      : "border border-[color:var(--cp-border)] bg-[color:var(--cp-surface-2)]",
                  )}
                  onClick={() => setAnswer(opt)}
                >
                  {opt}
                </button>
              );
            })}

          {untimed && (type === "mcq" || type === "true_false") && feedback?.id === current.id && feedback.value === selected && (
            <p role="status" className="text-sm font-medium">{feedback.message}</p>
          )}
          {type === "numeric" && (
            <input
              type="text"
              inputMode="decimal"
              className="mock-exam-numeric h-12 w-full rounded-xl border border-[color:var(--cp-border)] bg-[color:var(--cp-surface-2)] px-4 text-[15px]"
              placeholder="Sayısal cevap"
              // Faz 3 (20 Kasım 2026): yer tutucu ad değildir; alanın adı hangi sorunun cevabı olduğunu söyler.
              aria-label={`Soru ${index + 1} için sayısal cevabın`}
              value={typeof selected === "string" ? selected : ""}
              onChange={(e) => setAnswer(e.target.value)}
            />
          )}

          {(type === "short_answer" || type === "open") && (
            <div>
              <textarea
                className="mock-exam-answer w-full resize-y rounded-xl border border-[color:var(--cp-border)] bg-[color:var(--cp-surface-2)] px-4 py-3 text-[15px] leading-relaxed"
                rows={type === "open" ? 8 : 3}
                value={typeof selected === "string" ? selected : ""}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Cevabını yaz"
                aria-label={`Soru ${index + 1} için cevabın`}
              />
              {untimed && !showFinish && !showExit && !showMap && !timeUp && (
                <div className="flex flex-wrap items-center gap-2" key={current.id}>
                  <LessonDictation draft={typeof selected === "string" ? selected : ""} edit={setAnswer} />
                  <ExamPhotoAnswer examId={examId} questionId={current.id} questionIds={questions.map(item => item.id)}
                    credentials={() => device.next(examId)}
                    append={text => {
                      const draft = answersRef.current[current.id];
                      setAnswer(typeof draft === "string" && draft ? draft + "\n" + text : text);
                    }} />
                </div>
              )}
              <div className="mt-1 flex justify-between text-xs text-[color:var(--cp-muted)]">
                <span>
                  {type === "open" ? openAnswerHint(current.text) : null}
                </span>
                <span>{typeof selected === "string" ? selected.length : 0}</span>
              </div>
            </div>
          )}
          {untimed && (type === "numeric" || type === "short_answer" || type === "open") && (
            <div>
              <button type="button" disabled={typeof selected !== "string" || !selected.trim() || device.blocked.current}
                className="mock-exam-tool min-h-11 rounded-xl px-3 text-sm font-semibold disabled:opacity-45"
                onClick={() => { if (typeof selected === "string") void practiceFeedback(current.id, selected, true); }}>
                Yanıtımı kontrol et
              </button>
              {feedback?.id === current.id && feedback.value === selected && (
                <p role="status" className="text-sm font-medium">{feedback.message}</p>
              )}
            </div>
          )}
        </div>
      </article>

      {/* Alt çubuk */}
      <footer className="mock-exam-footer fixed inset-x-0 bottom-0 z-20 border-t border-[color:var(--cp-border)] bg-[color:var(--cp-bg)] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
          <button
            type="button"
            className="mock-exam-prev inline-flex h-12 items-center gap-1 rounded-xl border border-[color:var(--cp-border)] bg-[color:var(--cp-surface-2)] px-4 text-sm font-semibold disabled:opacity-45"
            disabled={previous == null}
            onClick={() => previous != null && goTo(previous)}
          >
            <CtaArrow direction="back" />
            Önceki
          </button>
          <button
            type="button"
            className="min-h-11 flex-1 text-center text-sm text-[color:var(--cp-muted)]"
            onClick={() => { setBlankMap(false); setShowMap(true); }}
          >
            {reviewAt >= 0 ? `Kontrol · ${reviewAt + 1} / ${reviewOrder?.length}` : `${answeredCount} / ${questions.length} yanıtlandı`}
          </button>
          {next != null ? (
            <button
              type="button"
              className="cp-exam-continue cp-exam-continue--primary h-12 min-w-[7rem] gap-1 rounded-full px-5 text-sm font-semibold"
              onClick={() => goTo(next)}
            >
              Sonraki
              <CtaArrow />
            </button>
          ) : (
            <button
              type="button"
              className="cp-exam-continue cp-exam-continue--primary h-12 min-w-[7rem] rounded-full px-5 text-sm font-semibold"
              onClick={() => setShowFinish(true)}
            >
              Sınavı bitir
            </button>
          )}
        </div>
      </footer>

      {/* Harita */}
      {showMap ? (
        <div className="mock-exam-map-scrim fixed inset-0 z-40 flex justify-end bg-black/50" role="dialog" aria-modal>
          <div className="mock-exam-map flex h-full w-full max-w-[360px] flex-col bg-[color:var(--cp-bg)] p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{blankMap ? "Boş sorular" : "Soru haritası"}</h2>
              <button type="button" className="mock-exam-map-close text-sm text-[color:var(--cp-muted)]" onClick={() => setShowMap(false)}>
                Kapat
              </button>
            </div>
            <p className="mb-3 text-sm text-[color:var(--cp-muted)]">
              {answeredCount} yanıtlandı · {flagged.size} işaretli ·{" "}
              {questions.length - answeredCount} boş
            </p>
            {blankMap && <button type="button" className="mb-3 text-left text-sm font-semibold text-[var(--cp-action)]" onClick={() => setBlankMap(false)}>Tüm soruları göster</button>}
            <div className="grid grid-cols-5 gap-2 overflow-y-auto">
              {questions.map((q, i) => {
                const has =
                  Array.isArray(answers[q.id])
                    ? (answers[q.id] as string[]).length > 0
                    : Boolean(String(answers[q.id] ?? "").trim());
                if (blankMap && has) return null;
                return (
                  <button
                    key={q.id}
                    aria-label={flagged.has(q.id) ? `Soru ${i + 1} · ${uncertain.has(q.id) ? "Emin değilim" : "Tekrar bak"}` : undefined}
                    type="button"
                    // P11: görünüm kancaları (geçerli ve yanıtlı soru); renkler bayrak açıkken token'dan.
                    data-current={i === index ? "" : undefined}
                    data-answered={has ? "" : undefined}
                    className={cn(
                      "mock-exam-cell relative flex h-11 w-11 items-center justify-center rounded-xl text-sm font-semibold",
                      i === index && "ring-2 ring-white",
                      has
                        ? "bg-[color:color-mix(in_srgb,var(--c-action)_20%,transparent)]"
                        : "bg-[color:var(--cp-surface-2)]",
                    )}
                    onClick={() => {
                      setReviewOrder(null);
                      goTo(i);
                      setShowMap(false);
                    }}
                  >
                    {i + 1}
                    {uncertain.has(q.id) ? <span aria-hidden className="absolute right-1 top-0 text-xs text-[var(--cp-action)]">?</span> : flagged.has(q.id) ? (
                      <span className="mock-exam-flagdot absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[color:#f59e0b]" />
                    ) : null}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="cp-exam-continue cp-exam-continue--primary mt-auto h-12 w-full rounded-full font-semibold"
              onClick={() => {
                setShowMap(false);
                setShowFinish(true);
              }}
            >
              Sınavı bitir
            </button>
          </div>
        </div>
      ) : null}

      {showFinish ? (
        <Modal
          title="Sınavı bitirmek istiyor musun?"
          body={`${questions.length} sorudan ${answeredCount}${possessiveAccusativeSuffix(answeredCount)} yanıtladın. ${questions.length - answeredCount} soru boş, ${flagged.size} soru işaretli.${timeLeft != null && !untimed ? ` Kalan süre ${formatClock(timeLeft)}.` : ""}`}
          primaryLabel={loading ? "Değerlendiriliyor…" : "Evet, sınavı bitir"}
          primaryBusy={loading}
          onPrimary={() => void submit()}
          extra={toReview.length ? (
            <div className="mt-3">
              <p className="mb-2 text-sm font-semibold">Boş veya işaretli · {toReview.length} soru</p>
              <div className="grid max-h-[22dvh] grid-cols-5 gap-1 overflow-auto">
                {toReview.map(i => <button type="button" key={questions[i].id} className="min-h-11 rounded-xl bg-[var(--cp-surface-2)] text-sm font-semibold"
                  aria-label={`Soru ${i + 1} için geri dön`} onClick={() => {
                    setReviewOrder(toReview);
                    goTo(i);
                    setShowFinish(false);
                  }}>{i + 1}</button>)}
              </div>
            </div>
          ) : null}
          secondaryLabel={toReview.length ? "Kontrol et" : "Sorulara dön"}
          onSecondary={() => {
            if (toReview.length) {
              setReviewOrder(toReview);
              goTo(toReview[0]);
            }
            setShowFinish(false);
          }}
          onClose={() => setShowFinish(false)}
        />
      ) : null}

      {showExit ? (
        <Modal
          title="Sınavdan çıkmak istiyor musun?"
          body={saveError ? "Bağlantını kontrol et. Son yanıtlar sunucuya ulaşmadı." : untimed ? "Döndüğünde kaldığın sorudan devam edebilirsin." : "Süre işlemeye devam eder."}
          primaryLabel="Sınava dön"
          onPrimary={() => setShowExit(false)}
          secondaryLabel="Çık"
          onSecondary={() => router.push(`/deneme-sinavlari/${prepId}`)}
          onClose={() => setShowExit(false)}
          dangerSecondary
        />
      ) : null}

      {timeUp ? (
        <div className="mock-exam-modal-scrim fixed inset-0 z-50 flex items-center justify-center bg-black/70" role="alertdialog">
          <div className="mock-exam-modal rounded-2xl bg-[color:var(--cp-surface)] p-8 text-center">
            {loading && <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-action" />}
            <h2 className="text-xl font-semibold">Süre doldu</h2>
            <p className="mt-2 text-sm text-[color:var(--cp-muted)]">{finished ? "Sonucun hazır." : loading ? "Cevapların gönderiliyor…" : "Yanıtlar gönderilemedi."}</p>
            {!loading && !finished && <button type="button" className="cp-exam-continue cp-exam-continue--primary mt-4" onClick={() => void submit()}>Yeniden dene</button>}
          </div>
        </div>
      ) : null}

      <p className="sr-only">{title}</p>
    </div>
  );
}

function Modal({
  title,
  body,
  extra,
  primaryLabel,
  primaryBusy,
  onPrimary,
  secondaryLabel,
  onSecondary,
  onClose,
  dangerSecondary,
}: {
  title: string;
  body: string;
  extra?: React.ReactNode;
  primaryLabel: string;
  primaryBusy?: boolean;
  onPrimary: () => void;
  secondaryLabel: string;
  onSecondary: () => void;
  onClose: () => void;
  dangerSecondary?: boolean;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="mock-exam-modal-scrim fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal>
      <div className="mock-exam-modal max-h-[90dvh] w-full max-w-md overflow-auto rounded-2xl border border-[color:var(--cp-border)] bg-[color:var(--cp-surface)] p-6">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-[color:var(--cp-muted)]">{body}</p>
        {extra}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            className="cp-exam-continue cp-exam-continue--primary inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-45"
            disabled={primaryBusy}
            aria-busy={primaryBusy}
            onClick={onPrimary}
          >
            {primaryBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {primaryLabel}
          </button>
          <button
            type="button"
            data-danger={dangerSecondary ? "" : undefined}
            className={cn(
              "mock-exam-modal-secondary h-11 flex-1 rounded-xl border px-5 text-sm font-semibold",
              dangerSecondary
                ? "border-[color:var(--pm-danger,#ef4444)] text-[color:var(--pm-danger,#ef4444)]"
                : "border-[color:var(--cp-border)] bg-[color:var(--cp-surface-2)]",
            )}
            onClick={onSecondary}
          >
            {secondaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
