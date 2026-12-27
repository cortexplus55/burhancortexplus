"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { BookOpenCheck, ChevronDown, ChevronRight, FilePlus2, Landmark, ListChecks, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PrepDeleteButton } from "@/components/parity/prep-delete-button";
import type { ExamPrepCard } from "@/components/parity/exam-prep";
import { useWizardDraft } from "@/components/parity/use-wizard-draft";
import {
  examCardProgressLine,
  examDateColumn,
  examTabLabel,
  groupUpcoming,
  NEW_PREP_OPTIONS,
  sortPast,
  type ExamListTab,
} from "@/lib/mobile/exam-list";
import { cn } from "@/lib/utils";
import "@/styles/mobile.css";

/**
 * Uygulamadaki Sınavlar listesi (10 Aralık 2026, mobil kalite paketi PR-5): sayılı sekmeler, tarih satırı,
 * haftalık gruplar, taslak kartı. Web bugünkü listeyi çizer. Ekranda tek birincil düğme: yalnız ilk kartın
 * "Devam et"i. Durum rozeti ("Yolunda"/"Geride") yok: liste gerçek bir tahmin taşımıyor.
 */
export function MobileExamList({ cards, today, onTabChange }: {
  cards: readonly ExamPrepCard[]; today: string; onTabChange?: (value: ExamListTab) => void;
}) {
  const [all, setAll] = useState(false);
  const [tab, setTab] = useState<ExamListTab>("upcoming");
  const { draft, drop } = useWizardDraft();
  const upcoming = cards.filter((card) => !card.past);
  const past = sortPast(cards.filter((card) => card.past));
  const groups = groupUpcoming(upcoming, today);
  const counts: Record<ExamListTab, number> = { upcoming: upcoming.length, drafts: draft ? 1 : 0, past: past.length };
  const firstId = groups[0]?.cards[0]?.id ?? null;

  return (
    <section className="cxm-exams" aria-label="Hazırlıklar">
      <div className="cxm-exams-tabs" role="tablist" aria-label="Hazırlıklar">
        {(["upcoming", "drafts", "past"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`cxm-exams-tab-${key}`}
            aria-selected={tab === key}
            aria-controls={`cxm-exams-panel-${key}`}
            className={cn("cxm-exams-tab", tab === key && "is-on")}
            onClick={() => { setTab(key); setAll(false); onTabChange?.(key); }}
          >
            {examTabLabel(key, counts[key])}
          </button>
        ))}
      </div>

      <div id={`cxm-exams-panel-${tab}`} role="tabpanel" aria-labelledby={`cxm-exams-tab-${tab}`} className="cxm-exams-panel">
        {tab === "upcoming" ? (
          groups.length ? (
            (all ? groups : groups.slice(0, 1)).map((group) => (
              <section key={group.key} className="cxm-exams-group" aria-labelledby={`cxm-exams-group-${group.key}`}>
                <h2 id={`cxm-exams-group-${group.key}`} className="cxm-exams-group-title">
                  {group.label}
                </h2>
                <ul className="cxm-exams-rows">
                  {(all ? group.cards : group.cards.slice(0, 1)).map((card) => (
                    <ExamRow key={card.id} card={card} today={today} primary={card.id === firstId} />
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p className="cxm-exams-empty">Yaklaşan sınavın yok. Yeni hazırlık ile başlayabilirsin.</p>
          )
        ) : null}

        {tab === "drafts" ? (
          draft ? (
            <DraftCard name={draft.name} onDrop={drop} />
          ) : (
            <p className="cxm-exams-empty">Yarım bıraktığın bir kurulum yok.</p>
          )
        ) : null}

        {tab === "past" ? (
          past.length ? (
            <ul className="cxm-exams-rows">
              {(all ? past : past.slice(0, 1)).map((card) => (
                <ExamRow key={card.id} card={card} today={today} primary={false} />
              ))}
            </ul>
          ) : (
            <p className="cxm-exams-empty">Sınav günü geçmiş bir hazırlığın yok.</p>
          )
        ) : null}
      </div>
      {counts[tab] > 1 && (
        <button type="button" className="cxm-exams-more" aria-expanded={all}
          aria-controls={`cxm-exams-panel-${tab}`} onClick={() => setAll((value) => !value)}>
          {all ? "Listeyi daralt" : `Diğer hazırlıklar (${counts[tab] - 1})`}
          <ChevronDown size={18} aria-hidden />
        </button>
      )}
    </section>
  );
}

function ExamRow({ card, today, primary }: { card: ExamPrepCard; today: string; primary: boolean }) {
  const date = examDateColumn(card.examDate, today);
  const finished = card.topicsTotal > 0 && card.topicsDone === card.topicsTotal;
  const next = card.next && !finished && !card.past ? card.next : null;
  const href = next ? next.href : card.continueHref;
  const pct = Math.max(0, Math.min(100, Math.round(card.progressPct)));
  return (
    <li className="cxm-exam-row">
      <article className="cxm-exam-card">
        <div className="cxm-exam-card-top">
          <div className={cn("cxm-exam-date", !date && "is-undated")}>
            {date ? (
              <>
                <strong>{date.day}</strong>
                <span className="cxm-exam-date-month">{date.month}</span>
                <span className="cxm-exam-date-rel">{date.relative}</span>
              </>
            ) : (
              <span className="cxm-exam-date-rel">Tarih yok</span>
            )}
          </div>
          {card.examType ? <span className="cxm-exam-subject">{card.examType}</span> : null}
          <PrepDeleteButton prepId={card.id} title={card.title} variant="icon" />
        </div>
        <h3 className="cxm-exam-title">{card.title}</h3>
        <div className="cxm-exam-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Tamamlama">
          <i style={{ width: `${pct}%` }} />
        </div>
        <p className="cxm-exam-line">{examCardProgressLine(card.progressPct, card.targetScore)}</p>
        {next ? (
          <p className="cxm-exam-next" data-kind={next.kind}>
            <span className="cxm-exam-next-text">
              <small>{next.kindLabel}</small>
              <strong>{next.heading}</strong>
            </span>
            <span className="cxm-exam-next-min">{next.minutes} dk</span>
          </p>
        ) : null}
        <Link href={href} className={cn("cxm-exam-go", primary ? "is-primary" : "is-quiet")}>
          {card.past ? "Aç" : finished ? "Deneme çöz" : "Devam et"}
          <ChevronRight aria-hidden />
        </Link>
      </article>
    </li>
  );
}

function DraftCard({ name, onDrop }: { name: string; onDrop: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const deleteRef = useRef<HTMLButtonElement | null>(null);
  return (
    <article className="cxm-exam-card cxm-exam-draft">
      <span className="cxm-exam-subject">Taslak</span>
      <h3 className="cxm-exam-title">{name}</h3>
      <p className="cxm-exam-line">Kurulumu yarım bıraktın; kaldığın yerden sürer.</p>
      <div className="cxm-exam-draft-actions">
        <Link href="/deneme-sinavlari/olustur" className="cxm-exam-go is-primary">
          <ListChecks aria-hidden />
          Konuları gör
        </Link>
        <button ref={deleteRef} type="button" className="cxm-exam-go is-quiet" onClick={() => setConfirm(true)}>
          <Trash2 aria-hidden />
          Sil
        </button>
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Taslak silinsin mi?"
        description={`«${name}» kurulumu silinir. Yüklediğin belgeler Belgelerim'de kalır.`}
        confirmLabel="Taslağı sil"
        onConfirm={() => {
          setConfirm(false);
          onDrop();
        }}
        returnFocusRef={deleteRef}
      />
    </article>
  );
}

const NEW_PREP_ICON = { not: FilePlus2, mufredat: BookOpenCheck, resmi: Landmark } as const;

/** Listenin altında "Yeni hazırlık başlat" (bugünkü üç yol). */
export function NewPrepOptions() {
  return (
    <section className="cxm-newprep" aria-labelledby="cxm-newprep-title">
      <h2 id="cxm-newprep-title" className="cxm-exams-group-title">
        Yeni hazırlık başlat
      </h2>
      <ul className="cxm-newprep-list">
        {NEW_PREP_OPTIONS.map((option) => {
          const Icon = NEW_PREP_ICON[option.id as keyof typeof NEW_PREP_ICON] ?? FilePlus2;
          return (
            <li key={option.id}>
              <Link href={option.href} className="cxm-newprep-row">
                <span className="cxm-newprep-ico" aria-hidden>
                  <Icon />
                </span>
                <span className="cxm-newprep-text">
                  <strong>{option.label}</strong>
                  <span>{option.detail}</span>
                </span>
                <ChevronRight aria-hidden className="cxm-newprep-chev" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
