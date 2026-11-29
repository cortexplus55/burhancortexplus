/** Öğretmen motorlarının ortak kaynağı: konunun temiz çekirdek sayfaları ve etiketli yardımcı sayfalar. */
import "server-only";
import { documentRunningHeaders, ensureCleanPages } from "@/lib/documents/clean-pages";
import { corePageRun } from "@/lib/learning/core-pages";
import type { SupportPage } from "@/lib/learning/topic-support-load";
import { excludedSiblingBoundaryBlock } from "@/lib/learning/sibling-topics";
import { narrowPagesToTopic, topicPageWindow } from "@/lib/learning/topic-section";
import { prepTopicVocabulary } from "@/lib/documents/generation-context";
import { ALL_TOPICS_LABEL } from "@/lib/learning/prep-wide-target";
import type { NodePayloadInput } from "./generate";

/**
 * Öğretmen motorlarının kaynağı: konunun kendi belgesi ve sayfaları; support, kendi dosyası dışından
 * gelen yardımcı sayfalar (defter, test, kart fotoğrafı; topic-support-pages.ts, 19 Ekim 2026).
 */
export type LessonCore = { documentId: string; pages: number[]; support?: SupportPage[] };

/** Temiz çekirdek sayfalar, ardından etiketli yardımcı sayfalar. */
export function withSupport(clean: { page: number; text: string }[], core: LessonCore | null) {
  return [...clean.map((item) => ({ page: item.page, text: item.text })), ...(core?.support ?? [])];
}

/**
 * Temiz çekirdek sayfalar ya da belgesiz; öğretmen motorlarının ortak kaynağı (Doğru/Yanlış, kartlar).
 *
 * 29 Kasım 2026 (canlı denetim): ders ve konu testi kaynağı konunun bölümüne daraltıyordu (6 Kasım), Doğru/Yanlış ve
 * kartlar daraltmıyordu: aynı sayfayı paylaşan notta son bölümün önermeleri ve kartları sayfanın başındaki bölümden
 * yazılıyordu. Artık aynı pencere (`topicCorePages`) ve aynı daraltma (`narrowPagesToTopic`).
 */
export async function teacherPages(
  input: NodePayloadInput,
  core: LessonCore | null,
) {
  const singleTopic = Boolean(core && input.prepId && input.topicLabel !== ALL_TOPICS_LABEL);
  const siblingsEarly = singleTopic
    ? prepTopicVocabulary(input.service, input.prepId!).catch(() => [] as { label: string; subtopics: string[] }[])
    : Promise.resolve([] as { label: string; subtopics: string[] }[]);
  const edges = core ? await documentRunningHeaders(input.service, core.documentId) : [];
  const clean = core
    ? await ensureCleanPages(input.service, {
        userId: input.userId,
        documentId: core.documentId,
        pages: singleTopic
          ? await topicCorePages(input.service, core.documentId, core.pages, input.topicLabel)
          : corePageRun(core.pages),
        edges,
      })
    : [];
  const pages = withSupport(clean, core);
  if (!singleTopic) return { edges, pages };
  const vocabulary = await siblingsEarly;
  const scoped = narrowPagesToTopic<{ page: number; text: string; label?: string }>(
    pages,
    input.topicLabel,
    vocabulary.map((entry) => entry.label),
    { supportVocabulary: vocabulary },
  );
  return { edges, pages: scoped.pages };
}

/**
 * Kardeş ünite sınır bloğu (19 Kasım 2026, Faz 1-A §1): yalnız belgeli üretimde ve aynı sayfaları paylaşan ünite
 * varsa; yoksa boş.
 */
export function siblingBoundaryLine(input: Pick<NodePayloadInput, "topicLabel" | "excludedSiblingTopics">, core: LessonCore | null): string {
  return core ? excludedSiblingBoundaryBlock(input.topicLabel, input.excludedSiblingTopics) : "";
}

/**
 * Konunun çekirdek sayfaları, konunun kendi başlığından başlayan pencereyle (`topicPageWindow`). Sayfa sayısı
 * pencereye sığıyorsa sorgu yok, sonuç bugünkü `corePageRun` ile aynı.
 */
export async function topicCorePages(
  service: NodePayloadInput["service"],
  documentId: string,
  pages: readonly number[],
  topic: string,
  max = 6,
): Promise<number[]> {
  const unique = [...new Set(pages.filter((page) => Number.isInteger(page) && page > 0))];
  if (unique.length <= max) return corePageRun([...pages], max);
  const { data, error } = await service
    .from("document_pages")
    .select("page_number, text_content")
    .eq("document_id", documentId)
    .in("page_number", unique.slice(0, 120));
  if (error || !data?.length) return corePageRun([...pages], max);
  const texts: Record<number, string> = {};
  for (const row of data as { page_number: number; text_content: string | null }[]) texts[row.page_number] = row.text_content ?? "";
  return topicPageWindow(unique, texts, topic, max, (list, limit) => corePageRun(list, limit));
}
