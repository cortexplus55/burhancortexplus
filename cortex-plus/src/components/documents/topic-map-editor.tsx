"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { postDocumentProcess, requestDocumentProcessing } from "@/lib/documents/process-session";

type TopicRow = {
  id: string;
  title: string;
  learningObjective: string | null;
  studentNotes: string | null;
  pageNumbers: number[];
  isStudentEdited: boolean;
};

type Coverage = {
  status: string;
  summary: string;
  contentPages: number;
  coveredPages: number;
  skippedPages: { pageNumber: number; kind: string; reason: string }[];
  unreadablePages: { pageNumber: number; reason: string }[];
  uncoveredContentPages: { pageNumber: number; reason: string }[];
};

type Props = {
  documentId: string;
  initialTopics: TopicRow[];
  initialBoundary: "documents_only" | "allow_supporting";
  initialStatus: string;
  coverage: Coverage | null;
  /** Konu haritasının çıkarıldığı an; eski kuralla kurulmuşsa uyarılır. */
  mapUpdatedAt?: string | null;
  /** Plan CTA yalnızca harita ready/reviewed iken. */
  mapReady?: boolean;
  /**
   * Belge sayfasının başında zaten tek ana aksiyon ("Çalışma planımı oluştur"
   * ya da "Çalışmaya devam et") duruyor; aynı bağlantıyı bir de burada
   * göstermek iki birinci düğme demek. Sayfa bunu true geçiyor.
   */
  hidePlanLink?: boolean;
  /** A study plan uses this map: it is never rebuilt, so no rebuild nudge. */
  mapInUse?: boolean;
};

/**
 * Başlık kapsamı ve bölüm omurgası kuralları bu tarihte değişti. Daha
 * önce çıkarılmış haritalar eski kuralla kurulu; düğme zaten vardı ama
 * kimse öğrenciye yenilemesi gerektiğini söylemiyordu.
 */
const RULES_CHANGED_AT = Date.parse("2026-09-11T00:00:00Z");

const coverageLabels: Record<string, string> = {
  complete: "Tüm okunabilir sayfalar kapsandı",
  incomplete: "Bazı sayfalar henüz kapsanmadı",
  blocked: "Kapsam kontrolü tamamlanamadı",
};

const mapStatusLabels: Record<string, string> = {
  none: "Henüz oluşturulmadı",
  pending: "Hazırlanıyor",
  ready: "Kullanıma hazır",
  failed: "Yeniden oluşturulması gerekiyor",
  reviewed: "Gözden geçirildi",
};

export function TopicMapEditor({
  documentId,
  initialTopics,
  initialBoundary,
  initialStatus,
  coverage,
  mapUpdatedAt = null,
  mapReady = false,
  hidePlanLink = false,
  mapInUse = false,
}: Props) {
  const router = useRouter();
  const [topics, setTopics] = useState(initialTopics);
  const [boundary, setBoundary] = useState(initialBoundary);
  const [pending, startTransition] = useTransition();

  const stale =
    !mapInUse && (!mapUpdatedAt || Date.parse(mapUpdatedAt) < RULES_CHANGED_AT);

  const dirty = useMemo(() => {
    if (boundary !== initialBoundary) return true;
    if (topics.length !== initialTopics.length) return true;
    return topics.some((topic, index) => {
      const base = initialTopics[index];
      if (!base || base.id !== topic.id) return true;
      return (
        topic.title !== base.title ||
        (topic.learningObjective ?? "") !== (base.learningObjective ?? "") ||
        (topic.studentNotes ?? "") !== (base.studentNotes ?? "")
      );
    });
  }, [boundary, initialBoundary, topics, initialTopics]);

  function updateTopic(id: string, patch: Partial<TopicRow>) {
    setTopics((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  function removeTopic(id: string) {
    setTopics((rows) => rows.filter((row) => row.id !== id));
  }

  function save(markReviewed: boolean) {
    startTransition(async () => {
      const deletedIds = initialTopics
        .filter((base) => !topics.some((topic) => topic.id === base.id))
        .map((base) => ({ id: base.id, delete: true as const }));

      const edited = topics.map((topic) => {
        const base = initialTopics.find((row) => row.id === topic.id);
        return {
          id: topic.id,
          title: topic.title,
          learningObjective: topic.learningObjective,
          studentNotes: topic.studentNotes,
          ...(base &&
          topic.title === base.title &&
          (topic.learningObjective ?? "") === (base.learningObjective ?? "") &&
          (topic.studentNotes ?? "") === (base.studentNotes ?? "")
            ? {}
            : {}),
        };
      });

      const response = await fetch(
        `/api/documents/${documentId}/topic-map`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceBoundaryMode: boundary,
            topics: [...edited, ...deletedIds],
            markReviewed,
          }),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(
          result.error === "feature_disabled"
            ? "PDF öğrenme v2 kapalı."
            : "Konu haritası kaydedilemedi.",
        );
        return;
      }
      toast.success(markReviewed ? "Harita onaylandı." : "Değişiklikler kaydedildi.");
      router.refresh();
    });
  }

  function rebuild() {
    startTransition(async () => {
      const response = await fetch(
        `/api/documents/${documentId}/topic-map`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "rebuild" }),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (result.code === "topic_map_in_use") {
          toast(result.error);
          return;
        }
        toast.error(result.error ?? "Yeniden oluşturulamadı.");
        return;
      }
      if (response.status === 202) {
        // Still building: keep the rounds going and say so until it is done.
        const progress = toast.loading("Konu haritası yenileniyor…");
        const done = await requestDocumentProcessing({ documentId, post: postDocumentProcess });
        toast.dismiss(progress);
        if (!done.ok) {
          toast("Harita şimdilik yenilenemedi; mevcut haritan duruyor.");
          router.refresh();
          return;
        }
      }
      toast.success("Konu haritası yenilendi.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {coverage ? (
        <section className="cs-pay-card space-y-3 px-4 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--cs-text)]">
              Kapsam raporu
            </h2>
            <span className="text-xs text-[var(--cs-muted)]">
              {coverage.coveredPages}/{coverage.contentPages} içerik sayfası ·{" "}
              {coverageLabels[coverage.status] ?? "Kontrol ediliyor"}
            </span>
          </div>
          <p className="text-sm text-[var(--cs-text)]">{coverage.summary}</p>
          {coverage.unreadablePages.length ? (
            <ul className="space-y-1 text-xs text-red-300">
              {coverage.unreadablePages.map((page) => (
                <li key={`u-${page.pageNumber}`}>
                  Sayfa {page.pageNumber}: {page.reason}
                </li>
              ))}
            </ul>
          ) : null}
          {coverage.uncoveredContentPages.length ? (
            <ul className="space-y-1 text-xs text-amber-200">
              {coverage.uncoveredContentPages.map((page) => (
                <li key={`c-${page.pageNumber}`}>
                  Sayfa {page.pageNumber}: {page.reason}
                </li>
              ))}
            </ul>
          ) : null}
          {coverage.skippedPages.length ? (
            <ul className="space-y-1 text-xs text-[var(--cs-muted)]">
              {coverage.skippedPages.map((page) => (
                <li key={`s-${page.pageNumber}`}>
                  Sayfa {page.pageNumber} ({page.kind}): {page.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : (
        <p className="text-sm text-[var(--cs-muted)]">
          Henüz kapsam raporu yok. Aşağıdan yeniden oluşturabilirsiniz.
        </p>
      )}

      <section className="cs-pay-card space-y-3 px-4 py-4">
        <h2 className="text-sm font-semibold text-[var(--cs-text)]">
          Kaynak sınırı
        </h2>
        <label className="flex items-start gap-2 text-sm text-[var(--cs-text)]">
          <input
            type="radio"
            name="boundary"
            checked={boundary === "documents_only"}
            onChange={() => setBoundary("documents_only")}
            className="mt-1"
          />
          <span>
            Yalnızca bu belge — pratik soru üretilebilir; belgede olmayan yeni
            bilgi alanı eklenmez. Okunamayan yerler açıkça belirtilir.
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-[var(--cs-text)]">
          <input
            type="radio"
            name="boundary"
            checked={boundary === "allow_supporting"}
            onChange={() => setBoundary("allow_supporting")}
            className="mt-1"
          />
          <span>
            Destekleyici kaynaklara izin ver — ek bilgi ayrı etiketlenir (Aşama
            3+ üretimde kullanılacak).
          </span>
        </label>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--cs-text)]">
            Konu haritası ({topics.length})
          </h2>
          <p className="text-xs text-[var(--cs-muted)]">
            Durum: {mapStatusLabels[initialStatus] ?? "Kontrol ediliyor"}
          </p>
        </div>

        {topics.map((topic) => (
          <article
            key={topic.id}
            className="cs-pay-card space-y-2 px-4 py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                value={topic.title}
                aria-label="Konu adı"
                onChange={(event) =>
                  updateTopic(topic.id, { title: event.target.value })
                }
                className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/20 px-2 py-1.5 text-sm text-[var(--cs-text)]"
              />
              <button
                type="button"
                onClick={() => removeTopic(topic.id)}
                aria-label={`Konuyu sil: ${topic.title}`}
                className="text-xs text-red-300 underline"
              >
                Sil
              </button>
            </div>
            <p className="text-xs text-[var(--cs-muted)]">
              Sayfalar:{" "}
              {topic.pageNumbers.length
                ? topic.pageNumbers.join(", ")
                : "bağlı sayfa yok"}
              {topic.isStudentEdited ? " · düzenlendi" : ""}
            </p>
            <textarea
              value={topic.learningObjective ?? ""}
              onChange={(event) =>
                updateTopic(topic.id, {
                  learningObjective: event.target.value || null,
                })
              }
              placeholder="Öğrenme hedefi"
              aria-label={`${topic.title || "Konu"}: öğrenme hedefi`}
              rows={2}
              className="w-full rounded-md border border-white/10 bg-black/20 px-2 py-1.5 text-sm text-[var(--cs-text)]"
            />
            <textarea
              value={topic.studentNotes ?? ""}
              onChange={(event) =>
                updateTopic(topic.id, {
                  studentNotes: event.target.value || null,
                })
              }
              placeholder="Kendi notun (isteğe bağlı)"
              aria-label={`${topic.title || "Konu"}: kendi notun`}
              rows={2}
              className="w-full rounded-md border border-white/10 bg-black/20 px-2 py-1.5 text-sm text-[var(--cs-text)]"
            />
          </article>
        ))}
      </section>

      {mapInUse ? (
        <p className="text-xs text-[var(--cs-muted)]">
          Bu harita bir sınav hazırlığında kullanılıyor; yolun bozulmasın diye
          yeniden oluşturulmaz.
        </p>
      ) : null}

      {stale ? (
        <p className="rounded-xl border border-[color:color-mix(in_srgb,var(--cs-primary)_30%,transparent)] bg-[color:color-mix(in_srgb,var(--cs-primary)_5%,transparent)] px-4 py-3 text-sm text-[var(--cs-text)]">
          <strong>Bu harita eski kurallarla çıkarıldı.</strong>{" "}
          Yenilersen konu başlıkları belgenin konusunu taşır ve ders
          bölümleri belgenin kendi alt başlıklarından kurulur. Kendi
          düzenlediğin başlıklar silinir.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending || !dirty}
          onClick={() => save(false)}
          className="rounded-full bg-[var(--cs-primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {pending ? "Kaydediliyor…" : "Kaydet"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => save(true)}
          className="rounded-full border border-white/15 px-4 py-2 text-sm text-[var(--cs-text)] disabled:opacity-50"
        >
          Gözden geçirdim
        </button>
        {mapInUse ? null : (
          <button
            type="button"
            disabled={pending}
            onClick={rebuild}
            title={stale ? "Bu harita eski kurallarla çıkarıldı." : undefined}
            className="rounded-full border border-white/15 px-4 py-2 text-sm text-[var(--cs-text)] disabled:opacity-50"
          >
            Haritayı yeniden oluştur
          </button>
        )}
        {hidePlanLink ? null : mapReady ? (
          <a
            href={`/deneme-sinavlari/olustur?documentId=${documentId}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[color:color-mix(in_srgb,var(--cs-primary)_40%,transparent)] px-4 py-2 text-sm font-medium text-[var(--cx-text-brand)]"
          >
            Sınav hazırlığı kur
            <CtaArrow />
          </a>
        ) : (
          <span
            className="rounded-full border border-white/10 px-4 py-2 text-sm text-[var(--cs-muted)] opacity-60"
            title="Harita hazır olunca açılır"
          >
            Çalışma planı (harita bekleniyor)
          </span>
        )}
      </div>
    </div>
  );
}
