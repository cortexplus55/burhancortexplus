"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { BookOpen, Bookmark, ChevronDown, ScanLine } from "lucide-react";
import { PhotoGuide } from "@/components/learning/photo-guide";
import { DocumentRetryButton } from "@/components/documents/document-retry-button";
import { studioScreen } from "@/lib/studio-screen";

type Section = { id: string; title: string; pageNumbers: number[] };

function pageLabel(pages: number[]) {
  if (pages.length < 2) return pages.join("");
  if (pages.every((n, i) => n === pages[0] + i)) return `${pages[0]}–${pages[pages.length - 1]}`;
  return pages.join(", ");
}

/** Only the actual page numbers in the document map are highlighted, even across gaps. */
function ReadingIndex({ topics, initialPage, pageCount }: {
  topics: Section[];
  initialPage: number;
  pageCount: number;
}) {
  const [choice, setChoice] = useState<string | undefined>();
  const selected = topics.find((item) => item.id === choice)
    ?? topics.find((item) => item.pageNumbers.includes(initialPage))
    ?? topics[0];
  const pages = selected.pageNumbers;
  const start = Math.max(1, Math.min((pages[0] ?? 1) - 4, pageCount - 11));
  const [expanded, setExpanded] = useState(false);
  const selectionIndex = topics.indexOf(selected);
  const first = expanded ? 0 : Math.max(0, Math.min(topics.length - 3, selectionIndex - 1));
  return (
    <section className="st-chapters" aria-label="İçindekiler">
      {pageCount > 0 && pages.length > 0 ? (
        <div className="st-page-ruler" aria-hidden>
          {Array.from({ length: Math.min(12, pageCount) }, (_, index) => (
            <span key={index} data-active={pages.includes(start + index)}>{start + index}</span>
          ))}
        </div>
      ) : null}
      <ul className="st-index">
        {topics.slice(first, expanded ? undefined : first + 3).map((item) => (
          <li key={item.id}>
            <button type="button" aria-pressed={item === selected} onClick={() => setChoice(item.id)}>
              {item === selected ? <Bookmark aria-hidden size={20} /> : <BookOpen aria-hidden size={20} />}
              <span>{item.title}</span>
              {item.pageNumbers.length ? <small>s. {pageLabel(item.pageNumbers)}</small> : null}
            </button>
          </li>
        ))}
      </ul>
      {topics.length > 3 ? (
        <button type="button" className="st-expand-index" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
          {expanded ? "Seçili bölüme dön" : `Tüm konular (${topics.length})`}
        </button>
      ) : null}
      <p className="st-selection" aria-live="polite"><span>Seçili bölüm</span><strong>{selected.title}</strong></p>
    </section>
  );
}

export function DocumentReading({ documentId, back, filename, statusLine, status, failedLabel,
  failedPhoto = false, initialPage, pageCount, topics, tools, management, children }: {
  documentId: string;
  back: ReactNode;
  filename: string;
  statusLine: ReactNode;
  status: string;
  failedLabel: string;
  failedPhoto?: boolean;
  initialPage: number;
  pageCount: number;
  topics: Section[];
  tools?: ReactNode;
  management?: ReactNode;
  children?: ReactNode;
}) {
  const completed = status === "completed";
  const failed = status === "failed";
  return (
    <div {...studioScreen(failed ? 76 : 75)} className="st-document mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 pb-24">
      <header className="space-y-1">
        <div className="st-document-nav">
          {back}
          {completed ? null : management}
        </div>
        <h1 className="text-xl font-semibold text-[var(--cs-text)]">{filename}</h1>
        <p className="text-sm text-[var(--cs-muted)]">{statusLine}</p>
      </header>
      {completed && topics.length > 0 ? <ReadingIndex topics={topics} initialPage={initialPage} pageCount={pageCount} /> : null}
      {completed ? (
        <div className="st-document-actions">
          <Link className="st-document-ask" href={`/ogretmen?belge=${documentId}`}>Öğretmene sor</Link>
          <details open={topics.length === 0}>
            <summary>Belge araçları <ChevronDown size={18} aria-hidden /></summary>
            {tools}
            {management}
          </details>
        </div>
      ) : failed ? (
        <section className="cs-pay-card st-failed space-y-3 p-5">
          {failedPhoto ? (
            <>
              <p role="alert">{failedLabel}</p>
              <PhotoGuide blurry />
              <p className="st-photo-tip">
                <ScanLine aria-hidden size={22} />
                <span><strong>Çekim ipucu</strong>Telefonu sayfaya paralel tut.</span>
              </p>
            </>
          ) : (
            <>
              <div className="st-failed-icon" aria-hidden><ScanLine size={54} /></div>
              <p role="alert">{failedLabel}</p>
            </>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <DocumentRetryButton documentId={documentId} />
            <Link href="/dokumanlar" className="text-sm underline underline-offset-2">Yeni belge yükle</Link>
          </div>
        </section>
      ) : null}
      {children}
    </div>
  );
}
