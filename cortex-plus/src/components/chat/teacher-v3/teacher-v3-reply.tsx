"use client";

import Link from "next/link";
import { FormulaDifference } from "@/components/chat/formula-difference";
import { useEffect, useMemo, useRef } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { ChatProductionCard } from "@/components/mobile/chat-production-card";
import { ChatStudioProductionCard } from "@/components/mobile/chat-studio-production-card";
import { productionTarget, studioProductionTarget } from "@/lib/mobile/chat-production";
import { useNativeApp } from "@/lib/platform/use-native-app";
import { Markdown } from "@/components/markdown";
import { SourceBadge } from "@/components/chat/source-badge";
import { MathText } from "@/components/learning/math-text";
import { RememberCard } from "@/components/chat/remember-card";
import { TeacherQuickCheck } from "@/components/chat/teacher-quick-check";
import { splitRememberBlock } from "@/lib/learning/remember-facts";
import { splitTutorChrome } from "@/lib/learning/tutor-reply";
import { maskStreamingMarkdown } from "@/lib/chat/stream-markdown-mask";
import {
  QUICK_CHECK_PENDING_LABEL,
  parseQuickCheck,
  withoutQuickCheckDraft,
  type QuickCheckOption,
} from "@/lib/teacher/quick-check";
import { chosenQuickCheckLetter } from "@/lib/teacher/reply-actions";
import { FEWER_CARDS_LABEL, MORE_CARDS_LABEL, RICH_CARD_LIMIT, cardSlots, limitRichCards } from "@/lib/teacher/teacher-face";
import { GENERAL_NOTE_TEXT, cleanV3Reply, hidePartialMarkers, v3Segments } from "@/lib/teacher/v3-reply";
import { useFreshFade, useSmoothReveal } from "@/components/chat/teacher-v3/use-smooth-reveal";
import { texifyUnicodeMath } from "@/lib/text/unicode-math-to-tex";
import type { ChatAction } from "@/lib/ai/chat-material-link";

/** Gövdeyi bölümleriyle çizer: genel bilgi bölümü başlık değil, tek soluk satırla başlar. */
function SegmentedBody({ body }: { body: string }) {
  const segments = useMemo(() => v3Segments(body), [body]);
  return (
    <>
      {segments.map((segment, index) => (
        <div key={index} className="cx-v3-seg" data-general={segment.general || undefined}>
          {segment.general ? (
            // Sohbetin öbür ayraçlarıyla aynı yapısal rozet; görünüşü v3'ün tek soluk satırı (1 Aralık 2026).
            <SourceBadge kind="general" label={GENERAL_NOTE_TEXT} tone="quiet" className="cx-v3-general" data-v3-static />
          ) : null}
          <div className="cx-v3-md">
            <Markdown content={texifyUnicodeMath(segment.text)} variant="parity" />
          </div>
        </div>
      ))}
    </>
  );
}

/** Stüdyo düğmeleri (sunucunun işareti): sakin cam haplar; ekranın marka düğmesi yazma alanında kalır. */
export function V3StudioActions({ actions }: { actions: ChatAction[] }) {
  // Uygulamada (10 Aralık 2026, mobil PR-6) konuyla gelen podcast ve çizimli video isteği üretim kartı olur.
  const native = useNativeApp();
  if (!actions.length) return null;
  const cards = native
    ? actions.flatMap((action) => {
        const target = action.kind === "podcast" || action.kind === "video" ? productionTarget(action.href) : null;
        return target ? [{ action, target }] : [];
      })
    : [];
  // Birden çok konulu podcast (10 Aralık 2026): stüdyo bağlantısı konu listesiyle kart olur.
  const studioCards = native
    ? actions.flatMap((action) => {
        const target = action.kind === "podcast" ? studioProductionTarget(action.href) : null;
        return target ? [{ action, target }] : [];
      })
    : [];
  const links = actions.filter(
    (action) => !cards.some((card) => card.action === action) && !studioCards.some((card) => card.action === action),
  );
  return (
    <>
      {cards.map(({ action, target }) => (
        <ChatProductionCard key={action.href} target={target} context={action.context} />
      ))}
      {studioCards.map(({ action, target }) => (
        <ChatStudioProductionCard key={action.href} target={target} context={action.context} />
      ))}
      {links.length ? (
        <nav className="cx-v3-tools" aria-label="Çalışma araçları">
          {links.map((action) => (
            <Link key={action.href} href={action.href} className="cx-v3-tool" data-kind={action.kind}>
              <span className="cx-v3-tool-text">
                <span className="cx-v3-tool-label">{action.label}</span>
                {action.context ? <span className="cx-v3-tool-context">{action.context}</span> : null}
              </span>
              <ArrowRight aria-hidden />
            </Link>
          ))}
        </nav>
      ) : null}
    </>
  );
}

/**
 * Öğretmenin yanıtı, çerçevesiz (öğretmen v3). Teknik damgalar (kaynak başlığı, atıf, kaynak çipi, devam çipi, "Sıra
 * sende" kartı) çizilmez; öğretim işaretleri (kilit bilgi, kutular, formül, adımlar, Akılda kalsın, mini yoklama) hafif
 * ton bloklarıyla kalır. Akan yanıt kelime kelime açılır (`animate`).
 */
export function TeacherV3Reply({
  content,
  streaming,
  animate,
  disabled = false,
  interactiveCheck,
  answeredWith,
  onCheckAnswer,
  onRevealed,
  pendingCardLabel,
  oneCard = false,
}: {
  /** P5 (bayrak teacher_face): bir yanıtta en çok bir zengin kart. */
  oneCard?: boolean;
  /**
   * Bu turun sonunda sunucunun ekleyeceği soru kartı bekleniyor (yanlışlar defteri). Kart gelene kadar yanıtın altında
   * bu durum satırı durur; kart taslağı ham metin olarak hiç yazılmaz.
   */
  pendingCardLabel?: string | null;
  content: string;
  /** Akış sürüyor mu (yalnız son yanıt). */
  streaming: boolean;
  /** Bu oturumda akan yanıt: kelime kelime açılır. Eski mesajlarda kapalı. */
  animate: boolean;
  disabled?: boolean;
  /** Mini yoklama etkileşimli mi (son yanıt, akış bitmiş). */
  interactiveCheck: boolean;
  answeredWith?: string | null;
  onCheckAnswer?: (option: QuickCheckOption) => void;
  /** Görünen metin tamamlanınca (yumuşak açılış bitti) bir kez. */
  onRevealed?: () => void;
}) {
  const clean = useMemo(() => cleanV3Reply(content), [content]);
  // Kesin yanıtta soru kartı varsa yalnız kartın ÖNCESİ kelime kelime açılır; kart (soru ve şıklar) açılış bitince
  // tek parça çizilir. Önceden kartın satırları düz alıntı olarak yazılıp sonra karta dönüşüyordu (30 Kasım 2026).
  const finalCheck = useMemo(() => (streaming ? null : parseQuickCheck(clean.body)), [streaming, clean.body]);
  const revealTarget = finalCheck ? finalCheck.before : clean.body;
  const reveal = useSmoothReveal(revealTarget, { animate, streaming });
  const draft = useMemo(
    () => (reveal.done ? { text: clean.body, cut: false } : withoutQuickCheckDraft(reveal.text)),
    [reveal.done, reveal.text, clean.body],
  );
  const visible = useMemo(
    () => (reveal.done ? clean.body : hidePartialMarkers(maskStreamingMarkdown(draft.text))),
    [reveal.done, draft.text, clean.body],
  );
  const pendingCard = reveal.done ? null : pendingCardLabel || (finalCheck || draft.cut ? QUICK_CHECK_PENDING_LABEL : null);
  const view = useMemo(() => splitTutorChrome(visible), [visible]);
  const remember = useMemo(() => splitRememberBlock(view.body), [view.body]);
  const quickCheck = useMemo(() => (reveal.done ? parseQuickCheck(remember.body) : null), [reveal.done, remember.body]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useFreshFade(rootRef, visible, animate && !reveal.done);

  const revealed = reveal.done;
  const onRevealedRef = useRef(onRevealed);
  onRevealedRef.current = onRevealed;
  useEffect(() => {
    if (revealed) onRevealedRef.current?.();
  }, [revealed]);

  // Bayrak kapalıyken (`oneCard` yok) sınır sonsuz: bütün kartlar bugünkü gibi yerinde.
  const slots = cardSlots(oneCard ? RICH_CARD_LIMIT : Number.POSITIVE_INFINITY);
  const analogyAt = slots.take(Boolean(view.analogy));
  const ruleAt = slots.take(Boolean(view.rule));
  const exampleAt = slots.take(Boolean(view.example));
  const fullBody = quickCheck ? quickCheck.before : remember.body;
  const limited = oneCard ? limitRichCards(fullBody, slots.remaining()) : { body: fullBody, more: [] as string[], cards: 0 };
  slots.consume(limited.cards - limited.more.length);
  const rememberAt = slots.take(remember.items.length > 0 && reveal.done);
  const body = limited.body;
  const hasMore =
    analogyAt === "more" || ruleAt === "more" || exampleAt === "more" || rememberAt === "more" || limited.more.length > 0;
  return (
    <div ref={rootRef} className="cx-v3-reply" data-streaming={!reveal.done || undefined}>
      {view.verdict ? (
        <p className="cx-v3-verdict" data-verdict={view.verdict.verdict} role="status" data-v3-static>
          {view.verdict.label}
        </p>
      ) : null}
      {view.verifying ? (
        <p className="cx-v3-general" aria-live="polite" data-v3-static>
          Hesaplar doğrulanıyor…
        </p>
      ) : null}
      {revealed && !streaming && !view.verifying && !quickCheck && <FormulaDifference content={content} />}
      {analogyAt === "main" ? <AnalogyCard text={view.analogy!} /> : null}
      {ruleAt === "main" ? <RuleCard text={view.rule!} /> : null}
      {exampleAt === "main" ? <ExampleCard text={view.example!} /> : null}
      {body.includes("[[QUOTE]]") && view.quote ? (
        <>
          <SegmentedBody body={body.split("[[QUOTE]]")[0] ?? ""} />
          <blockquote className="cx-v3-quote">
            <p>{view.quote.text}</p>
            <footer>{view.quote.source}</footer>
          </blockquote>
          <SegmentedBody body={body.split("[[QUOTE]]").slice(1).join("") ?? ""} />
        </>
      ) : body ? (
        <SegmentedBody body={body} />
      ) : null}
      {rememberAt === "main" ? <RememberCard items={remember.items} /> : null}
      {hasMore && reveal.done ? (
        // P5 (bayrak teacher_face): bir yanıtta en çok bir zengin kart; gerisi zayıf hapın arkasında.
        <details className="cx-v3-cards-more">
          <summary className="cx-v3-cards-pill">
            <span className="cx-v3-cards-closed">{MORE_CARDS_LABEL}</span>
            <span className="cx-v3-cards-open">{FEWER_CARDS_LABEL}</span>
          </summary>
          <div className="cx-v3-cards-body">
            {analogyAt === "more" ? <AnalogyCard text={view.analogy!} /> : null}
            {ruleAt === "more" ? <RuleCard text={view.rule!} /> : null}
            {exampleAt === "more" ? <ExampleCard text={view.example!} /> : null}
            {limited.more.length ? <SegmentedBody body={limited.more.join("\n\n")} /> : null}
            {rememberAt === "more" ? <RememberCard items={remember.items} /> : null}
          </div>
        </details>
      ) : null}
      {pendingCard ? (
        <p className="cx-v3-card-pending" role="status" data-v3-static>
          {pendingCard}
        </p>
      ) : null}
      {quickCheck ? (
        <>
          <TeacherQuickCheck
            check={quickCheck}
            interactive={interactiveCheck && !disabled}
            chosen={chosenQuickCheckLetter(quickCheck, answeredWith)}
            onAnswer={onCheckAnswer}
          />
          {quickCheck.after ? <SegmentedBody body={quickCheck.after} /> : null}
        </>
      ) : null}
      {view.check ? (
        // Sunucunun "Sıra sende" sorusu kart değil, öğretmenin cümlesi olarak.
        <p className="cx-v3-ask">{view.check}</p>
      ) : null}
      {view.steps && reveal.done ? (
        <details className="cx-v3-steps">
          <summary>
            <ChevronDown aria-hidden />
            Adımları göster
          </summary>
          <div className="cx-v3-md">
            <Markdown content={texifyUnicodeMath(view.steps)} variant="parity" />
          </div>
        </details>
      ) : null}
      {view.followUp ? <p className="cx-v3-ask">{view.followUp}</p> : null}
      {reveal.done ? <V3StudioActions actions={clean.actions} /> : null}
    </div>
  );
}

/** Son yanıtın altındaki takip soruları: sağa yaslı "↳" haplar; dokunulan soru öğrencinin mesajı olur. */
function AnalogyCard({ text }: { text: string }) {
  return (
    <aside className="cx-v3-tone" data-tone="analogy">
      <p className="cx-v3-tone-kicker" data-v3-static>
        Benzetme
      </p>
      <p>{text}</p>
    </aside>
  );
}

function RuleCard({ text }: { text: string }) {
  return (
    <div className="cx-v3-tone" data-tone="rule">
      <MathText text={text} />
    </div>
  );
}

function ExampleCard({ text }: { text: string }) {
  return (
    <section className="cx-v3-tone" data-tone="example">
      <p className="cx-v3-tone-kicker" data-v3-static>
        Notlarından bir örnek
      </p>
      <div className="cx-v3-md">
        <Markdown content={texifyUnicodeMath(text)} variant="parity" />
      </div>
    </section>
  );
}

export function TeacherV3FollowUps({ questions, onPick, disabled }: { questions: string[]; onPick: (question: string) => void; disabled?: boolean }) {
  if (!questions.length) return null;
  return (
    <div className="cx-v3-haps" role="group" aria-label="Takip soruları">
      {questions.map((question) => (
        <button key={question} type="button" className="cx-v3-hap" disabled={disabled} onClick={() => onPick(question)}>
          <span className="cx-v3-hap-arrow" aria-hidden>
            ↳
          </span>
          <span>{question}</span>
        </button>
      ))}
    </div>
  );
}
