"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { SourcePageButton } from "./source-page-drawer";
import { RichBody } from "./lesson-rich-text";
import { UnicodeFormulaText } from "./unicode-formula";
import { CRAM_KIND_LABEL, cramFormulaMarkup, type CramConcept } from "@/lib/learning/cram-sheet";
import "@/styles/exam-lesson-steps.css";

export type CramStudy = {
  prepId: string;
  scope: string;
  concepts: CramConcept[];
  start?: string;
  important?: boolean;
};

const changed = "cp:cram-stars";
function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(changed, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(changed, refresh);
  };
}

function read(key?: string) {
  try { return key ? localStorage.getItem(key) : null; } catch { return null; }
}

function ids(raw: string | null): Set<string> {
  try {
    const values: unknown = raw && JSON.parse(raw);
    return new Set(Array.isArray(values) ? values.filter(id => typeof id === "string" && /^[a-f0-9]{64}$/.test(id)) : []);
  } catch { return new Set(); }
}

export function useCramStars(study?: CramStudy) {
  const key = study?.scope && study.prepId ? `cp:cram-stars:${study.scope}:${study.prepId}` : undefined;
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const stars = useMemo(() => ids(raw), [raw]);
  function toggle(id: string) {
    if (!key) return;
    const next = ids(read(key));
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
      window.dispatchEvent(new Event(changed));
    } catch { toast.error("İşaret bu cihaza kaydedilemedi."); }
  }
  return { stars, toggle };
}

export function CramConcepts({ study, rows, stars, toggle, important }: {
  study: CramStudy; rows: CramConcept[]; important: boolean;
} & ReturnType<typeof useCramStars>) {
  const track = useRef<HTMLDivElement>(null);
  const start = rows.findIndex(row => row.id === study.start);
  useEffect(() => {
    if (start >= 0) track.current?.children[start]?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [start]);
  if (!rows.length) return <p role="status">Henüz önemli bir kavram yok. Kavramlar bölümünde yıldızı seçebilirsin.</p>;
  return (
    <div className="cp-cram-concepts" aria-label="Kavramlar" role="region" tabIndex={0} ref={track}>
      {rows.map((row, index) => {
        const starred = stars.has(row.id);
        return (
          <section key={row.id} className="cp-cram-concept" aria-label={`${row.topic} · ${index + 1} / ${rows.length}`}>
            <div className="cp-cram-tools">
              <span>{index + 1} / {rows.length} · {CRAM_KIND_LABEL[row.kind]}</span>
              <button type="button" onClick={() => toggle(row.id)} aria-pressed={starred}
                aria-label={`Önemli · ${row.title ?? row.topic}`}>
                <Star size={18} aria-hidden fill={starred ? "currentColor" : "none"} />Önemli
              </button>
            </div>
            <h2><RichBody text={row.topic} inline /></h2>
            {row.title && <strong><RichBody text={row.title} topicHint={row.topic} inline /></strong>}
            <div className="cp-cram-item">
              {row.kind === "formula" ? <UnicodeFormulaText text={cramFormulaMarkup(row.text)} topicHint={row.topic} />
                : <RichBody text={row.text} topicHint={row.topic} />}
            </div>
            <div className="cp-cram-tools">
              <Link prefetch={false} href={`/deneme-sinavlari/${study.prepId}/sohbet?kavram=${row.id}${important ? "&secim=onemli" : ""}`}>
                Bilge’ye sor
              </Link>
              {row.source ? <SourcePageButton {...row.source} compact exactPdf /> : <span>Kaynak sayfa bulunamadı.</span>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
