"use client";

import { useEffect, useRef, useState } from "react";
import { CortexMark } from "@/components/brand/cortex-mark";
import { RESUME_HAP, START_CARDS_ENDPOINT, WELCOME_HAPS, parseResume, welcomeLines, type ResumeOffer } from "@/lib/teacher/welcome";
import { useSmoothReveal } from "@/components/chat/teacher-v3/use-smooth-reveal";

/** Karşılamanın açılma hızı: kısa metin, bir saniyenin altında okunur (yanıtlardan hızlı). */
const WELCOME_CPS = 220;

/**
 * Öğretmen v3 karşılaması: küçük işaret, çerçevesiz selam ve sağa yaslı haplar. Metin bir kez kelime kelime açılır
 * (hareket azaltmada hemen); ekran okuyucu bütün metni baştan okur. Açılınca `start-cards` ucu bir kez istenir;
 * yanıtta `resume` varsa selamın altına onun cümlesi (solarak gelir) ve hapların en üstüne devam hapı gelir. İstek
 * düşerse ya da alan yoksa hiçbir şey değişmez.
 */
export function TeacherV3Welcome({
  firstName,
  prepTitle,
  minimal = false,
  disabled,
  onPick,
  onResume,
}: {
  firstName?: string | null;
  prepTitle?: string | null;
  /**
   * Uygulamada (10 Aralık 2026, mobil PR-6): ortada yalnız selam; adın harfleri bir kez kurdele renkleriyle boyanır
   * (hareket azaltmada düz). Haplar, gövde cümlesi ve devam isteği yok; bağlam kapsülün üstündeki şeritte.
   */
  minimal?: boolean;
  disabled?: boolean;
  onPick: (text: string) => void;
  onResume: (offer: ResumeOffer) => void;
}) {
  if (minimal) return <MinimalWelcome firstName={firstName} />;
  return <FullWelcome firstName={firstName} prepTitle={prepTitle} disabled={disabled} onPick={onPick} onResume={onResume} />;
}

function MinimalWelcome({ firstName }: { firstName?: string | null }) {
  const name = String(firstName ?? "").trim();
  const letters = [...name];
  return (
    <section className="cx-v3-welcome cxm-hello" aria-label="Karşılama" data-minimal-welcome>
      <h2 className="cxm-hello-text">
        <span className="sr-only">{name ? `Selam ${name}!` : "Selam!"}</span>
        <span aria-hidden>
          Selam
          {name ? " " : ""}
          <span className="cxm-hello-name">
            {letters.map((letter, index) => (
              <span key={index} className="cxm-hello-letter" style={{ ["--i" as string]: index }}>
                {letter}
              </span>
            ))}
          </span>
          !
        </span>
      </h2>
    </section>
  );
}

function FullWelcome({
  firstName,
  prepTitle,
  disabled,
  onPick,
  onResume,
}: {
  firstName?: string | null;
  prepTitle?: string | null;
  disabled?: boolean;
  onPick: (text: string) => void;
  onResume: (offer: ResumeOffer) => void;
}) {
  const [resume, setResume] = useState<ResumeOffer | null>(null);
  const [checking, setChecking] = useState(false);
  const resumeCheck = useRef<AbortController | null>(null);
  const lines = welcomeLines({ firstName, prepTitle });
  const reveal = useSmoothReveal(`${lines.hello}\n${lines.body}`, { animate: true, streaming: false, baseCps: WELCOME_CPS });

  useEffect(() => {
    let cancelled = false;
    fetch(START_CARDS_ENDPOINT, { cache: "no-store" })
      .then(async (response) => (response.ok ? ((await response.json()) as { resume?: unknown }) : null))
      .then((body) => {
        if (cancelled || !body) return;
        const offer = parseResume(body.resume);
        if (offer) setResume(offer);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      resumeCheck.current?.abort();
    };
  }, []);

  async function continueFrom(offer: ResumeOffer) {
    if (!offer.fromNote) return onResume(offer);
    if (resumeCheck.current) return;
    // Diğer sekmede izin kapanmış, öğrenci veya not değişmiş olabilir.
    // Eski metni yeni bir kullanıcı mesajına dönüştürme.
    const pending = new AbortController();
    resumeCheck.current = pending;
    setChecking(true);
    try {
      const response = await fetch(START_CARDS_ENDPOINT, { cache: "no-store", signal: pending.signal });
      const latest = response.ok ? parseResume((await response.json())?.resume) : null;
      if (pending.signal.aborted) return;
      if (latest?.fromNote && latest.conversationId === offer.conversationId && latest.prompt === offer.prompt) {
        onResume(latest);
      } else setResume(latest);
    } catch {
      if (!pending.signal.aborted) setResume(null);
    } finally {
      if (!pending.signal.aborted) setChecking(false);
      resumeCheck.current = null;
    }
  }

  const [hello = "", ...rest] = reveal.text.split("\n");
  return (
    <section className="cx-v3-welcome" aria-label="Karşılama">
      <span className="cx-v3-welcome-mark" aria-hidden>
        <CortexMark size={22} />
      </span>
      <p className="sr-only">{[lines.hello, resume?.line, lines.body].filter(Boolean).join(" ")}</p>
      <div className="cx-v3-welcome-text" aria-hidden>
        <p className="cx-v3-welcome-hello">{hello || " "}</p>
        {resume ? <p className="cx-v3-welcome-resume">{resume.line}</p> : null}
        <p className="cx-v3-welcome-body">{rest.join("\n")}</p>
      </div>
      <div className="cx-v3-haps" role="group" aria-label="Başlangıç önerileri" data-ready={reveal.done || undefined}>
        {resume ? (
          <button type="button" className="cx-v3-hap" data-resume disabled={disabled || checking} onClick={() => void continueFrom(resume)}>
            <span className="cx-v3-hap-arrow" aria-hidden>
              ↳
            </span>
            <span>{RESUME_HAP}</span>
          </button>
        ) : null}
        {WELCOME_HAPS.map((text) => (
          <button key={text} type="button" className="cx-v3-hap" disabled={disabled || checking} onClick={() => onPick(text)}>
            <span className="cx-v3-hap-arrow" aria-hidden>
              ↳
            </span>
            <span>{text}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
