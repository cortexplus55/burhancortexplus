"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { multiPartialPercent, sameOptionSet, selectedOptions, type PublicQuizQuestion } from "@/lib/learning/exam-quiz";
import { mapToOptions, matchOption } from "@/lib/learning/option-match";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { CoachLine, StreakBadge } from "@/components/learning/coach-chrome";
import type { Mood } from "@/lib/learning/session-signals";
import { VOIDED_FIXED_LINE, VOIDED_LINE } from "@/lib/learning/question-report/copy";
import { feedback } from "@/lib/feedback/feedback";
import { wrongPickCoaching } from "@/lib/learning/tutor-rhythm";
import { useStepEnter } from "@/lib/ui/use-step-enter";
import "@/styles/question-report.css";
import { EmojiLabel } from "@/components/ui/emoji-label";

export function ExamQuizPlay({
  questions,
  index,
  value,
  onChange,
  onContinue,
  continueLabel,
  disabled,
  examMode = false,
  challenge = false,
  onReveal,
  report,
  twin,
  twoOption,
  locked = false,
  answeredBefore = false,
  plannedTotal,
  streakBefore = 0,
  usedHint = false,
  mood = null,
  serverCheck = false,
  checkError = null,
  finishError,
  eliminated,
  instantReveal = false,
  stepMotion = false,
}: {
  questions: PublicQuizQuestion[];
  index: number;
  value: unknown;
  onChange: (value: string | string[]) => void;
  onContinue: () => void;
  continueLabel: string;
  disabled?: boolean;
  /** Yazılı deneme: cevap sırasında doğru/yanlış ve açıklama yok. */
  examMode?: boolean;
  challenge?: boolean;
  /** "Kontrol et": cevap kilitlendi (20 Ekim 2026). Bundan sonraki eğitmen yardımı ipucu sayılmaz. */
  onReveal?: () => void;
  /**
   * "🚩 Soruda Hata Bildir" (Paket J2 #10). Faz 5 §3.1 (19 Kasım 2026): her soru kartının SAĞ ÜSTÜNDE, cevaptan önce
   * de; dokununca modal açılır.
   */
  report?: (index: number) => ReactNode;
  /** "🔥 İkiz soru" (Paket J3 #12): yanlış cevabın açıklamasının altında. */
  twin?: (index: number) => ReactNode;
  /** "🤔 İki şık arasında kaldım" (Paket J3 #12): cevap kilitlenmeden önce, şıkların altında. */
  twoOption?: (index: number) => ReactNode;
  /** Soru daha önce "Kontrol et" ile kilitlendi (sayfa yenilense de): açıklama açık, şık değişmez. */
  locked?: boolean;
  /**
   * Kilit bu oturumdan değil, daha önceki bir çalışmadan (kaldığı yerden açılan test). 28 Kasım 2026 (P0): canlıda
   * 11 gün önce kilitlenmiş cevap, açılışta sonucuyla geldi; ekran bunu söylemediği için "B'yi seçtim, A kırmızı oldu"
   * diye okundu. Şıkların üstünde not çıkar.
   */
  answeredBefore?: boolean;
  /** Akışla gelen testte sözü verilen soru sayısı: sayaç "1 / 4" ile başlayıp "2 / 5" olmasın. */
  plannedTotal?: number;
  /** Bu sorudan önce art arda doğru sayısı (7 Kasım 2026, koç katmanı): rozet ve koç cümlesi buna bakar. */
  streakBefore?: number;
  /** Bu soruda "İki şık arasında kaldım" ipucu alındı: koç bunu söyler. */
  usedHint?: boolean;
  /** Bugünkü ruh hali: yanlış cevaptaki koç cümlesi buna göre (8 Kasım 2026). */
  mood?: Mood | null;
  /**
   * Faz 2 (madde 7.3): sorular anahtarsız geldi; "Kontrol et" sunucuda (`answer-check`) çözülür, anahtar o soru için
   * sonradan eklenir. O arada "Kontrol ediliyor…" görünür.
   */
  serverCheck?: boolean;
  /** Sunucu kontrolü düştüyse öğrenciye kısa cümle. */
  checkError?: string | null;
  /** Son kaydın yanıtı alınamadıysa aynı düğme aynı cevapları yeniden gönderir. */
  finishError?: string | null;
  /** "İki Şık Arasında Kaldım" ile elenen çeldiriciler (Faz 5 §3.1): üstü çizili, seçilemez. */
  eliminated?: readonly string[];
  /** Tanışma testinde şık ve açıklama açılınca eylem çubuğu dokunuş sırasında kaymasın. */
  instantReveal?: boolean;
  /** Sinematik soru geçişi (5 Aralık 2026): yeni soru sağdan kayarak gelir. Yalnız yol testinde verilir. */
  stepMotion?: boolean;
}) {
  const [revealed, setRevealed] = useState(locked);
  const [acting, setActing] = useState(false);
  const question = questions[index];
  const retryMessage = disabled ? null : finishError;
  const busy = disabled || (acting && !retryMessage);
  const errorId = useId();
  const actionBar = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!retryMessage) return;
    // Kısa ekranlarda eylem çubuğu sabit değil. Mesaj ve düğme birlikte görünsün.
    actionBar.current?.scrollIntoView?.({ block: "center", behavior: "instant" });
    actionBar.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [retryMessage]);

  // Soru değişimini ilk etkileşimden önce uygula. Geciken bir sıfırlama,
  // geri yüklenen yanıttaki ilk “Kontrol et” dokunuşunu geri almamalı.
  useLayoutEffect(() => {
    setRevealed(locked);
  }, [index, locked]);

  const selected = selectedOptions(value);
  const selectedKey = selected.join("|");
  const optionsRef = useRef<HTMLDivElement | null>(null);
  const stemRef = useRef<HTMLHeadingElement | null>(null);
  // Soru kökü ve şıklar kayar; sayaç, ilerleme çubuğu ve "Kontrol et" çubuğu yerinde durur.
  useStepEnter(() => [stemRef.current, optionsRef.current], index, stepMotion);
  const twoSlotRef = useRef<HTMLDivElement | null>(null);
  const seenSelection = useRef({ index, key: selectedKey });
  /*
    Yapışkan "Kontrol et / Devam et" çubuğu (.cp-quiz-action-bar) telefonda son şıkları ve
    "İki şık arasında kaldım" çipini örtüyordu (6 Kasım 2026, 375×812). Öğrenci şık seçince çip,
    cevap kilitlenince şıklar çubuğun üstüne kaydırılır; yalnız gerekirse ("nearest"), çubuğun payı
    CSS scroll-padding-bottom ile. Açılışta (kayıttan gelen seçim) kaydırılmaz.
  */
  useEffect(() => {
    const seen = seenSelection.current;
    seenSelection.current = { index, key: selectedKey };
    if (seen.index !== index || seen.key === selectedKey || !selectedKey || revealed) return;
    revealInView(twoSlotRef.current ?? optionsRef.current, instantReveal);
  }, [index, selectedKey, revealed, instantReveal]);
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const feedbackOpen = !examMode && revealed && Array.isArray(question?.correct) && question.correct.length > 0;
  /*
    Açıklama kartı (28 Kasım 2026, telefon): "Kontrol et"ten sonra kaydırma şıklara yapılıyordu; anahtar sunucudan
    gelince açılan "Açıklama" kartı yapışkan "Devam et" çubuğunun altında kalıyordu. Kart açılınca kendisi görünür
    alana gelir: sığıyorsa altı çubuğun en az 28 px üstünde, sığmıyorsa başı ekranın üstünde (CSS `scroll-margin`).
    Kayıttan kilitli açılan soruda (yenileme) kaydırılmaz.
  */
  const wasOpen = useRef({ index, open: feedbackOpen && locked });
  useEffect(() => {
    const before = wasOpen.current;
    wasOpen.current = { index, open: feedbackOpen };
    // Başka soruya geçişte (kilitli soruya geri dönüş dahil) kaydırma yok; yalnız bu soruda kart yeni açıldıysa.
    if (feedbackOpen && !before.open && before.index === index) revealInView(feedbackRef.current, instantReveal);
  }, [feedbackOpen, index, instantReveal]);

  /*
    Ses ve titreşim (5 Aralık 2026, oyunlaştırma): yalnız bu oturumda "Kontrol et"e basılan soru için, sonuç belli olunca
    bir kez (sunucuda notlanan soruda anahtar cevaptan sonra gelir). Kayıttan kilitli açılan ya da geri dönülen soru çalmaz.
  */
  const pendingFeedbackRef = useRef<number | null>(null);
  useEffect(() => {
    if (pendingFeedbackRef.current !== index || !feedbackOpen || !question) return;
    pendingFeedbackRef.current = null;
    if (question.voided) return;
    const chosen = mapToOptions(question.options, selectedOptions(value));
    const right = mapToOptions(question.options, Array.isArray(question.correct) ? question.correct : []);
    feedback(sameOptionSet(chosen, right) ? "correct" : "wrong");
  }, [feedbackOpen, index, question, value]);

  if (!question) return null;

  /*
    Şık kimliği (28 Kasım 2026, P0 "B'yi işaretledim, A kırmızı oldu"): seçim ve doğru şık ekranda birebir metinle
    (`includes`) karşılaştırılıyordu; süzgeçten geçmiş ve ham metin, boşluk ya da Unicode farkı renkleri kaydırıyordu.
    Artık ikisi de ekrandaki şık metnine çevrilir (`mapToOptions`); renk, sonuç ve notlama aynı şıkka bakar.
  */
  const shownSelected = mapToOptions(question.options, selected);
  const shownCorrect = Array.isArray(question.correct) ? mapToOptions(question.options, question.correct) : [];
  const isOn = (option: string) => shownSelected.includes(option);
  const hasCorrect = shownCorrect.length > 0;
  const isCorrect = hasCorrect ? sameOptionSet(shownSelected, shownCorrect) : false;
  // Çok cevaplıda kısmi puan, kıyas ürünündeki gibi: (doğru seçilen − yanlış seçilen) / doğru sayısı.
  const partial = hasCorrect && question.multi ? multiPartialPercent(shownSelected, shownCorrect) : 0;
  // Yanlış seçilen şıkkın koçluk satırı açıklamanın başında (29 Kasım 2026, Özel Ders Hocası Yükseltmesi).
  const coaching = hasCorrect && !isCorrect && !question.voided ? wrongPickCoaching(question.options, question.optionWhy, shownSelected, shownCorrect) : [];
  const coached = new Set(coaching.map((row) => row.option));
  // Seri: bu cevap dahil art arda doğru (yanlışta sıfırlanır; rozet kırılınca sessizce kaybolur, azar yok).
  const streakNow = isCorrect ? streakBefore + 1 : 0;

  function pick(option: string) {
    if (!examMode && revealed) return;
    if (question.multi) {
      onChange(isOn(option) ? shownSelected.filter((item) => item !== option) : [...shownSelected, option]);
      return;
    }
    onChange(option);
  }

  const finishing = index + 1 >= questions.length && (examMode || revealed);
  function handleAction() {
    if (busy) return;
    if (!examMode && (hasCorrect || serverCheck) && !revealed) {
      setRevealed(true);
      onReveal?.();
      // Ses ve titreşim (5 Aralık 2026; 26 Kasım'daki dokunsal geri bildirimi de kapsar): bu sekmede kilitlenen soru için,
      // sonuç belli olunca bir kez. Sunucuda notlanan soruda anahtar cevaptan sonra gelir; o an çalar.
      pendingFeedbackRef.current = index;
      return;
    }
    if (finishing) setActing(true);
    onContinue();
  }

  const showFeedback = !examMode && revealed && hasCorrect;
  const awaitingKey = !examMode && revealed && !hasCorrect && serverCheck;
  const progress = ((index + (revealed ? 1 : 0)) / Math.max(1, questions.length)) * 100;
  const finishLabel =
    continueLabel.toLocaleLowerCase("tr-TR").includes("bitir") || index + 1 >= questions.length
      ? index + 1 >= questions.length && revealed
        ? "Testi bitir"
        : continueLabel
      : continueLabel;

  return (
    <div {...studioScreen(challenge ? 48 : examMode ? 41 : 37)} className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <span className="px-3 py-1 rounded-full border border-[var(--cp-border)] bg-[var(--cp-surface)] text-xs font-semibold text-[var(--cp-text)]">
          Soru {index + 1} / {Math.max(questions.length, plannedTotal ?? 0)}
        </span>
        <div className="flex items-center gap-2">
          {showFeedback ? <StreakBadge streak={streakNow} /> : null}
          {report && !examMode ? <div className="cp-quiz-report-slot">{report(index)}</div> : null}
        </div>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--cp-surface-2)]"
        role="progressbar"
        aria-label="Soru ilerlemesi"
        aria-valuenow={Math.round(progress)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full bg-[var(--cp-action)] transition-[width] duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>

      <h2 ref={stemRef} className="text-lg sm:text-xl font-semibold text-[var(--cp-text)] leading-relaxed">
        <RichBody text={question.text} />
      </h2>
      {/* kıyas ürünündeki gibi kökün hemen altında (17 Ekim 2026). */}
      {question.multi ? <p className="cp-quiz-multi-hint">Birden fazla yanıt seçebilirsin</p> : null}
      {answeredBefore && revealed && !examMode && shownSelected.length ? (
        <p className="cp-quiz-answered-before" role="note" data-testid="answered-before">
          {answeredBeforeLine(shownSelected.map((option) => String.fromCharCode(65 + question.options.indexOf(option))))}
        </p>
      ) : null}

      <div ref={optionsRef} className="space-y-3"
        data-short-options={challenge && !revealed && question.options.length <= 4 && question.options.every((option) => option.length <= 5) ? "" : undefined}
        role={question.multi ? "group" : "radiogroup"}>
        {question.options.map((option, optionIndex) => {
          const selectedThis = isOn(option);
          const isThisCorrect = hasCorrect && shownCorrect.includes(option);
          // Çok cevaplıda kaçırılan doğru amber; tek seçimlide yanlış cevapta doğru şık yeşil
          // görünür (kıyas ürünündeki gibi, 19 Ekim 2026 — öğrenci doğruyu açıklamadan aramasın).
          const missedCorrect = showFeedback && isThisCorrect && !selectedThis && question.multi;
          const showGreen = showFeedback && isThisCorrect && (selectedThis || !question.multi);
          const showRed = showFeedback && selectedThis && !isThisCorrect;
          const letter = String.fromCharCode(65 + optionIndex);
          // Faz 5 §3.1: ipucuyla elenen çeldirici cevap açılana kadar seçilemez (açılınca normal görünür).
          const struck = !revealed && !selectedThis && Boolean(eliminated?.some((item) => matchOption([option], item)));

          return (
            <button
              key={option}
              type="button"
              disabled={(!examMode && revealed) || struck}
              aria-label={struck ? `${letter} şıkkı elendi` : undefined}
              data-eliminated={struck ? "true" : undefined}
              onClick={() => pick(option)}
              // Faz 5A: yeni görünümün kancası (`ui.v2.tekrar`); görünümü değiştirmez.
              data-cx-option={showGreen ? "right" : showRed ? "wrong" : missedCorrect ? "missed" : selectedThis ? "selected" : "idle"}
              className={cn(
                "group w-full flex items-center gap-4 p-4 sm:p-5 rounded-2xl text-left transition-all duration-150 relative overflow-hidden border",
                showGreen
                  ? "bg-[rgba(34,197,94,.14)] border-[var(--pm-success,#22c55e)] text-[var(--cp-text)]"
                  : showRed
                    ? "bg-[rgba(239,68,68,.14)] border-[var(--pm-danger,#ef4444)] text-[var(--cp-text)]"
                    : missedCorrect
                      ? "bg-[rgba(245,158,11,.14)] border-[var(--c-warning,#f59e0b)] text-[var(--cp-text)]"
                      : selectedThis
                        ? "bg-[color-mix(in_srgb,var(--c-action)_16%,transparent)] border-[var(--cp-action)] text-[var(--cp-text)]"
                        : "bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-2)] border-[var(--cp-border)] text-[var(--cp-text)]",
              )}
            >
              <div
                data-cx-letter=""
                className={cn(
                  "flex-shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center font-bold text-sm",
                  question.multi && !showFeedback ? "rounded-md" : "",
                  showGreen
                    ? "bg-[var(--pm-success,#22c55e)] text-black"
                    : showRed
                      ? "bg-[var(--pm-danger,#ef4444)] text-white"
                      : missedCorrect
                        ? "bg-[var(--c-warning,#f59e0b)] text-black"
                        : selectedThis
                          ? "bg-[var(--cp-action)] text-white"
                          : "bg-[var(--cp-surface-2)] text-[var(--cp-muted)] border border-[var(--cp-border)]",
                )}
              >
                {showGreen || missedCorrect ? (
                  <Check
                    className="h-4 w-4 stroke-[3]"
                    aria-label={missedCorrect ? "Kaçırılan doğru" : selectedThis ? "Doğru" : "Doğru cevap"}
                  />
                ) : showRed ? (
                  <X className="h-4 w-4 stroke-[3]" aria-label="Yanlış" />
                ) : (
                  letter
                )}
              </div>

              <span className="flex-1 text-sm sm:text-base font-normal leading-snug">
                <RichBody text={option} />
              </span>
              {/* Çok cevaplıda her doğru şık adıyla (Paket A): kaçırılan doğru yalnız renkle kalmasın. */}
              {showFeedback && isThisCorrect && question.multi ? (
                <span className="cp-quiz-correct-badge shrink-0 rounded-full bg-[rgba(34,197,94,.18)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pm-success,#22c55e)]">
                  Doğru yanıt
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Faz 5 §3.1: cevap vermeden önce her zaman açık; anahtar sunucuda kalan (mühürlü) testte de. */}
      {twoOption && !examMode && (hasCorrect || serverCheck) && !revealed ? <div ref={twoSlotRef}>{twoOption(index)}</div> : null}

      {awaitingKey ? (
        <p className="mt-3 text-sm text-[var(--cp-muted)]" role="status" aria-live="polite">
          {checkError ?? "Kontrol ediliyor…"}
          {checkError && onReveal ? <button type="button" className="underline" onClick={onReveal}>Kontrolü yeniden dene</button> : null}
        </p>
      ) : null}
      {showFeedback ? (
        <div
          ref={feedbackRef}
          data-testid="quiz-feedback"
          className="cp-quiz-feedback p-5 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] space-y-3"
          aria-live="polite"
        >
          <p className="text-xs font-semibold tracking-wide text-[var(--cp-muted)]">Açıklama</p>
          {question.voided ? (
            <p className="cp-quiz-voided">{question.keyFixed ? VOIDED_FIXED_LINE : VOIDED_LINE}</p>
          ) : null}
          <div className="flex items-center gap-2 font-semibold text-sm">
            {isCorrect || question.voided ? (
              <>
                <Check className="h-4 w-4 stroke-[3] text-[var(--pm-success,#22c55e)]" />
                <span>{isCorrect ? "Doğru" : "Tam puan"}</span>
              </>
            ) : question.multi && partial > 0 ? (
              <>
                <Check className="h-4 w-4 stroke-[3] text-[var(--c-warning,#f59e0b)]" />
                <span>Kısmen doğru · %{partial}</span>
              </>
            ) : (
              <>
                <X className="h-4 w-4 stroke-[3] text-[var(--pm-danger,#ef4444)]" />
                <span>Yanlış</span>
              </>
            )}
          </div>
          {!question.voided ? <CoachLine input={{ correct: isCorrect, streak: streakNow, usedHint, partial, mood }} /> : null}
          {coaching.length ? (
            <div className="cp-quiz-coach" data-testid="quiz-coach">
              {coaching.map((row) => (
                <p key={row.option}>
                  <span className="cp-quiz-coach-tag">Senin seçimin · {row.letter}</span> <RichBody text={row.why} />
                </p>
              ))}
            </div>
          ) : null}
          {question.explanation ? (
            <p className="text-sm text-[var(--cp-text)] leading-relaxed">
              <RichBody text={question.explanation} />
            </p>
          ) : null}
          {/* Dersteki işlem adımları kutusunun aynısı: çok adımlı hesap tek cümleye sıkışmasın. */}
          {question.steps?.length ? (
            <div className="als-procedure cp-quiz-steps">
              <p className="als-procedure-title">Çözüm adımları</p>
              <ol>
                {question.steps.map((step, stepIndex) => (
                  <li key={stepIndex}>
                    <span className="als-procedure-detail">
                      <RichBody text={step} />
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          {question.optionWhy?.length ? (
            <ul className="space-y-1.5 text-sm text-[var(--cp-muted)]">
              {question.options.map((option, optionIndex) => {
                if (shownCorrect.includes(option) || coached.has(option)) return null;
                const why = question.optionWhy?.[optionIndex];
                if (!why) return null;
                const letter = String.fromCharCode(65 + optionIndex);
                return (
                  <li key={option} className="cp-quiz-why">
                    <span className="cp-quiz-why-option text-[var(--cp-text)]">
                      <strong>{letter})</strong> <RichBody text={option} />
                    </span>
                    <span className="cp-quiz-why-text block">
                      <RichBody text={why} />
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {twin && !isCorrect && !question.voided ? twin(index) : null}
        </div>
      ) : null}

      <div ref={actionBar} className="cp-quiz-action-bar">
      {retryMessage ? (
        <p role="alert" id={errorId} className="mb-2 text-center text-sm text-[var(--cp-text)]">
          {retryMessage}
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy || shownSelected.length === 0}
        aria-describedby={retryMessage ? errorId : undefined}
        aria-busy={busy || undefined}
        onClick={handleAction}
        className="cp-exam-continue cp-exam-continue--primary w-full inline-flex items-center justify-center gap-2 min-h-11"
      >
        <span>
          {busy
            ? "Kaydediliyor…"
            : retryMessage ? "Tekrar dene"
            : // Anahtarı sunucuda tutulan testte de düğme "Kontrol et" der (28 Kasım 2026): önce "Sonraki soru" /
              // "Testi bitir" yazıyor, basınca yalnız cevabı kontrol ediyordu.
              !examMode && (hasCorrect || serverCheck) && !revealed
              ? "Kontrol et"
              : revealed && index + 1 >= questions.length
                ? "Testi bitir"
                : revealed
                  ? "Devam et"
                  : finishLabel}
        </span>
      </button>
      </div>
    </div>
  );
}

/** Önceki çalışmada kilitlenmiş sorunun notu: cevabın hangi şık olduğu ve değiştirilemediği. */
export function answeredBeforeLine(letters: string[]): string {
  const choice = letters.length > 1 ? `${letters.join(", ")} şıkları` : `${letters[0]} şıkkı`;
  return `Bu soruyu daha önceki bir çalışmanda cevapladın; kilitli cevabın ${choice}. Kilitli cevap değiştirilemez.`;
}

/** Öğeyi yalnız gerekirse görünür alana kaydırır; hareket azaltma açıksa sıçrayarak. */
function revealInView(node: HTMLElement | null, instant: boolean) {
  if (!node || typeof node.scrollIntoView !== "function") return;
  const reduce =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  node.scrollIntoView({ block: "nearest", behavior: instant ? "instant" : reduce ? "auto" : "smooth" });
}

/** Quiz sonuç özeti — soru bazında inceleme ve zayıf konular. */
export function ExamQuizResults({
  score,
  total,
  secondsSpent,
  reviews,
  weakTopics,
  onReview,
  nextHref,
  lessonHref,
}: {
  score: number;
  total: number;
  secondsSpent: number;
  reviews: { text: string; correct: boolean; explanation?: string | null }[];
  weakTopics: string[];
  onReview?: (index: number) => void;
  nextHref: string;
  lessonHref?: string | null;
}) {
  const pct = total > 0 ? Math.round((score / total) * 100) : 0;
  const tone =
    pct >= 70 ? "text-[var(--pm-success,#22c55e)]" : pct >= 40 ? "text-[var(--c-warning,#f59e0b)]" : "text-[var(--pm-danger,#ef4444)]";
  const message =
    pct >= 85 ? "🥳 Harika iş çıkardın!" : pct >= 60 ? "👏 Güzel gidiyor" : "💪 Biraz daha gelişebilirsin";
  const minutes = Math.max(1, Math.round(secondsSpent / 60));

  return (
    <section className="space-y-6">
      <p className="text-sm text-[var(--cp-muted)]">Doğru cevaplar</p>
      <p className={cn("text-5xl font-bold", tone)}>
        {score}/{total}
      </p>
      <p className="text-lg"><EmojiLabel text={message} /></p>
      <p className="text-sm text-[var(--cp-muted)]">
        Doğruluk %{pct} · Harcanan zaman {minutes} dk
      </p>
      {reviews.length ? (
        <div>
          <h2 className="text-base font-semibold mb-2">Soru soru inceleme</h2>
          <ul className="space-y-2">
            {reviews.map((item, i) => (
              <li key={`${item.text}-${i}`}>
                <button
                  type="button"
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-4 py-3 text-left text-sm"
                  onClick={() => onReview?.(i)}
                >
                  <span className="line-clamp-2">{item.text.slice(0, 80)}</span>
                  {item.correct ? (
                    <Check className="h-4 w-4 text-[var(--pm-success,#22c55e)]" aria-label="Doğru" />
                  ) : (
                    <X className="h-4 w-4 text-[var(--pm-danger,#ef4444)]" aria-label="Yanlış" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {weakTopics.length ? (
        <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4 space-y-2">
          <h2 className="text-base font-semibold">Zayıf konular</h2>
          <div className="flex flex-wrap gap-2">
            {weakTopics.slice(0, 3).map((topic) => (
              <span key={topic} className="pm-chip text-xs">
                {topic}
              </span>
            ))}
          </div>
          {lessonHref ? (
            <a href={lessonHref} className="text-sm text-[var(--cp-muted)] underline">
              Bu konularda odaklı pratik
            </a>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-col gap-3">
        {lessonHref ? (
          <a href={lessonHref} className="cp-exam-continue text-center">
            Testi tekrarla
          </a>
        ) : null}
        <a href={nextHref} className="cp-exam-continue cp-exam-continue--primary text-center">
          Devam et
        </a>
      </div>
    </section>
  );
}
