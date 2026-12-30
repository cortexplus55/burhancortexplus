"use client";

import { passQuestion } from "@/lib/solve/solve-handoff";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";
import { studioScreen } from "@/lib/studio-screen";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, ChevronsRight, ImageUp, ListPlus, Presentation, RotateCcw, ShieldAlert, TriangleAlert, X } from "lucide-react";
import { useDismiss } from "@/lib/ui/use-dismiss";
import { creditLabel } from "@/lib/credits/config";
import { CreditGate } from "@/components/paywall/credit-gate";
import { MathText } from "@/components/learning/math-text";
import { RememberCard } from "@/components/chat/remember-card";
import {
  confirmSolveBatch,
  detectSolveQuestions,
  releaseSolveBatch,
  requestSolve,
  SOLVE_STAGE_LABEL,
  solvePhaseAfter,
  type SolveDone,
  type SolvePhase,
} from "@/lib/solve/solve-client";
import {
  namedQuestionNumber,
  questionNote,
  questionSolveCredits,
  sequenceLabel,
  sequenceOfferLine,
  solveAllLabel,
  solveOneLabel,
} from "@/lib/solve/multi-question";
import { solutionAnswerLine } from "@/lib/solve/solution-markdown";
import type { SolveStatus } from "@/lib/solve/solve-run";
import {
  socraticHint,
  SOLVE_DISCUSS_STORAGE_KEY,
  solveDiscussPrompt,
} from "@/lib/solve/socratic-solve";
import { TUTOR_STYLE_NAMES, parseTutorStyle, type TutorStyle } from "@/lib/learning/tutor-style";
import { studentCheckDiscussPrompt, type StudentCheck } from "@/lib/solve/student-work";
import { StudentWorkCheckCard } from "@/components/learning/student-work-check";
import { PhotoGuide } from "@/components/learning/photo-guide";
import { PhotoCropper } from "@/components/learning/photo-cropper";
import { isNativeApp } from "@/lib/platform/native";
import { splitLiveWords } from "@/lib/learning/live-writing";
import { useLiveWriting } from "@/components/parity/live-notebook/use-live-writing";
import { useLivePrefs } from "@/components/parity/live-notebook/live-prefs";
import { LIVE_COPY, LivePen } from "@/components/parity/live-notebook/live-controls";
import { canAnimateLive } from "@/components/parity/live-notebook/live-engine";
import {
  solveViewFromTutorStyle,
  tutorStyleForView,
  useSolveView,
  type SolveView,
} from "@/lib/solve/solve-mode-pref";
import {
  clearActiveSolution,
  loadActiveSolution,
  saveActiveSolution,
  solutionThumbnail,
} from "@/lib/solve/solve-session";
import { BOARD_COPY, BOARD_SOLUTION_KEY, boardHref } from "@/lib/board/copy";
import { boardQuestionFromSolution, boardSolutionText } from "@/lib/board/solution";
import { primeBoardAudio } from "@/lib/board/audio-loader";
import "@/styles/live-notebook.css";
import "@/styles/question-solver.css";
import { EmojiIcon, EmojiLabel } from "@/components/ui/emoji-label";

/*
  Soru çözücü ekranı (25 Ekim 2026). Dört ferah bölüm: (1) fotoğraf + "soruyu böyle okudum",
  (2) tek satırlık mod anahtarı, (3) dikey adım akışı, (4) sonuç kartı ve iki aksiyon.
  Varsayılan: bütün adımlar açık. Yalnız `hints_first` profili veya öğrencinin tıklaması ipucu modunu açar.
*/

type Phase = SolvePhase;

export function QuestionSolver({
  prep = null,
  tutorStyle,
}: {
  prep?: { id: string; title: string } | null;
  tutorStyle?: TutorStyle;
}) {
  const account = useStudentShellAccount()?.draftScope;
  const [copy, setCopy] = useState<string | null>(null);
  const [savePhoto, setSavePhoto] = useState(false);
  const [savedChat, setSavedChat] = useState<string | null>(null);
  const [saveUnconfirmed, setSaveUnconfirmed] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  // Mobil uygulamada fotoğraf yüklenmeden önce kırpılır (4 Aralık 2026): sayfadaki tek soru kalsın, fazladan soru için
  // kredi harcanmasın.
  const [cropping, setCropping] = useState<File | null>(null);
  const [reviewToken, setReviewToken] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [paywall, setPaywall] = useState(false);
  const [paywallMeter, setPaywallMeter] = useState<"photo" | "chat">("photo");
  const [paywallMessage, setPaywallMessage] = useState("Bu soru için kredin yetmiyor.");
  /** Fotoğrafta birden çok soru bulundu: kredi düşmeden önce teklif (numaralar sayfadaki sırayla). */
  const [offer, setOffer] = useState<string[] | null>(null);
  const [counting, setCounting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** "Hepsini çöz": sorular sırayla, kartlar alt alta. */
  const [batch, setBatch] = useState<{ total: number; items: { n: string; phase: SolvePhase }[] } | null>(null);
  const batchRef = useRef<{ batchId: string; pending: string[] } | null>(null);
  const [seconds, setSeconds] = useState(0);
  // Sayfa yenilenince geri gelen çözümün fotoğrafı (küçük kopya); yeni seçilen fotoğraf varken o gösterilir.
  const [restoredImage, setRestoredImage] = useState<string | null>(null);
  const [view, setView] = useSolveView(solveViewFromTutorStyle(tutorStyle));
  const thumbRef = useRef<Promise<string | null> | null>(null);
  const prepId = prep?.id ?? null;
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => (previewUrl ? URL.revokeObjectURL(previewUrl) : undefined), [previewUrl]);

  // F5 (30 Kasım 2026): ekrandaki çözüm bu sekmenin deposundan geri gelir, kalemle yeniden yazılmaz. Boyamadan önce
  // (yerleşim etkisi): boş form bir an görünüp çözüme atlamasın.
  useIsomorphicLayoutEffect(() => {
    const saved = loadActiveSolution(prepId, Date.now(), account);
    if (!saved) return;
    markSolutionWritten(saved.phase.solution);
    if (saved.hintsFirst) setView("socratic");
    setPhase(saved.phase);
    setText(saved.text);
    setRestoredImage(saved.image);
  }, [prepId, account, setView]);

  // Çözüm (ve denetimden sonraki düzeltmesi) her değiştiğinde saklanır.
  useEffect(() => {
    if (phase.kind !== "done") return;
    let cancelled = false;
    const done = phase;
    void (thumbRef.current ?? Promise.resolve(null)).then((thumb) => {
      if (cancelled) return;
      saveActiveSolution({ account, hintsFirst:view === "socratic", phase: done, text, image: thumb ?? restoredImage, prepId });
    });
    return () => {
      cancelled = true;
    };
  }, [phase, text, restoredImage, prepId, account, view]);

  // Sayfadan çıkarken yarıda kalan toplu çözüm: çözümü başlamamış soruların kredisi iade edilir.
  useEffect(
    () => () => {
      if (batchRef.current) releaseSolveBatch({ batchId: batchRef.current.batchId, questions: batchRef.current.pending });
      batchRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (phase.kind !== "solving") return;
    setSeconds(0);
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, [phase.kind]);

  const busy = phase.kind === "solving" || counting || confirming;
  const numbered = !!namedQuestionNumber(text);
  const confirmedText = copy === null ? "" : numbered ? copy.trim()
    : "Öğrencinin doğruladığı soru metni: " + copy.trim() + "\n" + text;
  const canSolve = !busy && (Boolean(file) || text.trim().length >= 8);

  function pick(next: File | undefined) {
    if (busy || !next) return;
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(next.type) && !next.type.startsWith("image/")) {
      setPhase({ kind: "error", message: "Yalnız fotoğraf seçebilirsin (JPG, PNG, WEBP)." });
      return;
    }
    if (isNativeApp()) {
      setCropping(next);
      return;
    }
    acceptPhoto(next);
  }

  function acceptPhoto(next: File) {
    setCopy(null);
    setSavePhoto(false);
    setFile(next);
    setOffer(null);
    setPhase({ kind: "idle" });
  }

  function openPaywall(code: string | undefined, message: string) {
    setPaywallMeter(code === "free_chat_limit" ? "chat" : "photo");
    setPaywallMessage(message);
    setPaywall(true);
  }

  /*
    Merkezi Kredi (3 Aralık 2026): soru başına 2 Kredi. Fotoğraf önce kredisiz sayılır; birden çok soru varsa kredi
    düşmeden önce teklif ("2 soru bulundu · Toplam 4 Kredi"). Notta adıyla istenen soru ("3. soruyu çöz") sayılmaz.
  */
  async function solve() {
    if (!canSolve) return;
    if (file && numbered) {
      // Do not count a page the student has already narrowed to one question.
      // They can still check the selected number and supply a correction.
      setCopy(text);
      setPhase({ kind: "idle" });
      return;
    }
    if (file) {
      setCounting(true);
      setPhase({ kind: "idle" });
      const counted = await detectSolveQuestions({ file, text, account, preview: true }).catch(() => ({ kind: "unknown" as const }));
      setCounting(false);
      if (counted.kind === "refused") {
        if (counted.status === 402) openPaywall(counted.code, counted.message);
        setPhase({ kind: "error", message: counted.message, status: counted.status });
        return;
      }
      if (counted.kind === "count" && counted.numbers.length === 1) {
        setCopy(counted.readback ?? "");
        return;
      }
      if (counted.kind === "unknown") {
        setPhase({kind:"error",message:"Fotoğraf okunamadı. Net bir fotoğrafla yeniden dene. Kredi kullanılmadı."});
        return;
      }
      if (counted.kind === "count" && counted.numbers.length >= 2) {
        setOffer(counted.numbers);
        return;
      }
    }
    await solveSingle(text);
  }

  async function solveSingle(note: string) {
    setOffer(null);
    setPhase({ kind: "solving", stage: "solving" });
    setReviewToken(null);
    setRestoredImage(null);
    thumbRef.current = file ? solutionThumbnail(file) : null;
    const save = !!account && !!file && copy !== null && view === "full" && savePhoto;
    setSavedChat(null);
    setSaveUnconfirmed(false);
    let saved = false;
    await requestSolve({ file, text: note, account, savePhoto: save, review: Boolean(prep) }, (event) => {
      if (event.type === "saved" && save) {
        saved = true;
        setSavedChat(event.conversationId);
        return;
      }
      if (event.type === "reviewable") {
        setReviewToken(event.token);
        return;
      }
      if (event.type === "error" && event.status === 402) openPaywall(event.code, event.message);
      setPhase((current) => solvePhaseAfter(current, event));
    });
    if (save && !saved) setSaveUnconfirmed(true);
  }

  /** "Hepsini çöz": tek onayla bütün soruların kredisi düşer, sonra sorular sırayla çözülür (kartlar alt alta). */
  async function solveAll(numbers: string[]) {
    const batchId = crypto.randomUUID();
    setConfirming(true);
    const charge = await confirmSolveBatch({ batchId, questions: numbers, photo: true }).catch(() => null);
    setConfirming(false);
    if (!charge || charge.kind === "refused") {
      const message = charge?.message ?? "Kredi şu an düşülemedi. Kredin düşmedi; yeniden dene.";
      if (charge?.status === 402) openPaywall(charge.code, message);
      setPhase({ kind: "error", message, status: charge?.status });
      return;
    }
    setOffer(null);
    setReviewToken(null);
    setRestoredImage(null);
    batchRef.current = { batchId, pending: [...numbers] };
    setBatch({ total: numbers.length, items: numbers.map((n) => ({ n, phase: { kind: "solving", stage: "solving" } })) });
    for (let index = 0; index < numbers.length; index += 1) {
      const n = numbers[index]!;
      if (batchRef.current?.batchId !== batchId) return;
      batchRef.current.pending = numbers.slice(index + 1);
      // Sıradaki soru ilk çözüm ekrana düşünce başlar (denetim arkada sürer).
      await new Promise<void>((resolve) => {
        let released = false;
        const release = () => {
          if (!released) {
            released = true;
            resolve();
          }
        };
        void requestSolve({ file, text: questionNote(n), batchId, question: n }, (event) => {
          setBatch((current) => {
            if (!current || batchRef.current?.batchId !== batchId) return current;
            const items = current.items.map((item, at) =>
              at === index ? { ...item, phase: solvePhaseAfter(item.phase, event) } : item,
            );
            return { ...current, items };
          });
          if (event.type === "solution" || event.type === "error") release();
        })
          .catch(() => undefined)
          .finally(release);
      });
    }
    if (batchRef.current?.batchId === batchId) batchRef.current = null;
  }

  function reset() {
    // Yarıda bırakılan toplu çözüm: çözümü başlamamış soruların kredisi iade edilir.
    if (batchRef.current) releaseSolveBatch({ batchId: batchRef.current.batchId, questions: batchRef.current.pending });
    batchRef.current = null;
    clearActiveSolution();
    setSavedChat(null);
    setCopy(null);
    setSavePhoto(false);
    thumbRef.current = null;
    setRestoredImage(null);
    setReviewToken(null);
    setFile(null);
    setText("");
    setOffer(null);
    setBatch(null);
    setPhase({ kind: "idle" });
  }

  if (batch) {
    return (
      <div {...studioScreen(72)} className="cp-solver" data-state="batch">
        <ol className="cp-solver-batch" aria-label="Sorular">
          {batch.items.map((item, index) => (
            <li key={`${item.n}-${index}`} className="cp-solver-batch-item">
              <p className="cp-solver-batch-label">{sequenceLabel(index + 1, batch.total, item.n)}</p>
              {item.phase.kind === "done" ? (
                <SolutionView
                  phase={item.phase}
                  imageSrc={previewUrl}
                  initialTutorStyle={tutorStyleForView(view)}
                  onViewChange={setView}
                  sequenced
                />
              ) : item.phase.kind === "error" ? (
                <p className="cp-solver-error" role="alert">
                  <TriangleAlert aria-hidden /> {item.phase.message}
                </p>
              ) : (
                <p className="cp-solver-batch-wait" aria-live="polite">
                  {item.phase.kind === "solving" ? SOLVE_STAGE_LABEL[item.phase.stage] : "Sırada"}
                </p>
              )}
            </li>
          ))}
        </ol>
        <button type="button" className="cp-solver-secondary" onClick={reset}>
          <RotateCcw aria-hidden /> Yeni soru
        </button>
        <CreditGate
          open={paywall}
          onOpenChange={setPaywall}
          action="IMAGE_SOLUTION"
          meter={paywallMeter}
          message={paywallMessage}
          returnPath="/soru-coz"
        />
      </div>
    );
  }

  return (
    <div {...studioScreen(phase.kind === "done" ? 72 : offer ? 71 : 70)} className="cp-solver" data-state={phase.kind}>
      {cropping ? (
        <PhotoCropper
          file={cropping}
          onDone={(next) => {
            setCropping(null);
            acceptPhoto(next);
          }}
          onCancel={() => setCropping(null)}
        />
      ) : null}
      {phase.kind !== "done" ? (
        <div className="cp-solver-input">
          {!previewUrl && !text && !busy ? (
            <div className="st-capture">
              <strong>Soruyu ortala</strong>
              <span>Şıklar da çerçevede kalsın.</span>
              <PhotoGuide />
            </div>
          ) : null}
          {offer ? (
            <div className="st-offer-heading">
              <strong>{offer.length} soru bulundu</strong>
              <span>Soru başına {creditLabel(questionSolveCredits())}</span>
            </div>
          ) : null}
          <div className="cp-solver-pickers">
            <button type="button" className="cp-solver-pick" disabled={busy} onClick={() => cameraRef.current?.click()}>
              <Camera aria-hidden /> Fotoğraf çek
            </button>
            <button type="button" className="cp-solver-pick" disabled={busy} onClick={() => galleryRef.current?.click()}>
              <ImageUp aria-hidden /> Galeriden seç
            </button>
            <input
              ref={cameraRef}
              disabled={busy} type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => pick(e.target.files?.[0])}
            />
            <input ref={galleryRef} disabled={busy} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          {/* Görünüm göndermeden önce seçilir (30 Kasım 2026): önceden yalnız çözüm geldikten sonra değişiyordu. */}
          <div className="cp-solver-modes cp-solver-modes--form" role="radiogroup" aria-label="Çözüm nasıl gelsin?">
            <button
              type="button"
              role="radio"
              aria-checked={view === "full"}
              className={view === "full" ? "is-on" : undefined}
              disabled={busy}
              onClick={() => setView("full")}
            >
              <EmojiLabel text={`🪜 ${TUTOR_STYLE_NAMES.step_by_step}`} />
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={view === "socratic"}
              className={view === "socratic" ? "is-on" : undefined}
              disabled={busy}
              onClick={() => { setSavePhoto(false); setView("socratic"); }}
            >
              <EmojiLabel text={`💡 ${TUTOR_STYLE_NAMES.hints_first}`} />
            </button>
          </div>
          {previewUrl ? (
            <div className="cp-solver-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="Seçilen soru fotoğrafı" />
              <button
                type="button"
                className="cp-solver-link"
                disabled={busy}
                onClick={() => {
                  setOffer(null);
                  setCopy(null);
                  setSavePhoto(false);
                  setFile(null);
                  if (cameraRef.current) cameraRef.current.value = "";
                  if (galleryRef.current) galleryRef.current.value = "";
                }}
              >
                Kaldır
              </button>
            </div>
          ) : null}
          <label className="cp-solver-label" htmlFor="cp-solver-text">
            {file ? "Not ekle (isteğe bağlı)" : "ya da soruyu yaz"}
          </label>
          <textarea
            id="cp-solver-text"
            disabled={busy || (copy !== null && numbered)}
            className="cp-solver-text"
            rows={file ? 2 : 4}
            maxLength={4000}
            value={text}
            placeholder={file ? "Örneğin: 3. soruyu çöz" : "Soruyu ve şıklarını buraya yaz"}
            onChange={(e) => setText(e.target.value)}
          />
          {copy !== null && file ? (
            <div className="cp-solver-offer">
              <label className="cp-solver-label" htmlFor="cp-solver-copy">{numbered ? "Seçtiğin soru numarasını kontrol et. Gerekirse soruyu buraya yaz." : "Sayıları ve işaretleri fotoğrafla karşılaştır. Hatalıysa düzelt."}</label>
              <textarea id="cp-solver-copy" className="cp-solver-text" rows={4} maxLength={numbered ? 4000 : 1800} value={copy}
                placeholder="Fotoğraftaki soruyu yaz" onChange={e => setCopy(e.target.value)} disabled={busy} />
              {account && view === "full" && <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={savePhoto} disabled={busy} onChange={e=>setSavePhoto(e.target.checked)} />
                Soruyu, notumu ve çözümü sohbet geçmişime kaydet
              </label>}
              {confirmedText.length > 4000 && <p role="alert">Soru ve notun birlikte çok uzun. Notunu kısalt.</p>}
              <button type="button" className="cp-solver-go" disabled={busy || !copy.trim() || confirmedText.length > 4000}
                onClick={() => void solveSingle(confirmedText)}>
                Onayla ve {view === "full" ? "çöz" : "ipucu al"} · {creditLabel(questionSolveCredits())}
              </button>
              <button type="button" className="cp-solver-link" disabled={busy} onClick={() => { setCopy(null); setSavePhoto(false); }}>Vazgeç</button>
            </div>
          ) : offer ? (
            <div className="cp-solver-offer" role="group" aria-label="Kaç soru çözülsün?">
              <div className="st-offer-stats">
                <span><strong>{offer.length}</strong>Soru</span>
                <span><strong>{questionSolveCredits(offer.length)}</strong>Toplam kredi</span>
              </div>
              <p className="cp-solver-offer-line">{sequenceOfferLine(offer.length, offer.length, false)}</p>
              <button type="button" className="cp-solver-go" disabled={busy} onClick={() => void solveAll(offer)}>
                {solveAllLabel(offer.length)}
              </button>
              <div className="cp-solver-offer-one">
                {offer.map((n) => (
                  <button key={n} type="button" className="cp-solver-pick" disabled={busy} onClick={() => void solveSingle(questionNote(n))}>
                    {solveOneLabel(n)}
                  </button>
                ))}
              </div>
              <button type="button" className="cp-solver-link" disabled={busy} onClick={() => setOffer(null)}>
                Vazgeç
              </button>
            </div>
          ) : (
            <button type="button" className="cp-solver-go" disabled={!canSolve} onClick={() => void solve()}>
              {phase.kind === "solving"
                ? `${SOLVE_STAGE_LABEL[phase.stage]} ${seconds} sn`
                : counting
                  ? SOLVE_STAGE_LABEL.counting
                  : file || text.trim() ? `Çöz · Soru başına ${creditLabel(questionSolveCredits())}` : "Çöz"}
            </button>
          )}
          {phase.kind === "error" ? (
            <p className="cp-solver-error" role="alert">
              <TriangleAlert aria-hidden /> {phase.message}
            </p>
          ) : null}
        </div>
      ) : (
        <SolutionView
          phase={phase}
          imageSrc={previewUrl ?? restoredImage}
          studentNote={text}
          onReset={reset}
          initialTutorStyle={tutorStyleForView(view)}
          onViewChange={setView}
          extra={<>
            {saveUnconfirmed && <p role="status">Geçmişe kaydı doğrulayamadım. Yeniden çözmeden önce sohbet geçmişini kontrol et.</p>}
            {savedChat && <a className="cp-solver-link" href={"/ogretmen?sohbet="+encodeURIComponent(savedChat)}>Kayıtlı çözümü aç · Ücretsiz</a>}
            {prep && reviewToken ? <AddToReview key={reviewToken} prepId={prep.id} token={reviewToken} /> : null}
          </>}
        />
      )}
      <CreditGate
        open={paywall}
        onOpenChange={setPaywall}
        action={paywallMeter === "chat" ? "AI_CHAT_STANDARD" : "IMAGE_SOLUTION"}
        meter={paywallMeter}
        message={paywallMessage}
        returnPath="/soru-coz"
      />
    </div>
  );
}

function TrustBadge({
  status,
  verifying,
  agreed = true,
}: {
  status: SolveStatus | "verified" | "revised";
  verifying: boolean;
  agreed?: boolean;
}) {
  if (status === "uncertain") {
    return (
      <span className="cp-solver-badge cp-solver-badge--warn">
        <ShieldAlert aria-hidden /> Emin değiliz: cevabı kitabınla karşılaştır
      </span>
    );
  }
  if (status === "revised") {
    return (
      <span className="cp-solver-badge cp-solver-badge--warn">
        <ShieldAlert aria-hidden /> Denetimde bir hata bulundu; çözüm düzeltildi
      </span>
    );
  }
  if (verifying) {
    return (
      <span className="cp-solver-badge">
        {agreed ? "İki çözüm aynı sonucu verdi" : "İki çözüm karşılaştırıldı"} · ikinci göz kontrol ediyor…
      </span>
    );
  }
  // 24 Ekim 2026: uzlaştırılan çözümde de "aynı sonucu verdi" yazıyordu.
  if (!agreed) {
    return (
      <span className="cp-solver-badge cp-solver-badge--ok">
        <CheckCircle2 aria-hidden />{" "}
        {status === "verified" ? "İki çözüm karşılaştırıldı; denetim de onayladı" : "İki çözüm karşılaştırılıp doğru cevap seçildi"}
      </span>
    );
  }
  return (
    <span className="cp-solver-shield" title={status === "verified" ? "İki ayrı çözüm ve denetim aynı sonucu verdi" : "İki ayrı çözüm aynı sonucu verdi"}>
      <EmojiLabel text="🛡️ Çift Kontrollü Çözüm" />
    </span>
  );
}

/** Fotoğrafta birden çok soru varsa hangisinin çözüldüğü ve öbürü nasıl istenir (24 Ekim 2026). */
export function otherQuestionsLine(solution: { questionNumber?: string; otherQuestions: string[] }): string {
  const solved = solution.questionNumber ? `${solution.questionNumber}. soruyu` : "İlk soruyu";
  const others = solution.otherQuestions.slice(0, 8).join(", ");
  return `Fotoğrafta başka sorular da var (${others}). ${solved} çözdüm; başka birini istersen fotoğrafı yeniden seç ve nota numarasını yaz, örneğin "${solution.otherQuestions[0]}. soru".`;
}

/*
  Canlı Defter (30 Kasım 2026, ürün sahibi: "diğer ekranda kalemle yazıyormuş hissi verdik, burada da aynı mantık"):
  yeni gelen çözümde ipucu satırı, adımlar, doğru cevap kartı ve "Akılda kalsın" dersteki kalem motoruyla sırayla
  yazılır. Okunan soru ("Soruyu böyle okudum"), mod anahtarı ve eylem düğmeleri hemen görünür. Kurallar dersle aynı:
  ham TeX kelimeye bölünmez (formül tek parça), yazım yalnız bu sayfada ilk gösterimde ve hareket azaltma kapalıyken
  olur; aynı çözüm yeniden çizilince (sohbet geçmişi, yeniden açılan kart) tam açık gelir. Model çağrısı yok.
*/
const writtenSolutions = new Set<string>();

/** Bu boydan kısa "Mantığı" satır içi yazılır (kutusuz). */
const SAY_INLINE_MAX = 140;

export function solutionWriteKey(solution: { question: string; answer: { value?: string; text?: string } }, embedded: boolean): string {
  return `${embedded ? "e" : "f"}|${solution.question}|${solution.answer.value ?? solution.answer.text ?? ""}`;
}

/** Geri getirilen çözüm (F5) kalemle yeniden yazılmaz: yazılmış sayılır. */
export function markSolutionWritten(solution: { question: string; answer: { value?: string; text?: string } }) {
  writtenSolutions.add(solutionWriteKey(solution, false));
  writtenSolutions.add(solutionWriteKey(solution, true));
}

/** Sunucuda çizilirken `useEffect`, tarayıcıda boyamadan önce (`useLayoutEffect`). */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function prefersReducedMotion(): boolean {
  try {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

/** Bu kart kalemle yazılacak mı: tarayıcı canlandırabiliyor, hareket azaltma kapalı ve çözüm bu sayfada yazılmamış. */
export function shouldWriteSolution(key: string): boolean {
  if (typeof window === "undefined" || !canAnimateLive()) return false;
  return !prefersReducedMotion() && !writtenSolutions.has(key);
}

/** Yazımda kelime kelime; yazım yoksa düz metin (çıktı bugünküyle aynı). */
function Words({ text, live }: { text: string; live: boolean }) {
  if (!live) return <>{text}</>;
  return (
    <>
      {splitLiveWords(text).map((word, index) => (
        <span key={index} className="lw">
          {word}
        </span>
      ))}
    </>
  );
}

function stepTitle(step: { title?: string; say: string; math?: string }, index: number): string {
  if (step.title?.trim()) return step.title.trim();
  const fromSay = step.say.trim().split(/[.?!]/)[0] ?? "";
  if (fromSay && fromSay.length <= 56) return fromSay;
  return `${index + 1}. adım`;
}

export type SolutionViewProps = {
  studentNote?: string;
  phase: SolveDone;
  onReset?: () => void;
  extra?: ReactNode;
  initialTutorStyle?: TutorStyle;
  onDiscuss?: (prompt: string) => void;
  imageSrc?: string | null;
  /** Soru Çöz sayfası: görünüm değişince tercih saklanır (sohbet vermez). */
  onViewChange?: (view: SolveView) => void;
  /**
   * Sohbet sayfanın öbür sorularını kendisi teklif ediyor (30 Kasım 2026, "Bu sayfada N soru var" kartı): "fotoğrafı
   * yeniden seç ve numarasını yaz" cümlesi çizilmez (iki yol birbirini söylemesin).
   */
  sequenced?: boolean;
};

/**
 * Çözüm kartı; soru çöz sayfası ve sohbet aynı kartı çizer. Sohbette "Yeni soru" düğmesi yok. Çözüm öğrencinin el
 * yazısı satırlarının kontrolünü taşıyorsa (21 Kasım 2026, `solution.check`) önce kontrol kartı çizilir; doğru çözüm
 * "Doğrusunu göster" ile altında açılır.
 */
export function SolutionView(props: SolutionViewProps) {
  const check = props.phase.solution.studentCheck;
  if (check) return <CheckedSolutionView {...props} check={check} />;
  return <FullSolutionView {...props} />;
}

function CheckedSolutionView({ check, ...props }: SolutionViewProps & { check: StudentCheck }) {
  const { phase, onReset, extra, onDiscuss, imageSrc } = props;
  const { solution } = phase;
  const [revealed, setRevealed] = useState(false);
  const revealedRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    if (revealed) revealedRef.current?.focus();
  }, [revealed]);

  return (
    <article className="cp-solver-result" aria-live="polite">
      <StudentWorkCheckCard
        phase={phase}
        check={check}
        imageSrc={imageSrc}
        revealed={revealed}
        onReveal={() => setRevealed(true)}
      />
      {solution.otherQuestions?.length && !props.sequenced ? (
        <p className="cp-solver-note">
          {otherQuestionsLine({ questionNumber: solution.questionNumber, otherQuestions: solution.otherQuestions })}
        </p>
      ) : null}
      {revealed ? (
        <section className="cp-solver-revealed" aria-label="Doğru çözüm">
          <h3 ref={revealedRef} tabIndex={-1} className="cp-solver-revealed-title">
            Doğru çözüm
          </h3>
          {/* Öğrenci doğrusunu istedi: ipucu modu (hints_first) burada yeniden kilitlemez. */}
          <FullSolutionView {...props} initialTutorStyle="direct_solve" embedded />
        </section>
      ) : null}
      {extra}
      <div className="cp-solver-actions">
        {revealed ? (
          <DiscussAction solution={solution} onDiscuss={onDiscuss} />
        ) : (
          <DiscussAction
            solution={solution}
            onDiscuss={onDiscuss}
            prompt={studentCheckDiscussPrompt(solution, check)}
            label="💬 Hatamı Öğretmenle Bulayım"
          />
        )}
        {onReset ? (
          <button type="button" className="cp-solver-secondary" onClick={onReset}>
            <EmojiLabel text="📸 Yeni Soru Yükle" />
          </button>
        ) : null}
      </div>
    </article>
  );
}

function FullSolutionView({
  studentNote,
  phase,
  onReset,
  extra,
  initialTutorStyle,
  onDiscuss,
  imageSrc,
  onViewChange,
  sequenced = false,
  embedded = false,
}: SolutionViewProps & {
  /** Kontrol kartının altında açılan doğru çözüm: soru başlığı, ek ve eylemler kartın kendisinde. */
  embedded?: boolean;
}) {
  const { solution } = phase;
  const socraticDefault = parseTutorStyle(initialTutorStyle) === "hints_first";
  const [view, setView] = useState<"socratic" | "full">(socraticDefault ? "socratic" : "full");
  const [shown, setShown] = useState(socraticDefault ? 0 : solution.steps.length);
  const [lightbox, setLightbox] = useState(false);
  const answerLine = solutionAnswerLine(solution);
  const steps = solution.steps;
  const allShown = steps.length > 0 && shown >= steps.length;
  const locked = view === "socratic" && !allShown;
  const hint = view === "socratic" ? socraticHint(solution) : "";
  const guiding = locked ? [
    "Sonucu ve çözüm adımlarını verme. Bana yalnız ilk ipucunu ver.",
    studentNote?.trim() && "Düşüncem: " + studentNote.trim().slice(0,120),
    "Soru: " + solution.question.trim(),
  ].filter(Boolean).join("\n") : undefined;

  const writeKey = solutionWriteKey(solution, embedded);
  const [live] = useState(() => shouldWriteSolution(writeKey));
  const scopeRef = useRef<HTMLDivElement | null>(null);
  const penRef = useRef<HTMLSpanElement | null>(null);
  const livePrefs = useLivePrefs();
  const writing = useLiveWriting(scopeRef, penRef, {
    enabled: live,
    stepKey: writeKey,
    typeable: true,
    autoplay: live,
    speed: livePrefs.speed,
    reducedMotion: false,
    follow: "nearest",
  });
  useEffect(() => {
    if (live) writtenSolutions.add(writeKey);
  }, [live, writeKey]);

  // Büyük fotoğraf (6 Kasım 2026 telefon denetimi): görünür × yoktu, yalnız arka plana dokununca
  // kapanıyordu. Esc kapatır; açılınca odak ×'te, kapanınca küçük resme döner (ortak kanca).
  const lightboxClose = useRef<HTMLButtonElement | null>(null);
  useDismiss(lightbox, () => setLightbox(false), { initialFocus: lightboxClose });

  function openFull() {
    setView("full");
    setShown(steps.length);
    if (!embedded) onViewChange?.("full");
  }

  function openSocratic() {
    setView("socratic");
    setShown(0);
    if (!embedded) onViewChange?.("socratic");
  }

  function revealSteps() {
    setShown((current) => Math.min(steps.length, current === 0 ? 1 : current + 1));
  }

  const Root = embedded ? "div" : "article";
  return (
    <Root className="cp-solver-result" aria-live={embedded ? undefined : "polite"}>
      {embedded ? null : (
      <header className="cp-solver-readback">
        {imageSrc ? (
          <button type="button" className="cp-solver-thumb" onClick={() => setLightbox(true)} aria-label="Fotoğrafı büyüt">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageSrc} alt="" />
          </button>
        ) : null}
        <div className="cp-solver-readback-body">
          <div className="cp-solver-readback-meta">
            {solution.subject ? <span className="cp-solver-subject">{solution.subject}</span> : null}
            <span className="cp-solver-time">{Math.max(1, Math.round(phase.ms / 1000))} sn</span>
          </div>
          <p className="cp-solver-readback-label">Soruyu böyle okudum</p>
          <p className="cp-solver-readback-q">{solution.question}</p>
          {solution.options.length ? (
            <ul className="cp-solver-readback-opts">
              {solution.options.map((option) => (
                <li key={option.letter}>
                  <span>{option.letter}</span>
                  {option.text}
                </li>
              ))}
            </ul>
          ) : null}
          {solution.criticalWords?.length ? (
            <p className="cp-solver-flags">
              {solution.criticalWords.map((word) => (
                <span key={word}>{word}</span>
              ))}
            </p>
          ) : null}
        </div>
      </header>
      )}
      {phase.note ? <p className="cp-solver-note">{phase.note}</p> : null}
      {!embedded && !sequenced && solution.otherQuestions?.length ? (
        <p className="cp-solver-note">
          {otherQuestionsLine({ questionNumber: solution.questionNumber, otherQuestions: solution.otherQuestions })}
        </p>
      ) : null}

      <div className="cp-solver-toolbar">
        <div className="cp-solver-modes" role="tablist" aria-label="Çözüm görünümü">
          <button
            type="button"
            role="tab"
            aria-selected={view === "full"}
            className={view === "full" ? "is-on" : undefined}
            onClick={openFull}
          >
            <EmojiLabel text={`🪜 ${TUTOR_STYLE_NAMES.step_by_step}`} />
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "socratic"}
            className={view === "socratic" ? "is-on" : undefined}
            onClick={openSocratic}
          >
            <EmojiLabel text={`💡 ${TUTOR_STYLE_NAMES.hints_first}`} />
          </button>
        </div>
        {live && writing.phase === "playing" ? (
          <button type="button" className="lw-btn lw-btn--show cp-solver-live-btn" onClick={writing.showAll}>
            <ChevronsRight className="h-4 w-4" aria-hidden />
            {LIVE_COPY.showAll}
          </button>
        ) : null}
        {live && writing.phase === "done" ? (
          <button
            type="button"
            className="lw-btn lw-btn--icon cp-solver-live-btn"
            aria-label={LIVE_COPY.replay}
            title={LIVE_COPY.replay}
            onClick={writing.replay}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {view === "socratic" && steps.length > 0 ? (
        <div className="st-track">
          <span>Adım {shown} / {steps.length}</span>
          <progress value={shown} max={steps.length} aria-label="Gösterilen adımlar" />
        </div>
      ) : null}
      {/* Yazım alanı: kalem bu kutunun içinde dolaşır; içerik yazılırken yerini kaplar (kart kaymaz). */}
      <div ref={scopeRef} className={live ? "cp-solver-flow cp-solver-live" : "cp-solver-flow"}>
      {view === "socratic" ? (
        <p className="cp-solver-hintline">
          <EmojiIcon emoji="💡" /> <Words text={hint} live={live} />
        </p>
      ) : null}

      {steps.length ? (
        <ol className={locked && shown === 0 ? "cp-solver-timeline cp-solver-board--locked" : "cp-solver-timeline"}>
          {(view === "full" ? steps : steps.slice(0, Math.max(shown, 0))).map((step, index) => (
            <li key={index}>
              <span className="cp-solver-step-num" aria-hidden>
                {index + 1}
              </span>
              <div className="cp-solver-step">
                <h3>
                  <Words text={stepTitle(step, index)} live={live} />
                </h3>
                {step.math ? <MathText text={step.math} className={live ? "cp-solver-math lw lw-atom" : "cp-solver-math"} /> : null}
                {step.say ? (
                  // Sade satır (30 Kasım 2026): her adımda kutulu ve ampullü "Mantığı" ekranı kalabalıklaştırıyordu.
                  // Kısa gerekçe satır içi; uzun gerekçe ince bir çizgiyle ayrılır.
                  <p className={step.say.length <= SAY_INLINE_MAX ? "cp-solver-say cp-solver-say--inline" : "cp-solver-say"}>
                    <span className={live ? "cp-solver-why lw lw-atom" : "cp-solver-why"}>Mantığı:</span>{" "}
                    <Words text={step.say} live={live} />
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      {view === "socratic" && !allShown ? (
        // Öğrencinin düğmesi yazılmaz, hep görünür (data-lw-skip).
        <button type="button" className="cp-solver-next" data-lw-skip onClick={steps.length ? revealSteps : openFull}>
          {!steps.length ? "Cevabı göster" : shown === 0 ? "Çözüm Adımlarını Göster" : "Sonraki adım"}
        </button>
      ) : null}

      <section className={locked ? "cp-solver-answer cp-solver-answer--locked" : "cp-solver-answer"} aria-hidden={locked || undefined}>
        <div className="cp-solver-answer-top">
          <p className="cp-solver-answer-label">Doğru cevap</p>
          {!locked ? <TrustBadge status={phase.status} verifying={phase.verifying} agreed={phase.agreed} /> : null}
        </div>
        <p className="cp-solver-answer-value">{locked ? null : answerLine}</p>
        {!locked && solution.answer.text && solution.answer.text !== answerLine ? (
          <p className="cp-solver-answer-text">{solution.answer.text}</p>
        ) : null}
        {!locked && solution.trap ? (
          // Sohbetin "Sık hata" kutusuyla aynı görünüm (8 Kasım 2026).
          <aside className="cp-callout cp-callout--mistake cp-solver-callout" data-callout="mistake">
            <p className="cp-callout-label">Sınav tuzağı</p>
            <div className="cp-callout-body">
              <p>{solution.trap.replace(/==/g, "")}</p>
            </div>
          </aside>
        ) : null}
      </section>

      {/* Çözücünün "akılda kalacak kısa kuralı" (tip) üretiliyordu ama ekranda hiç gösterilmiyordu (8 Kasım 2026):
          sohbetteki "Akılda kalsın" kartıyla; kilit kısmı işaretliyse "Tekrarıma ekle". */}
      {!locked && solution.tip ? <RememberCard items={[solution.tip]} /> : null}
      {live ? <LivePen ref={penRef} /> : null}
      </div>

      {embedded ? null : extra}
      {embedded ? null : (
        <div className="cp-solver-actions">
          <DiscussAction solution={solution} onDiscuss={onDiscuss} prompt={guiding} />
          <BoardAction solution={solution} answerLine={answerLine} guiding={guiding} />
          {onReset ? (
            <button type="button" className="cp-solver-secondary" onClick={onReset}>
              <EmojiLabel text="📸 Yeni Soru Yükle" />
            </button>
          ) : null}
        </div>
      )}

      {!embedded && lightbox && imageSrc ? (
        <div
          className="cp-solver-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Soru fotoğrafı"
          onClick={() => setLightbox(false)}
        >
          <button
            ref={lightboxClose}
            type="button"
            className="cp-solver-lightbox-close"
            aria-label="Kapat"
            onClick={() => setLightbox(false)}
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageSrc} alt="Soru fotoğrafı" />
        </div>
      ) : null}
    </Root>
  );
}

/**
 * "Tahtada anlat" (11 Aralık 2026): çözülen soru tahtada çizilerek, sesli anlatılır. Çözüm sekme belleğine yazılır
 * (tahta yazarı anlatımı bu çözümle tutarlı kurar); soru Çöz sayfası bir hazırlıktan açıldıysa (`?hazirlik=`) tahta da o
 * hazırlığın notuna dayanır.
 */
function BoardAction({ solution, answerLine, guiding }: { guiding?: string; solution: { question: string; steps: readonly { title?: string; say: string; math?: string }[] }; answerLine: string | null }) {
  const account = useStudentShellAccount()?.draftScope;
  const href = () => {
    let prepId: string | null = null;
    try {
      prepId = new URLSearchParams(window.location.search).get("hazirlik");
    } catch {
      prepId = null;
    }
    const text = boardQuestionFromSolution(guiding ?? solution.question);
    const full = guiding ? undefined : boardSolutionText({ question:solution.question, steps:solution.steps, answerLine });
    try {
      sessionStorage.removeItem(BOARD_SOLUTION_KEY);
      if (account) passQuestion({to:"board",account,prepId,text,solution:full});
      else if (full) sessionStorage.setItem(BOARD_SOLUTION_KEY, full);
    } catch { /* Gizli veri adres çubuğuna taşınmaz. */ }
    return boardHref({ question: account ? null : text, prepId, source: "cozum" });
  };
  return (
    <a
      href="/tahta"
      className="cp-solver-secondary"
      data-board-solution
      onClick={(event) => {
        event.preventDefault();
        primeBoardAudio();
        window.location.assign(href());
      }}
    >
      <Presentation className="h-4 w-4" aria-hidden />
      {BOARD_COPY.title}
    </a>
  );
}

function DiscussAction({
  solution,
  onDiscuss,
  prompt: given,
  label = "💬 Anlamadığım Yeri Öğretmene Sor",
}: {
  solution: Parameters<typeof solveDiscussPrompt>[0];
  onDiscuss?: (prompt: string) => void;
  /** Kontrol kartında doğru cevabı taşımayan istem (`studentCheckDiscussPrompt`). */
  prompt?: string;
  label?: string;
}) {
  const account = useStudentShellAccount()?.draftScope;
  const prompt = given ?? solveDiscussPrompt(solution);
  if (onDiscuss) {
    return (
      <button type="button" className="cp-solver-discuss" onClick={() => onDiscuss(prompt)}>
        <EmojiLabel text={label} />
      </button>
    );
  }
  return (
    <a
      href="/ogretmen"
      className="cp-solver-discuss"
      onClick={() => {
        try {
          sessionStorage.removeItem(SOLVE_DISCUSS_STORAGE_KEY);
          if (account) passQuestion({to:"teacher",account,text:prompt});
          else sessionStorage.setItem(SOLVE_DISCUSS_STORAGE_KEY, prompt);
        } catch {
          /* gizli pencerede depolama kapalı olabilir */
        }
      }}
    >
      <EmojiLabel text={label} />
    </a>
  );
}

function AddToReview({ prepId, token }: { prepId: string; token: string }) {
  const [state, setState] = useState<"idle" | "saving" | "added" | "already" | "error">("idle");

  async function add() {
    setState("saving");
    try {
      const response = await fetch("/api/learning/exam-prep/review/solved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId, token }),
      });
      const payload = (await response.json().catch(() => ({}))) as { scheduled?: number };
      if (!response.ok) setState("error");
      else setState(payload.scheduled ? "added" : "already");
    } catch {
      setState("error");
    }
  }

  if (state === "added") {
    return (
      <p className="cp-solver-added" role="status">
        <CheckCircle2 aria-hidden /> Tekrar listene eklendi · yarın yeniden sorulacak
      </p>
    );
  }
  if (state === "already") {
    return (
      <p className="cp-solver-added" role="status">
        <CheckCircle2 aria-hidden /> Bu soru zaten tekrar listende
      </p>
    );
  }
  return (
    <div className="cp-solver-review">
      <button type="button" className="cp-solver-link" disabled={state === "saving"} onClick={() => void add()}>
        <ListPlus aria-hidden /> {state === "saving" ? "Ekleniyor…" : "Tekrar listeme ekle"}
      </button>
      {state === "error" ? <span className="cp-solver-note">Eklenemedi; bir daha dene.</span> : null}
    </div>
  );
}
