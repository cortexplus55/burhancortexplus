"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, RotateCcw } from "lucide-react";
import type { UncertainGroup } from "@/lib/learning/notebook-uncertain";
import { shortDayLabel } from "@/lib/learning/day-label";
import type { MistakeQuestion, MistakeQuestionGroup } from "@/lib/learning/mistake-notebook";
import { MistakeRunner } from "@/components/parity/mistake-runner";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { PageShell } from "@/components/parity/page-shell";

function CorrectReview({ group }: { group: UncertainGroup }) {
  const text = `${group.count} emin olmadığın doğru`;
  return group.due ? (
    <Link href={`/deneme-sinavlari/${group.prepId}/tekrar`} className="mt-2 flex min-h-11 items-center justify-between gap-3 text-sm">
      <span>{text}</span><span className="font-semibold text-[#9aa6ff]">Bugünkü tekrarı aç</span>
    </Link>
  ) : <p className="mt-2 text-sm text-[var(--cs-muted)]">{text} · Tekrar {shortDayLabel(group.firstDay)}</p>;
}

/**
 * Yanlış defteri.
 *
 * İki hâl: liste ve tekrar. Listede konular ve kaçar soru beklediği; bir
 * konuya basınca o konunun soruları sırayla soruluyor. Soru-cevap ekranının
 * kendisi `MistakeRunner`'da — günün turu da aynı ekranı kullanıyor.
 */
export function MistakeNotebookView({
  groups: initialGroups,
  masteredCount: initialMastered,
  uncertain = [],
}: {
  groups: MistakeQuestionGroup[];
  masteredCount: number;
  uncertain?: UncertainGroup[];
}) {
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);

  // Sonucu hemen deftere yansıt, ancak o anki turun dizisini değiştirme.
  // Aksi halde öğrenilen ilk soruyu çıkarırken ikinci soru da atlanıyor.
  const [queue, setQueue] = useState<MistakeQuestion[]>([]);
  const [results, setResults] = useState<Record<string, { mastered: boolean; streak: number }>>({});
  const groups = useMemo(() => initialGroups.map(group => ({
    ...group,
    questions: group.questions.flatMap(q => {
      const result = results[q.id];
      if (!result) return [q];
      return result.mastered ? [] : [{ ...q, correctStreak: result.streak }];
    }),
  })).filter(g => g.questions.length), [initialGroups, results]);
  const masteredCount = initialMastered + initialGroups.reduce(
    (sum, group) => sum + group.questions.filter(q => results[q.id]?.mastered).length, 0);
  const openCount = useMemo(
    () => groups.reduce((sum, g) => sum + g.questions.length, 0),
    [groups],
  );

  function startTopic(label: string) {
    setQueue(groups.find(g => g.label === label)?.questions ?? []);
    setActiveTopic(label);
    setIndex(0);
    setSolvedCount(0);
  }

  function leave() {
    setActiveTopic(null);
  }

  // ---------- tekrar ekranı ----------

  if (activeTopic) {
    const current = queue[index];
    const done = index >= queue.length;

    return (
      <PageShell
        studioId={45}
        title={activeTopic}
        actions={
          <button type="button" onClick={leave} className="cx-page-btn cx-weak">
            Deftere dön
          </button>
        }
      >

        {done || !current ? (
          <div className="cs-pay-card p-6 text-center">
            <p className="text-lg font-semibold text-[var(--cs-text)]">
              Bu turu bitirdin.
            </p>
            <p className="mt-2 text-sm text-[var(--cs-muted)]">
              {solvedCount
                ? `${solvedCount} soru defterden çıktı. Kalanlar bir sonraki tura kaldı — üst üste iki doğru gerekiyor.`
                : "Hiçbir soru henüz defterden çıkmadı. Üst üste iki doğru gerekiyor; bir tur daha at."}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {groups.some(g => g.label === activeTopic) && <button
                type="button"
                onClick={() => startTopic(activeTopic)}
                className="inline-flex items-center justify-center gap-2 min-h-11 rounded-xl bg-[var(--c-action)] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[var(--c-action-hover)]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Bir tur daha
              </button>}
              <button
                type="button"
                onClick={leave}
                className="rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-[var(--cs-muted)] transition-colors hover:border-white/30 hover:text-[var(--cs-text)]"
              >
                Deftere dön
              </button>
            </div>
          </div>
        ) : (
          <MistakeRunner
            key={current.id}
            question={current}
            position={index + 1}
            total={queue.length}
            onAnswered={(f) => {
              setResults(old => ({ ...old, [current.id]: { mastered: f.mastered, streak: f.correctStreak ?? 0 } }));
              if (f.mastered) setSolvedCount((n) => n + 1);
            }}
            onNext={() => setIndex((i) => i + 1)}
            nextLabel={index + 1 >= queue.length ? "Turu bitir" : "Sonraki soru"}
          />
        )}
      </PageShell>
    );
  }

  // Her kavramın altında iki ayrı tür. Tekrar tarihi olan doğru, yanlış soru kuyruğuna giremez.
  const byTopic = new Map<string, UncertainGroup[]>();
  const labels = new Map(groups.map(g => [g.label.toLocaleLowerCase("tr-TR"), g.label]));
  for (const group of uncertain) {
    const key = group.label.toLocaleLowerCase("tr-TR");
    const label = labels.get(key) ?? group.label;
    labels.set(key, label);
    const entries = byTopic.get(label) ?? [];
    entries.push(group);
    byTopic.set(label, entries);
  }
  const correctOnly = [...byTopic].filter(([label]) => !groups.some(g => g.label === label));

  // ---------- liste ekranı ----------

  return (
    <PageShell
      studioId={45}
      title="Yanlışlar Defteri"
      lead={
        <>
          Denemede ve testte yanlış yaptığın sorular burada birikiyor. Bir soru
          defterden ancak <strong>üst üste iki kez</strong> doğru yaptığında
          çıkıyor — tek doğru şans olabilir.
        </>
      }
    >
      {openCount === 0 && !uncertain.length ? (
        <div className="cs-pay-card p-6 text-center">
          <p className="text-lg font-semibold text-[var(--cs-text)]">
            {masteredCount > 0
              ? "Harika! Tekrar etmen gereken bir yanlış yok."
              : "Henüz yanlışın yok."}
          </p>
          <p className="mt-2 text-sm text-[var(--cs-muted)]">
            {masteredCount > 0
              ? `Bugüne kadar ${masteredCount} soruyu defterden çıkardın.`
              : "İlk testini çöz; yanlış yaptığın sorular buraya düşer, üst üste iki doğruyla çıkar."}
          </p>
          <Link
            href="/studio/quiz"
            className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--c-action)] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[var(--c-action-hover)]"
          >
            {masteredCount > 0 ? "Test çöz" : "İlk testini çöz"}
          </Link>
        </div>
      ) : (
        <div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="cs-pay-card p-4">
              <p className="text-xs text-[var(--cs-muted)]">Bekleyen yanlış</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--cs-text)]">
                {openCount}
              </p>
            </div>
            <div className="cs-pay-card p-4">
              <p className="text-xs text-[var(--cs-muted)]">Defterden çıkan</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--cs-text)]">
                {masteredCount}
              </p>
            </div>
          </div>

          {openCount > 0 && <Link
            href="/gunluk"
            className="cs-pay-card mt-3 flex items-center justify-between gap-4 p-4 transition-transform hover:scale-[1.01]"
          >
            <span>
              <span className="block text-sm font-semibold text-[var(--cs-text)]">
                Günün turu
              </span>
              <span className="mt-1 block text-xs text-[var(--cs-muted)]">
                Konulara dağıtılmış 10 soru, beş dakika
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-[#9aa6ff]">
              Başla
              <CtaArrow />
            </span>
          </Link>}

          <div className="mt-5 flex flex-col gap-2">
            {groups.map((group) => {
              // Üç soruyu aşamamak artık soru tekrarıyla çözülmüyor: konu
              // anlaşılmamış demektir. Tekrar etmeye devam etmek yerine
              // anlatmaya davet ediyoruz.
              const stuck = group.questions.length >= 3;
              const almost = group.questions.filter((q) => q.correctStreak > 0).length;
              const sources = new Set(group.questions.map((q) => q.source));
              const sourceText = [
                sources.has("deneme") ? "deneme" : null,
                sources.has("quiz") ? "quiz" : null,
                sources.has("true_false") ? "doğru/yanlış" : null,
                sources.has("lesson_check") ? "ders sorusu" : null,
                sources.has("podcast") ? "dinleme" : null,
                sources.has("chat") ? "öğretmen sohbeti" : null,
              ]
                .filter(Boolean)
                .join(" + ");
              return (
                <div key={group.label} className="cs-pay-card p-4">
                  <button
                    type="button"
                    onClick={() => startTopic(group.label)}
                    className="flex w-full items-center justify-between gap-4 text-left"
                  >
                    <span>
                      <span className="block text-sm font-semibold text-[var(--cs-text)]">
                        {group.label}
                      </span>
                      <span className="mt-1 block text-xs text-[var(--cs-muted)]">
                        {group.questions.length} yanlış soru bekliyor
                        {sourceText ? ` · ${sourceText}` : ""}
                        {almost > 0
                          ? ` · ${almost}'i bir doğru uzakta`
                          : ""}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-[#9aa6ff]">
                      Tekrar et
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </button>

                  {byTopic.get(group.label)?.map(row => <CorrectReview group={row} key={row.prepId} />)}
                  {stuck ? (
                    <Link
                      href={`/studio/anlat?topic=${encodeURIComponent(group.label)}`}
                      className="cp-tap mt-3 inline-flex min-h-10 items-center gap-2 rounded-full bg-[var(--cx-bg-2)] px-4 text-xs font-semibold text-[var(--cs-muted)] transition-colors hover:border-[var(--c-action)] hover:text-[var(--cs-text)]"
                    >
                      Bu konu sana zor geliyor — bir de sen anlat
                    </Link>
                  ) : null}
                </div>
              );
            })}
            {correctOnly.map(([label, rows]) => (
              <div key={label} className="cs-pay-card p-4">
                <h2 className="text-sm font-semibold text-[var(--cs-text)]">{label}</h2>
                {rows.map(row => <CorrectReview group={row} key={row.prepId} />)}
              </div>
            ))}
          </div>
        </div>
      )}
    </PageShell>
  );
}
