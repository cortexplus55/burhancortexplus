"use client";

import { studioScreen } from "@/lib/studio-screen";
import { NetCard } from "@/components/level-check/mastery-map";
import { REPORT_CARD_COPY, type ReadinessScreen, type ReadinessTopicRow } from "@/lib/learning/readiness-screen";
import { BADGE_LABEL, ILLUSION_OF_COMPETENCE_LINE, type MasteryBadge } from "@/lib/learning/mastery-policy";
import "@/styles/level-check.css";
import "@/styles/report-card.css";
import "@/styles/session-simplify.css";

type ReportAction = { label: string; href?: string; onClick?: () => void; disabled?: boolean };

/** K033 · Bir ana işlemin yanında en çok bir doğrudan işlem gösterilir. */
export const REPORT_SECONDARY_MAX = 1;

/**
 * Alt eylemlerin sırası (29 Kasım 2026): ana düğme adımı bitiren "Devam et" (yoksa ilk
 * öneri), sonra öneriler ("Çalışma yoluna dön", "Odaklı pratik: …") ve ücretsiz tekrarlar; hiçbir seçenek kalkmaz.
 */
export function reportActionPlan(
  screen: Pick<ReadinessScreen, "actions" | "bar" | "trap">,
  options: { onContinue?: () => void; continuing?: boolean; nextHref?: string },
): { primary: ReportAction | null; secondary: ReportAction[]; more: ReportAction[] } {
  const suggestions: ReportAction[] = [...(screen.actions ?? []), ...(screen.bar ?? [])];
  let primary: ReportAction | null = null;
  if (options.onContinue) {
    primary = { label: options.continuing ? "Kaydediliyor…" : "Devam et", onClick: options.onContinue, disabled: options.continuing };
  } else if (options.nextHref) {
    primary = { label: "Devam et", href: options.nextHref };
  } else {
    primary = suggestions.shift() ?? null;
  }
  // Yanılgı kartının kendi eylemi varsa ikinci yeri o kullanır.
  const limit = screen.trap ? 0 : REPORT_SECONDARY_MAX;
  return { primary, secondary: suggestions.slice(0, limit), more: suggestions.slice(limit) };
}

/** Konu haritasının grup sırası: önce çalışılacaklar, en sonda öğrenilenler. */
const GROUP_ORDER: MasteryBadge[] = ["weak", "developing", "unmeasured", "learned"];

const GROUP_TITLE: Record<MasteryBadge, string> = {
  weak: "Zayıf konular",
  developing: "Gelişen konular",
  unmeasured: "Henüz ölçülmedi",
  learned: "Öğrendiğin konular",
};

/**
 * Yol sonu "Akıllı Kavrama Karnesi" (Faz 4, 19 Kasım 2026). Üstte "X / Y Konuyu Öğrendin" + renk kodlu konu haritası
 * + tahmini net (hazırlık sayfasıyla aynı kart; veri yoksa uydurma yok). Tuzak konu varsa kehribar şerit. Kutlama
 * yalnız bütün planlı konular "Öğrendin" iken. Alt çubuk 390 px'te alt alta, masaüstünde yan yana.
 */
export function ExamReadinessScreen({
  screen,
  onContinue,
  continuing = false,
  nextHref,
}: {
  screen: ReadinessScreen;
  onContinue?: () => void;
  continuing?: boolean;
  nextHref?: string;
}) {
  const groups = GROUP_ORDER.map((badge) => ({ badge, topics: screen.topics.filter((topic) => topic.badge === badge) })).filter(
    (group) => group.topics.length > 0,
  );
  const hero = screen.hero ?? { learned: 0, total: screen.topics.length, line: REPORT_CARD_COPY.heroLine(0, screen.topics.length) };
  const pct = hero.total > 0 ? Math.round((hero.learned / hero.total) * 100) : 0;
  return (
    <section {...studioScreen(54)} className={screen.ready ? "cp-readiness cp-report cp-report--ready" : "cp-readiness cp-report"} aria-labelledby="cp-report-title">
      <header className="cp-report-hero">
        {hero.total > 0 ? (
          <div className="exam-goal-ring" aria-hidden style={{ "--exam-score": `${pct}%` } as React.CSSProperties}>
            <strong>%{pct}</strong>
          </div>
        ) : null}
        <p className="cp-report-kicker">{REPORT_CARD_COPY.kicker}</p>
        <h1 id="cp-report-title" className="cp-report-count">
          {hero.line}
        </h1>
        <div
          className="cp-report-meter"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={hero.total}
          aria-valuenow={hero.learned}
          aria-label={hero.line}
        >
          <i style={{ width: `${pct}%` }} />
        </div>
        {screen.ready ? <p className="cp-report-celebrate">{screen.headline}</p> : <p className="cp-report-status">{screen.headline}</p>}
        <p className="cp-report-lead">{screen.lead}</p>
        {/* Konu listesi bir kez (29 Kasım 2026): üstteki çip listesi alttaki gruplarla aynı satırları tekrar ediyordu. */}
        {screen.net ? (
          <div className="cp-report-net lc-box mm">
            <NetCard net={screen.net} />
          </div>
        ) : null}
      </header>

      {screen.trap ? (
        <div className="cp-report-trap" role="alert">
          <p className="cp-report-trap-title">{screen.trap.line}</p>
          <p className="cp-report-trap-body">{ILLUSION_OF_COMPETENCE_LINE}</p>
          <a href={screen.trap.action.href} className="cp-report-btn cp-report-btn--trap">
            {screen.trap.action.label}
          </a>
        </div>
      ) : null}

      {screen.mockLine && !screen.leadHasMock ? <p className="cp-report-mock">{screen.mockLine}</p> : null}

      {groups.map((group) => (
        <div key={group.badge} className="cp-report-group">
          <h2>{GROUP_TITLE[group.badge]}</h2>
          <ul>
            {group.topics.map((topic) => (
              <TopicRow key={topic.topic} topic={topic} />
            ))}
          </ul>
        </div>
      ))}

      <ReportActions plan={reportActionPlan(screen, { onContinue, continuing, nextHref })} />
    </section>
  );
}

function ActionControl({ action, className }: { action: ReportAction; className: string }) {
  if (action.onClick) {
    return (
      <button type="button" className={className} disabled={action.disabled} aria-busy={action.disabled} onClick={action.onClick}>
        {action.label}
      </button>
    );
  }
  return (
    <a href={action.href} className={className}>
      {action.label}
    </a>
  );
}

/** 1 baskın ana düğme + en çok 1 sakin ikincil + "Diğer seçenekler" (yerleşik details; bileşen durum tutmaz). */
function ReportActions({ plan }: { plan: ReturnType<typeof reportActionPlan> }) {
  return (
    <nav className="cp-report-bar" aria-label="Sonraki adımlar" data-testid="report-actions">
      {plan.primary ? <ActionControl action={plan.primary} className="cp-report-btn cp-report-btn--primary" /> : null}
      {plan.secondary.length ? (
        <div className="cp-report-secondary">
          {plan.secondary.map((action) => (
            <ActionControl key={(action.href ?? "") + action.label} action={action} className="cp-report-btn" />
          ))}
        </div>
      ) : null}
      {plan.more.length ? (
        <details className="cp-result-more cp-report-more" data-testid="report-more">
          <summary className="cp-report-btn">Diğer seçenekler</summary>
          <div className="cp-result-more-list" role="group" aria-label="Diğer seçenekler">
            {plan.more.map((action) => (
              <ActionControl key={(action.href ?? "") + action.label} action={action} className="cp-result-more-item" />
            ))}
          </div>
        </details>
      ) : null}
    </nav>
  );
}

function TopicRow({ topic }: { topic: ReadinessTopicRow }) {
  return (
    <li className="cp-report-row">
      <div className="cp-report-row-head">
        <strong>{topic.topic}</strong>
        <span className={`cp-badge cp-badge--${topic.tone}`}>
          {BADGE_LABEL[topic.badge]}
          {topic.badge === "unmeasured" ? null : ` · %${topic.pct}`}
        </span>
      </div>
      <span>{topic.detail}</span>
    </li>
  );
}
