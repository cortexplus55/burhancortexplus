"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { BookOpenCheck, Camera, ChevronRight, PenLine, ScanLine, Zap } from "lucide-react";
import { FIRST_RUN_ANSWERS_KEY, detailOf, parseAnswers } from "@/lib/platform/first-run";
import { GUEST_DOCUMENT_NEXT, holdGuestDocuments } from "@/lib/documents/guest-handoff";
import { DOCUMENT_UPLOAD_ACCEPT } from "@/lib/documents/upload-accept";
import { openTeacherInput } from "@/lib/ui/home-events";
import { FIRST_STEP_SOLVE_HREF, FIRST_STEP_UPLOAD_HREF } from "@/lib/student/first-step";
import { FIRST_SCREEN_COPY, curriculumBody, firstScreenCreditLine, firstScreenSubline, FIRST_SCREEN_EXTRAS, SAMPLE_BOARD_HREF, SAMPLE_LESSON_HREF, topicChips, topicSetupHref } from "@/lib/mobile/first-screen";

/**
 * Yeni öğrencinin ilk ekranı (10 Aralık 2026, T-1; mobil ana ekran, hiç hazırlığı yok). H1 "İlk dersini *birlikte*
 * kuralım.", ilk açılış cevaplarından tek satır, büyük "Notunu yükle" kartı ("Not seç" / "Fotoğraf çek"), iki satır kart
 * (hazır müfredat, tek soru çöz) ve kredi satırı. Seçilen dosya ya da fotoğraf sunucuya burada gitmez: cihazda bekletilir
 * ve kurulumun materyal adımına taşınır. Sınavsız öğrenci önce “Konunu yaz”ı görür. Bu yolda hem konu hem de
 * dosya ve kamera aynı öğretmen sohbetine bağlanır.
 */

/** İlk açılış cevaplarının ham kaydı; sunucuda ve hidrasyonda null (ekran yalnız ikinci cümleyle başlar). */
function readAnswersRaw(): string | null {
  try {
    return window.localStorage.getItem(FIRST_RUN_ANSWERS_KEY);
  } catch {
    return null;
  }
}
const noSubscribe = () => () => undefined;

export function MobileFirstScreen({
  levelLabel,
  curriculumHref,
  giftGranted,
  general = false,
  learningGoal,
  suggestions,
  extras = false,
}: {
  levelLabel: string;
  curriculumHref: string;
  giftGranted: boolean;
  general?: boolean;
  learningGoal?: string | null;
  suggestions?: string[];
  /** U1 (bayrak ui.v2.ilkdeneyim): konu kutusu, ders çipleri, fotoğraf ipucu ve "Örneği dene". */
  extras?: boolean;
}) {
  const router = useRouter();
  const raw = useSyncExternalStore(noSubscribe, readAnswersRaw, () => null);
  const answers = raw ? parseAnswers(raw) : null;
  // Hesaptaki hedef öncelikli. Aynı telefonu kullanan başka öğrencinin sınavını veya konu çiplerini gösterme.
  const sameGoal = !learningGoal || (answers && detailOf(answers)?.learningGoal === learningGoal);
  const examAnswers = general || answers?.goal === "genel" || !sameGoal ? null : answers;
  const subline = general ? FIRST_SCREEN_COPY.generalInvite : firstScreenSubline(examAnswers);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [topic, setTopic] = useState("");
  const topicRef = useRef<HTMLInputElement | null>(null);
  const chips = extras && !general ? topicChips(examAnswers, suggestions) : [];
  const chooseNote = (kind: "dosya" | "kamera") => {
    if (general) {
      if (!openTeacherInput(kind)) router.push(`/ogretmen?gonder=${kind}`);
    } else {
      (kind === "dosya" ? fileRef : cameraRef).current?.click();
    }
  };
  const startTopic = () => {
    const href = topicSetupHref(topic);
    if (href) router.push(href);
  };

  const take = async (list: FileList | null) => {
    const files = list ? [...list] : [];
    if (!files.length || busy) return;
    setBusy(true);
    try {
      await holdGuestDocuments(files);
    } catch {
      /* saklanamazsa kurulum dosyayı yeniden sorar */
    }
    const singlePdf = files.length === 1 && /\.pdf$/i.test(files[0].name) &&
      (!files[0].type || files[0].type === "application/pdf");
    router.push(singlePdf ? FIRST_STEP_UPLOAD_HREF : GUEST_DOCUMENT_NEXT);
  };

  return (
    <section {...studioScreen(general ? 4 : 2)} className="cxm-first" aria-labelledby="cxm-first-title" data-mobile-first-screen>
      {general && <span className="v2-gem v2-gem-13" aria-hidden />}
      <h2 id="cxm-first-title" className="cxm-first-title">
        {general ? <>Neyi <em>merak ettin?</em></> : <>{FIRST_SCREEN_COPY.titleBefore}<em>{FIRST_SCREEN_COPY.titleEmphasis}</em>{FIRST_SCREEN_COPY.titleAfter}</>}
      </h2>
      <p className="cxm-first-sub">{subline}</p>

      {general ? (
        <Link
          href={curriculumHref}
          className="cxm-first-row"
          onClick={(event) => {
            if (openTeacherInput("yaz")) event.preventDefault();
          }}
        >
          <span className="cxm-first-row-icon" aria-hidden>
            <PenLine />
          </span>
          <span className="cxm-first-row-text">
            <strong>Konunu yaz</strong>
            <span>Bir örnekle başla</span>
          </span>
          <ChevronRight className="cxm-first-row-go" aria-hidden />
        </Link>
      ) : null}

      <div className="cxm-first-card" aria-busy={busy}>
        <span className="cxm-first-glow" aria-hidden />
        <span className="cxm-first-ring" aria-hidden />
        {!general && (
          <div className="cxm-paper-sample" aria-hidden="true">
            <span>Defterinden</span>
            <strong>√72 = ?</strong>
            <span>Hangi tam kareyi ayırabilirim?</span>
          </div>
        )}
        <strong className="cxm-first-card-title">{general ? "Notunu paylaş" : FIRST_SCREEN_COPY.noteTitle}</strong>
        <span className="cxm-first-card-body" role="status">
          {busy ? "Notun hazırlanıyor…" : general ? "PDF veya defter fotoğrafı" : FIRST_SCREEN_COPY.noteBody}
        </span>
        <div className="cxm-first-actions">
          <button type="button" className="cxm-first-pick" disabled={busy} onClick={() => chooseNote("dosya")}>
            <ScanLine aria-hidden />
            {FIRST_SCREEN_COPY.pick}
          </button>
          <button type="button" className="cxm-first-camera" disabled={busy} onClick={() => chooseNote("kamera")}>
            <Camera aria-hidden />
            {FIRST_SCREEN_COPY.camera}
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept={DOCUMENT_UPLOAD_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => void take(event.currentTarget.files)}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => void take(event.currentTarget.files)}
        />
        {extras ? <span className="cxm-first-tip">{FIRST_SCREEN_EXTRAS.photoTip}</span> : null}
      </div>

      {extras && !general ? (
        <form
          className="cxm-first-topic"
          onSubmit={(event) => {
            event.preventDefault();
            startTopic();
          }}
        >
          <label htmlFor="cxm-first-topic-input" className="cxm-first-topic-label">
            {FIRST_SCREEN_EXTRAS.topicLabel}
          </label>
          <div className="cxm-first-topic-row">
            <input
              ref={topicRef}
              id="cxm-first-topic-input"
              type="text"
              value={topic}
              maxLength={120}
              autoComplete="off"
              placeholder={FIRST_SCREEN_EXTRAS.topicPlaceholder}
              onChange={(event) => setTopic(event.target.value)}
            />
            <button type="submit" disabled={topicSetupHref(topic) === null}>
              {FIRST_SCREEN_EXTRAS.topicStart}
            </button>
          </div>
          {chips.length ? (
            <div className="cxm-first-chips">
              {chips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="cxm-first-chip"
                  aria-pressed={topic.startsWith(`${chip}: `)}
                  onClick={() => {
                    setTopic(`${chip}: `);
                    topicRef.current?.focus();
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>
          ) : null}
        </form>
      ) : null}

      <div className="cxm-first-rows">
        {!general ? (
          <Link href={curriculumHref} className="cxm-first-row">
            <span className="cxm-first-row-icon" aria-hidden>
              <BookOpenCheck />
            </span>
            <span className="cxm-first-row-text">
              <strong>{FIRST_SCREEN_COPY.curriculumTitle}</strong>
              <span>{curriculumBody(levelLabel)}</span>
            </span>
            <ChevronRight className="cxm-first-row-go" aria-hidden />
          </Link>
        ) : null}
        <Link href={FIRST_STEP_SOLVE_HREF} className="cxm-first-row">
          <span className="cxm-first-row-icon" aria-hidden>
            <Camera />
          </span>
          <span className="cxm-first-row-text">
            <strong>{FIRST_SCREEN_COPY.solveTitle}</strong>
            <span>{FIRST_SCREEN_COPY.solveBody}</span>
          </span>
          <ChevronRight className="cxm-first-row-go" aria-hidden />
        </Link>
      </div>

      {extras ? (
        <div className="cxm-first-sample" role="group" aria-label={FIRST_SCREEN_EXTRAS.sampleTitle}>
          <strong className="cxm-first-sample-title">{FIRST_SCREEN_EXTRAS.sampleTitle}</strong>
          <Link href={SAMPLE_LESSON_HREF} className="cxm-first-sample-link">
            {FIRST_SCREEN_EXTRAS.sampleLesson}
            <span>{FIRST_SCREEN_EXTRAS.sampleCost}</span>
          </Link>
          <Link href={SAMPLE_BOARD_HREF} className="cxm-first-sample-link">
            {FIRST_SCREEN_EXTRAS.sampleBoard}
            <span>{FIRST_SCREEN_EXTRAS.sampleCost}</span>
          </Link>
        </div>
      ) : null}

      <p className="cxm-first-credit">
        <Zap aria-hidden />
        {firstScreenCreditLine(giftGranted)}
      </p>
    </section>
  );
}
