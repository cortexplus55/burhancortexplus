"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Check, X } from "lucide-react";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { ReviewGradeButtons } from "@/components/parity/review-grade-buttons";
import { TrueFalseTruthLine } from "@/components/learning/true-false-truth-line";
import { examPrepHomeHref } from "@/lib/learning/exam-prep-hrefs";
import { trueFalseIndexes } from "@/lib/learning/lesson-chrome";
import type { RepairRound } from "@/lib/learning/targeted-repair";
import type { ReviewAnswerOutcome, ServedReviewItem } from "@/lib/learning/review-items";
import { feedback as playFeedback } from "@/lib/feedback/feedback";
import { announceStarsEarned } from "@/lib/stars/events";
import "@/styles/prep-review.css";
import { answerOptionState } from "@/lib/learning/answer-option";
import { AnswerOptionStatus } from "@/components/learning/answer-option-status";
import { useUiScopeOnPage } from "@/lib/ui-v2/use-in-scope";

/** Ekran metinleri tek yerde; bekçi test bunları okur. */
export const PREP_REVIEW_COPY = {
  title: "Bugünkü tekrar",
  empty: "Bugün tekrar yok. Yanlış yaptığın sorular ve dersin sınav noktaları ertesi gün burada.",
  done: "Bugünkü tekrar bitti",
  // Oturum 12 soruda biter; daha bekleyen varsa "bugünkü bitti" yalan olur (20 Ekim inceleme).
  roundDone: "Bu tur bitti",
  back: "Yoluna dön",
  check: "Kontrol et",
  next: "Sıradaki",
  finish: "Bitir",
  reveal: "Cevabı göster",
  ask: "Ne kadar hatırladın?",
  saveFailed: "Cevabın kaydedilemedi; yeniden dene.",
  retry: "Yeniden dene",
  gone: "Bu soru artık bugünkü listede değil.",
  multiHint: "Birden fazla yanıt seçebilirsin",
} as const;

/** Faz 4 — ücretsiz hedefli tekrar (Zayıf / Gelişiyor / tuzak konuların kayıtlı soruları). */
export const TARGETED_REVIEW_COPY = {
  title: "Eksik & Tuzak Soruları (Ücretsiz)",
  empty: "Bu konular için kayıtlı soru yok. Yanlış yaptığın sorular çözdükçe burada birikir.",
  done: "Hedefli tekrar bitti",
} as const;

/** Bekleme oyunu (5 Aralık 2026): içerik yazılırken bekleme kartında oynayan kısa tekrar. */
export const WAIT_REVIEW_COPY = {
  title: "Beklerken tekrar",
  done: "Tekrar tamam",
} as const;

type Feedback = ReviewAnswerOutcome & { picks: string[] };

/**
 * Günü gelen tekrarın oynatıcısı (20 Ekim 2026). Her seferde bir soru; not sunucuda (doğru cevap ve
 * açıklama cevaptan önce sayfada yok). Seçmeli soruda şık(lar) seçilip kontrol edilir; kart ve sözlü
 * cevapta önce hatırlanır, cevap açılır, "Hatırladın mı?" ile öğrenci kendini değerlendirir.
 * Ağ düşerse soru geçilmez: "yeniden dene". Tek çıkış ×. Kabuk zaten main öğesini veriyor; burası div
 * (20 Kasım 2026, iç içe main yok).
 */
export function PrepReviewSession({
  prepId,
  prepTitle,
  items,
  total,
  repair,
  practice = false,
  embedded = false,
}: {
  prepId: string;
  prepTitle: string;
  items: ServedReviewItem[];
  total: number;
  /** Hedefli tekrar: günü gelmemiş kayıtlı sorular da sorulur, takvim değişmez (kredi yok). */
  practice?: boolean;
  /** Yalnız hedefli turda, hazırlığın tamamlanmış kendi dersinin açık örneği. */
  repair?: RepairRound;
  /**
   * Bekleme oyunu: üretim bekleme kartının içinde oynar. Kapatma bağlantısı, sayfa başlığı, "kalan tekrar" yenilemesi
   * ve "Yoluna dön" yok (sayfadan ayrılmak içeriğin açılmasıdır); bitince tek satır. Başlıklar kartın h1/h2'sinin altında.
   */
  embedded?: boolean;
}) {
  // P10 (ui.v2.sik): ekran okuyucu durumu yalnız bayrak açıkken (kapalıyken DOM aynı).
  const sik = useUiScopeOnPage("sik");
  const copy = embedded
    ? { title: WAIT_REVIEW_COPY.title, empty: "", done: WAIT_REVIEW_COPY.done, roundDone: WAIT_REVIEW_COPY.done }
    : practice
    ? { title: TARGETED_REVIEW_COPY.title, empty: TARGETED_REVIEW_COPY.empty, done: TARGETED_REVIEW_COPY.done, roundDone: PREP_REVIEW_COPY.roundDone }
    : PREP_REVIEW_COPY;
  const router = useRouter();
  const home = examPrepHomeHref(prepId);
  const [index, setIndex] = useState(0);
  const [picks, setPicks] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [gone, setGone] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [finished, setFinished] = useState(false);
  const [right, setRight] = useState(0);
  const [tomorrowConfirmed, confirmTomorrow] = useState(false);
  const [answered, setAnswered] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);

  const close = embedded ? null : (
    <Link href={home} className="cp-review-close" aria-label="Kapat">
      <X className="h-5 w-5" aria-hidden />
    </Link>
  );
  const notebook = practice && !embedded ? (
    <Link href="/yanlislarim" prefetch={false} className="cp-review-btn">
      Tüm yanlışlarımı gör
    </Link>
  ) : null;
  const rootClass = embedded ? "cp-review cp-review--embedded" : "cp-review";

  if (embedded && (!items.length || finished)) {
    // Oyun bitti ya da soru yok: kart ısıtma kartlarıyla sürer; yalnız bitiş satırı kalır.
    if (!items.length) return null;
    return (
      <div className={rootClass} role="status">
        <p className="cp-review-wait-done">
          {answered > 0 ? `${copy.done} · ${answered} sorudan ${right} doğru` : copy.done}
        </p>
      </div>
    );
  }

  if (!items.length || finished) {
    // Hedefli turda takvim değişmez: yenileme aynı soruları getirir, "kalan" yok.
    const left = practice ? 0 : (remaining ?? Math.max(0, total - items.length));
    return (
      <div {...studioScreen(46)} className="cp-review">
        {close}
        <section className="cp-review-done" aria-live="polite">
          <h1>{items.length ? (left > 0 ? copy.roundDone : copy.done) : copy.title}</h1>
          <p>{items.length ? (answered > 0 ? `${answered} sorudan ${right} doğru · ${prepTitle}` : prepTitle) : copy.empty}</p>
          <div className="cp-review-actions">
            {items.length && left > 0 ? (
              <button type="button" className="cp-review-btn cp-review-btn--primary" onClick={() => router.refresh()}>
                Kalan {left} tekrar · Devam et
              </button>
            ) : null}
            <Link href={home} className={items.length && left > 0 ? "cp-review-btn" : "cp-review-btn cp-review-btn--primary"}>
              {PREP_REVIEW_COPY.back}
            </Link>
            {notebook}
          </div>
        </section>
      </div>
    );
  }

  const item = items[index];
  const last = index + 1 >= items.length;
  const round = practice && !embedded && repair && index < repair.count ? repair : null;
  const decided = round && feedback && index + 1 === round.count && answered === round.count;
  const foundation = decided && right === 0 && (round.count > 1 || round.repeated);
  const nextStep = !decided ? null : right === round.count
    ? "Kontrolü tamamladın. Yoluna devam edebilirsin."
    : foundation ? "Önce kayıtlı dersindeki temel anlatıma dön."
    : tomorrowConfirmed ? "Zorlandığın soru yarınki tekrarında."
    : "Tekrar tarihini yolunda kontrol edebilirsin.";
  const settled = Boolean(feedback) || gone;
  // Doğru/yanlış sorusu (şıklar "Doğru" ve "Yanlış"): önermenin gerçek değeri doğru şıktan okunur.
  const tf = item.mode === "choice" ? trueFalseIndexes(item.options) : null;
  const tfTruth =
    tf && item.mode === "choice" && feedback?.correctAnswers?.length === 1
      ? feedback.correctAnswers[0] === item.options[tf.right]
      : null;

  async function send(body: { pick?: string | string[]; recalled?: boolean; quality?: 1 | 4 | 5 }) {
    if (sending || settled) return;
    setSending(true);
    setFailed(false);
    try {
      const res = await fetch("/api/learning/exam-prep/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId, itemId: item.id, ...body, ...(practice || embedded ? { practice: true } : {}) }),
      });
      // Başka bir sekmede bitmiş ya da günü değişmiş: soru geçilir, hata ekranı yok.
      if (res.status === 404 || res.status === 409) {
        setGone(true);
        return;
      }
      if (!res.ok) {
        setFailed(true);
        return;
      }
      const data = (await res.json()) as ReviewAnswerOutcome & { stars?: number };
      setFeedback({ ...data, picks: Array.isArray(body.pick) ? body.pick : body.pick ? [body.pick] : [] });
      // Seçmeli soruda ses ve titreşim; kartta (hatırladım/hatırlamadım) öğrencinin kendi değerlendirmesi: ses yok.
      if (item.mode === "choice") playFeedback(data.correct ? "correct" : "wrong");
      // Günün son tekrarı: +10 yıldız; kutlama katmanı sesi ve gerekirse seviye/hedef kartını çalar.
      if (typeof data.stars === "number" && data.stars > 0) announceStarsEarned(data.stars);
      setAnswered((value) => value + 1);
      if (data.correct) setRight((value) => value + 1);
      else if (round && data.status === "active" && data.dueOn === round.tomorrow) confirmTomorrow(true);
      if (typeof data.remaining === "number") setRemaining(data.remaining);
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  }

  function advance() {
    if (last) {
      setFinished(true);
      return;
    }
    setIndex(index + 1);
    setPicks([]);
    setRevealed(false);
    setFeedback(null);
    setGone(false);
    setFailed(false);
  }

  function toggle(option: string) {
    if (settled || item.mode !== "choice") return;
    if (!item.multi) {
      setPicks([option]);
      return;
    }
    setPicks((current) => (current.includes(option) ? current.filter((value) => value !== option) : [...current, option]));
  }

  const pct = Math.round(((index + (settled ? 1 : 0)) / items.length) * 100);

  const Kicker = embedded ? "h3" : "h1";
  const Prompt = embedded ? "h4" : "h2";

  return (
    <div {...studioScreen(item.mode === "recall" ? 47 : 46)} className={rootClass}>
      {close}
      <header className="cp-review-head">
        <Kicker className="cp-review-kicker">{copy.title}</Kicker>
        <p className="cp-review-count">
          {index + 1} / {items.length}
        </p>
      </header>
      <div className="cp-review-progress" aria-hidden>
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="cp-review-chips">
        {embedded ? null : <span className="cp-review-chip">{item.sourceLabel}</span>}
        {item.reasonLabel && !embedded ? <span className="cp-review-chip cp-review-chip--exam">{item.reasonLabel}</span> : null}
        {item.topicLabel ? <span className="cp-review-chip">{item.topicLabel}</span> : null}
      </div>

      {round && index === 0 && (
        <details className="cp-review-feedback" open={!feedback}>
          <summary className="cp-review-kicker">2 dakikalık ücretsiz tur · Çözümlü örnek</summary>
          <RichBody text={round.example.prompt} topicHint={item.topicLabel ?? ""} />
          <div className="cp-review-explain">
            <RichBody text={round.example.solution} topicHint={item.topicLabel ?? ""} />
          </div>
        </details>
      )}
      {item.mode === "choice" ? (
        <>
          <Prompt className="cp-review-prompt">
            <RichBody text={item.prompt} topicHint={item.topicLabel ?? ""} />
          </Prompt>
          {item.multi ? <p className="cp-review-hint">{PREP_REVIEW_COPY.multiHint}</p> : null}
          <div className="cp-review-options" role={item.multi ? "group" : "radiogroup"} aria-label="Şıklar">
            {item.options.map((option, optionIndex) => {
              const picked = picks.includes(option);
              const isAnswer = Boolean(feedback?.correctAnswers?.includes(option));
              const tone = feedback
                ? isAnswer
                  ? " is-right"
                  : picked
                    ? " is-wrong"
                    : ""
                : picked
                  ? " is-picked"
                  : "";
              const why = feedback?.optionWhy?.[option];
              return (
                <div key={option}>
                  <button
                    type="button"
                    role={item.multi ? "checkbox" : "radio"}
                    aria-checked={picked}
                    className={`cp-review-option${tone}`}
                    disabled={settled || sending}
                    onClick={() => toggle(option)}
                    // P10 (ui.v2.sik): ortak şık kancası.
                    data-cx-option={answerOptionState({ revealed: Boolean(feedback), selected: picked, correct: isAnswer, multi: item.multi })}
                  >
                    <AnswerOptionStatus
                      state={answerOptionState({ revealed: Boolean(feedback), selected: picked, correct: isAnswer, multi: item.multi })}
                      on={sik}
                    />
                    <span className="cp-review-option-mark" aria-hidden data-cx-letter="">
                      {feedback && isAnswer ? (
                        <Check className="h-4 w-4" />
                      ) : feedback && picked ? (
                        <X className="h-4 w-4" />
                      ) : (
                        String.fromCharCode(65 + optionIndex)
                      )}
                    </span>
                    <span className="cp-review-option-text">
                      <RichBody text={option} topicHint={item.topicLabel ?? ""} />
                    </span>
                  </button>
                  {why && (isAnswer || picked) ? <p className="cp-review-why">{why}</p> : null}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="cp-review-card">
          <p className="cp-review-card-label">Soru</p>
          <div className="cp-review-card-front">
            <RichBody text={item.front} topicHint={item.topicLabel ?? ""} />
          </div>
          {revealed ? (
            <div className="cp-review-card-back">
              <RichBody text={item.back} topicHint={item.topicLabel ?? ""} />
            </div>
          ) : null}
        </div>
      )}

      {feedback ? (
        <div className="cp-review-feedback">
          <p className={`cp-review-line ${feedback.correct ? "is-right" : "is-wrong"}`} role="status">
            {feedback.correct ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
            {feedback.line}
          </p>
          {/* Doğru/yanlış sorusunda yanlış cevap: önermenin gerçek değeri açıklamanın hemen üstünde (1 Aralık 2026). */}
          {!feedback.correct && tfTruth != null ? <TrueFalseTruthLine truth={tfTruth} /> : null}
          {feedback.corrected ? (
            <div className="cp-review-corrected">
              <strong>Doğru ifade:</strong> <RichBody text={feedback.corrected} />
            </div>
          ) : null}
          {feedback.explanation ? (
            <div className="cp-review-explain">
              <RichBody text={feedback.explanation} topicHint={item.topicLabel ?? ""} />
            </div>
          ) : null}
        </div>
      ) : null}

      {nextStep ? <p className="cp-review-hint" role="status">{nextStep}</p> : null}
      {gone ? (
        <p className="cp-review-corrected" role="status">
          {PREP_REVIEW_COPY.gone}
        </p>
      ) : null}

      {failed ? (
        <p className="cp-review-error" role="alert">
          {PREP_REVIEW_COPY.saveFailed}
        </p>
      ) : null}

      {item.mode === "recall" && revealed && !settled ? <p className="cp-review-ask">{PREP_REVIEW_COPY.ask}</p> : null}

      <div className="cp-review-actions">
        {foundation && round ? (
          <Link href={round.lessonHref} prefetch={false} className="cp-review-btn cp-review-btn--primary">
            Temele dön · 0 Kredi
          </Link>
        ) : null}
        {settled ? (
          <button type="button" className={foundation ? "cp-review-btn" : "cp-review-btn cp-review-btn--primary"} onClick={advance}>
            {last ? PREP_REVIEW_COPY.finish : PREP_REVIEW_COPY.next}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        ) : item.mode === "choice" ? (
          <button
            type="button"
            className="cp-review-btn cp-review-btn--primary"
            disabled={!picks.length || sending}
            onClick={() => void send({ pick: item.multi ? picks : picks[0] })}
          >
            {failed ? PREP_REVIEW_COPY.retry : sending ? "Kontrol ediliyor…" : PREP_REVIEW_COPY.check}
          </button>
        ) : !revealed ? (
          <button type="button" className="cp-review-btn cp-review-btn--primary" onClick={() => setRevealed(true)}>
            {PREP_REVIEW_COPY.reveal}
          </button>
        ) : (
          <ReviewGradeButtons
            preview={item.sm2Preview}
            disabled={sending}
            onGrade={(quality) => void send({ recalled: quality >= 4, quality })}
          />
        )}
      </div>
      {notebook ? <div className="cp-review-actions">{notebook}</div> : null}
    </div>
  );
}
