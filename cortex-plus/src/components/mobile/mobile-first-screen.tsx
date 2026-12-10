"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { BookOpenCheck, Camera, ChevronRight, ScanLine, Zap } from "lucide-react";
import { FIRST_RUN_ANSWERS_KEY, parseAnswers } from "@/lib/platform/first-run";
import { GUEST_DOCUMENT_NEXT, holdGuestDocuments } from "@/lib/documents/guest-handoff";
import { DOCUMENT_UPLOAD_ACCEPT } from "@/lib/documents/upload-accept";
import { FIRST_STEP_SOLVE_HREF } from "@/lib/student/first-step";
import { FIRST_SCREEN_COPY, curriculumBody, firstScreenCreditLine, firstScreenSubline } from "@/lib/mobile/first-screen";

/**
 * Yeni öğrencinin ilk ekranı (10 Aralık 2026, T-1; mobil ana ekran, hiç hazırlığı yok). H1 "İlk dersini *birlikte*
 * kuralım.", ilk açılış cevaplarından tek satır, büyük "Notunu yükle" kartı ("Not seç" / "Fotoğraf çek"), iki satır kart
 * (hazır müfredat, tek soru çöz) ve kredi satırı. Seçilen dosya ya da fotoğraf sunucuya burada gitmez: cihazda bekletilir
 * ve kurulumun materyal adımına taşınır (evrensel yükleme motoru orada; belge kredisi orada düşer). Emoji yok.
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
}: {
  levelLabel: string;
  curriculumHref: string;
  giftGranted: boolean;
}) {
  const router = useRouter();
  const raw = useSyncExternalStore(noSubscribe, readAnswersRaw, () => null);
  const subline = firstScreenSubline(raw ? parseAnswers(raw) : null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const take = async (list: FileList | null) => {
    const files = list ? [...list] : [];
    if (!files.length || busy) return;
    setBusy(true);
    try {
      await holdGuestDocuments(files);
    } catch {
      /* saklanamazsa kurulum dosyayı yeniden sorar */
    }
    router.push(GUEST_DOCUMENT_NEXT);
  };

  return (
    <section className="cxm-first" aria-labelledby="cxm-first-title" data-mobile-first-screen>
      <h2 id="cxm-first-title" className="cxm-first-title">
        {FIRST_SCREEN_COPY.titleBefore}
        <em>{FIRST_SCREEN_COPY.titleEmphasis}</em>
        {FIRST_SCREEN_COPY.titleAfter}
      </h2>
      <p className="cxm-first-sub">{subline}</p>

      <div className="cxm-first-card">
        <span className="cxm-first-glow" aria-hidden />
        <span className="cxm-first-ring" aria-hidden />
        <strong className="cxm-first-card-title">{FIRST_SCREEN_COPY.noteTitle}</strong>
        <span className="cxm-first-card-body">{FIRST_SCREEN_COPY.noteBody}</span>
        <div className="cxm-first-actions">
          <button type="button" className="cxm-first-pick" disabled={busy} onClick={() => fileRef.current?.click()}>
            <ScanLine aria-hidden />
            {FIRST_SCREEN_COPY.pick}
          </button>
          <button type="button" className="cxm-first-camera" disabled={busy} onClick={() => cameraRef.current?.click()}>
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
      </div>

      <div className="cxm-first-rows">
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

      <p className="cxm-first-credit">
        <Zap aria-hidden />
        {firstScreenCreditLine(giftGranted)}
      </p>
    </section>
  );
}
