"use client";

import { useEffect, useId, useState } from "react";
import { MessageSquareQuote, X } from "lucide-react";
import {
  TESTIMONIAL_CONSENT_TEXT,
  TESTIMONIAL_LIMITS,
  TESTIMONIAL_PROMPT_LEAD,
  TESTIMONIAL_PROMPT_TITLE,
  TESTIMONIAL_WITHDRAW_HINT,
  testimonialBodyProblem,
  cleanTestimonialText,
} from "@/lib/feedback/testimonials";
import "@/styles/weekly-survey.css";
import "@/styles/testimonial-prompt.css";

type Phase = "hidden" | "open" | "sending" | "thanks";

export const TESTIMONIAL_PROMPT_COPY = {
  open: "Yaz",
  dismiss: "Şimdi değil",
  submit: "Gönder",
  bodyLabel: "Yorumun",
  bodyPlaceholder: "Örneğin: Notumu derse çevirince konuyu ilk kez gerçekten anladım.",
  nameLabel: "Adın (isteğe bağlı)",
  nameHint: "Yorumun gösterilirse altında adın ve sınavın yazar. Boş bırakırsan yalnız sınıfın yazar.",
  minorHint: "Yorumun gösterilirse altında adın değil, yalnız sınıfın yazar.",
  thanks: "Teşekkürler! Yorumun ekibe ulaştı.",
  thanksPublic: "Teşekkürler! Yorumun incelendikten sonra gösterilebilir.",
} as const;

/**
 * "Bir cümleyle anlat" kartı (11 Aralık 2026, L-4). Sınavlar sayfasında, en az 5 etkinlik bitiren ve hesabı 7 günden
 * eski öğrenciye bir kez; kararı sunucu verir. Asla ders ya da test sırasında değil. Önce tek satırlık şerit, "Yaz"a
 * basınca yorum alanı açılır. Gösterim izni ayrı ve işaretsiz gelir; ad yalnız 18 yaşından büyük beyanında sorulur.
 * "Şimdi değil" de kartı kalıcı kapatır. Okuma düşerse kart görünmez.
 */
export function TestimonialPromptCard() {
  const [phase, setPhase] = useState<Phase>("hidden");
  const [nameAllowed, setNameAllowed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [body, setBody] = useState("");
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentPublic, setSentPublic] = useState(false);
  const ids = useId();

  useEffect(() => {
    let alive = true;
    fetch("/api/feedback/testimonial", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { show?: boolean; nameAllowed?: boolean } | null) => {
        if (!alive || !payload?.show) return;
        setNameAllowed(payload.nameAllowed === true);
        setPhase("open");
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  async function send(payload: Record<string, unknown>, after: Phase) {
    setPhase("sending");
    setError(null);
    try {
      const res = await fetch("/api/feedback/testimonial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const answer = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; code?: string };
      if (!res.ok || !answer.ok) {
        if (res.status === 409) {
          setPhase("hidden");
          return;
        }
        setError(answer.code === "too_short" && answer.error ? answer.error : "Yorumun kaydedilemedi. Yeniden dene.");
        setPhase("open");
        return;
      }
      setPhase(after);
    } catch {
      setError("Bağlantı hatası. Yeniden dene.");
      setPhase("open");
    }
  }

  if (phase === "hidden") return null;

  if (phase === "thanks") {
    return (
      <section className="cp-survey cp-survey--thanks" role="status">
        <p>{sentPublic ? TESTIMONIAL_PROMPT_COPY.thanksPublic : TESTIMONIAL_PROMPT_COPY.thanks}</p>
      </section>
    );
  }

  const busy = phase === "sending";
  const cleaned = cleanTestimonialText(body, TESTIMONIAL_LIMITS.body);
  const ready = !testimonialBodyProblem(cleaned);

  if (!expanded) {
    return (
      <section className="cp-survey-strip cp-tm-strip" aria-label={TESTIMONIAL_PROMPT_TITLE}>
        <MessageSquareQuote className="cp-tm-strip-icon" aria-hidden />
        <p className="cp-survey-strip-text">
          <strong>{TESTIMONIAL_PROMPT_TITLE}</strong>
          <span>{TESTIMONIAL_PROMPT_LEAD}</span>
        </p>
        <button type="button" className="cp-survey-strip-go cp-tm-go" disabled={busy} onClick={() => setExpanded(true)}>
          {TESTIMONIAL_PROMPT_COPY.open}
        </button>
        <button
          type="button"
          className="cp-survey-close"
          aria-label={TESTIMONIAL_PROMPT_COPY.dismiss}
          disabled={busy}
          onClick={() => send({ dismiss: true }, "hidden")}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </section>
    );
  }

  return (
    <section className="cp-survey cp-tm" aria-labelledby={`${ids}-title`}>
      <header className="cp-survey-head">
        <div>
          <h2 id={`${ids}-title`} className="cp-survey-title">
            {TESTIMONIAL_PROMPT_TITLE}
          </h2>
          <p className="cp-survey-intro">{TESTIMONIAL_PROMPT_LEAD}</p>
        </div>
        <button
          type="button"
          className="cp-survey-close"
          aria-label={TESTIMONIAL_PROMPT_COPY.dismiss}
          disabled={busy}
          onClick={() => send({ dismiss: true }, "hidden")}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </header>

      <label className="cp-survey-q cp-survey-text">
        <span>{TESTIMONIAL_PROMPT_COPY.bodyLabel}</span>
        <textarea
          value={body}
          maxLength={TESTIMONIAL_LIMITS.body}
          rows={3}
          placeholder={TESTIMONIAL_PROMPT_COPY.bodyPlaceholder}
          onChange={(event) => setBody(event.target.value)}
        />
        <small className="cp-tm-count" aria-live="polite">
          {body.length}/{TESTIMONIAL_LIMITS.body}
        </small>
      </label>

      {nameAllowed ? (
        <div className="cp-survey-q cp-survey-text cp-tm-name">
          <label htmlFor={`${ids}-name`}>{TESTIMONIAL_PROMPT_COPY.nameLabel}</label>
          <input
            id={`${ids}-name`}
            type="text"
            value={name}
            maxLength={TESTIMONIAL_LIMITS.name}
            autoComplete="given-name"
            aria-describedby={`${ids}-name-hint`}
            onChange={(event) => setName(event.target.value)}
          />
          <small id={`${ids}-name-hint`} className="cp-tm-hint">
            {TESTIMONIAL_PROMPT_COPY.nameHint}
          </small>
        </div>
      ) : null}

      <div className="cp-tm-consent-wrap">
        <label className="cp-tm-consent">
          <input
            type="checkbox"
            checked={consent}
            aria-describedby={consent ? `${ids}-consent-hint` : undefined}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <span>{TESTIMONIAL_CONSENT_TEXT}</span>
        </label>
        {consent ? (
          <small id={`${ids}-consent-hint`} className="cp-tm-hint cp-tm-consent-hint">
            {nameAllowed ? TESTIMONIAL_WITHDRAW_HINT : `${TESTIMONIAL_PROMPT_COPY.minorHint} ${TESTIMONIAL_WITHDRAW_HINT}`}
          </small>
        ) : null}
      </div>

      {error ? (
        <p className="cp-survey-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="cp-survey-actions">
        <button type="button" className="cp-survey-later cp-tm-later" disabled={busy} onClick={() => send({ dismiss: true }, "hidden")}>
          {TESTIMONIAL_PROMPT_COPY.dismiss}
        </button>
        <button
          type="button"
          className="cp-survey-send cp-tm-send"
          disabled={!ready || busy}
          onClick={() => {
            setSentPublic(consent);
            void send({ body: cleaned, displayName: nameAllowed ? name.trim() || null : null, consent }, "thanks");
          }}
        >
          {busy ? "…" : TESTIMONIAL_PROMPT_COPY.submit}
        </button>
      </div>
    </section>
  );
}
