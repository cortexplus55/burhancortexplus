import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketingPage } from "@/components/layout/marketing-page";
import { CURRICULUM, getProgram, programSources } from "@/lib/curriculum/registry";
import { displayUnitTitles } from "@/lib/curriculum/unit-title";
import { OfficialLinks } from "@/components/curriculum/official-links";
import { NOINDEX_FOLLOW, shortText, supersededBy, treeLabelFor, unitPath } from "@/lib/curriculum/seo";
import { SupersededNotice } from "@/components/curriculum/superseded-notice";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { breadcrumbJsonLd } from "@/lib/seo/structured-data";
import { curriculumBreadcrumb } from "@/lib/seo/curriculum-breadcrumb";
import { JsonLd } from "@/components/seo/json-ld";
import { cleanMathGlyphs } from "@/lib/curriculum/math-glyphs";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { CtaArrow } from "@/components/ui/cta-arrow";

const EXAM_LABEL: Record<string, string> = {
  d1y1: "1. Dönem 1. Ortak Yazılı",
  d1y2: "1. Dönem 2. Ortak Yazılı",
};

export function generateStaticParams() {
  return CURRICULUM.programs.map((p) => ({ programId: p.id }));
}

/** Açıklama sayfanın kendi alt satırı (rozet · kapsam); kanonik adres programın yolu (20 Kasım 2026, Faz 3). */
export async function generateMetadata({ params }: { params: Promise<{ programId: string }> }) {
  const { programId } = await params;
  const program = getProgram(programId);
  if (!program) return { title: "Resmî Müfredat" };
  return pageMetadata({
    title: `${program.label} — Resmî Müfredat`,
    description: shortText(`${program.label}: ${program.badge} · ${program.scope}`, 155),
    path: `/mufredat/${program.id}`,
    // Derin eşi olan eski konu ağacı arama motoruna önerilmez; sayfa açık kalır (27 Kasım 2026).
    robots: supersededBy(program) ? NOINDEX_FOLLOW : undefined,
  });
}

export default async function ProgramPage({ params }: { params: Promise<{ programId: string }> }) {
  const { programId } = await params;
  const program = getProgram(programId);
  if (!program) notFound();
  const sources = programSources(program);
  const shownUnitTitles = displayUnitTitles(program.units.map((u) => u.title));
  const exams = Object.entries(program.exams);
  const current = supersededBy(program);
  return (
    <MarketingPage title={program.label} description={`${program.badge} · ${program.scope}`}>
      <JsonLd data={breadcrumbJsonLd(curriculumBreadcrumb({ program }))} />
      <p className="mk-eyebrow">
        <Link href="/mufredat" className="inline-flex items-center gap-1">
          <CtaArrow direction="back" />
          Tüm programlar
        </Link>
      </p>
      {treeLabelFor(program) ? (
        <p className="mk-card mt-4 p-3 text-sm text-[var(--mk-muted)]" data-testid="tree-label">
          {treeLabelFor(program)}
        </p>
      ) : null}
      {current ? <SupersededNotice current={current} /> : null}
      {exams.length ? (
        <section className="mk-card mt-6 p-4 text-sm text-[var(--mk-muted)]">
          {exams.map(([key, info]) => (
            <p key={key}>
              <strong className="text-[var(--mk-text)]">{EXAM_LABEL[key] ?? key}:</strong>{" "}
              {info.national
                ? "Ülke geneli ortak sınav — soru dağılımı sınav öncesi kılavuzla yayımlanacak; tablo yok."
                : `Senaryo ${info.scenarios.join(", ")} (MEB konu-soru dağılım tablosu).`}
            </p>
          ))}
        </section>
      ) : null}
      {program.units.map((unit, unitIndex) => (
        <section key={unit.title} className="mt-8">
          <h2 className="text-lg font-semibold text-[var(--mk-text)]">
            <Link href={unitPath(program.id, unitIndex)}>{shownUnitTitles[unitIndex] ?? unit.title}</Link>
          </h2>
          <ul className="mt-3 grid gap-2">
            {unit.outcomes.map((o) => {
              const quotaText = Object.entries(o.quotas)
                .map(([k, q]) => {
                  const parts = Object.entries(q).map(([s, n]) => `S${s}:${n}`);
                  return parts.length ? `${EXAM_LABEL[k]?.replace("1. Dönem ", "") ?? k} ${parts.join(" ")}` : "";
                })
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={o.code} className="mk-card p-3 text-sm">
                  <p className="text-[var(--mk-text)]">
                    <strong>{o.code}</strong> {o.text}
                  </p>
                  {quotaText ? <p className="mt-1 text-xs text-[var(--mk-muted)]">Soru sayısı: {quotaText}</p> : null}
                  {o.limitations.length ? (
                    <details className="mt-1 text-xs text-[var(--mk-muted)]">
                      <summary>Programın sınırlamaları / açıklamaları</summary>
                      <ul className="mt-1 list-disc pl-5">
                        {o.limitations.map(cleanMathGlyphs).map((l, i) => (
                          <li key={i}>{l}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <section className="mt-10">
        <h2 className="text-lg font-semibold text-[var(--mk-text)]">Kaynaklar</h2>
        <ul className="mt-3 grid gap-2 text-xs text-[var(--mk-muted)]" data-testid="mufredat-sources">
          {sources.map((s) => (
            <li key={s.id} className="mk-card break-all p-3">
              <ExternalAnchor href={s.url} className="text-[var(--mk-text)]">
                {s.publisher} — {s.title}
              </ExternalAnchor>
              <br />
              sürüm {s.program_version} · sha256 {s.sha256} · alındı {s.fetched_at.slice(0, 10)}
            </li>
          ))}
        </ul>
      </section>
      {program.kind !== "okul" ? (
        <OfficialLinks exam={program.kind} className="mk-card mt-6 p-4 text-sm text-[var(--mk-muted)] osf-links" />
      ) : null}
    </MarketingPage>
  );
}
