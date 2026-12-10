import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { documentRunningHeaders, ensureCleanPages } from "@/lib/documents/clean-pages";
import { loadDocumentGenerationContext, topicScopeLine } from "@/lib/documents/generation-context";
import { corePageRun } from "@/lib/learning/core-pages";
import type { TeacherLessonMode } from "@/lib/learning/teacher-lesson";
import { topicsScopeLine } from "@/lib/learning/studio-topics";

export type StudioTeacherSource = {
  mode: TeacherLessonMode;
  pages: { page: number; text: string }[];
  edges: string[];
  fileName: string | null;
  /** Belgenin tamamından mı (öğrenci tamamını istedi ya da yazdığı konu belgede yoktu). */
  wholeDocument: boolean;
  /** Yazılan konu belgede bulundu mu; false ise ekran "belgenin tamamından hazırladım" der. */
  matched: boolean;
  /** Konu istendiyse yazara kapsam satırı (`topicScopeLine`): sayfadaki başka başlıklar bölüm olmaz. */
  scopeLine: string;
};

/** Sesli görüşmenin dökümü kaynak olduğunda belgede kullanılan ad (kartlar yazarına "dosya adı" olarak gider). */
export const CONVERSATION_SOURCE_NAME = "Sesli görüşme";

/**
 * Sohbet metni kaynağı (4 Aralık 2026, sesli görüşme sonu kısayolu): konuşmanın dökümü tek sayfalık belge gibi verilir;
 * motor belge kipinde yalnız bu metinden yazar. Metni okuyan ve sahipliği denetleyen `conversation-source.ts`.
 */
export function conversationTeacherSource(text: string): StudioTeacherSource {
  return {
    mode: "document",
    pages: [{ page: 1, text }],
    edges: [],
    fileName: CONVERSATION_SOURCE_NAME,
    wholeDocument: true,
    matched: true,
    scopeLine: "",
  };
}

/**
 * Araçlar kısayolları (kart, podcast) için öğretmen motorunun kaynağı
 * (3 Ekim 2026). Belge seçildiyse konunun bitişik çekirdek sayfaları temiz
 * metinle; seçilmediyse belgesiz (konu) kipi. Belge hazır değilse null —
 * çağıran kredi ayırmadan 409 döner.
 */
export async function studioTeacherSource(
  service: SupabaseClient,
  input: { userId: string; topic: string; documentId?: string | null; topics?: readonly string[] },
): Promise<StudioTeacherSource | null> {
  // Birden çok konu (10 Aralık 2026): belgesiz istekte yazar konuların adlarını ve "her birine yer ver" satırını alır.
  const many = input.topics && input.topics.length >= 2 ? input.topics : undefined;
  if (!input.documentId) {
    const scopeLine = many ? topicsScopeLine(many) : "";
    return { mode: "topic", pages: [], edges: [], fileName: null, wholeDocument: false, matched: true, scopeLine };
  }
  const context = await loadDocumentGenerationContext(
    service,
    input.userId,
    input.documentId,
    input.topic,
    many ? { topics: many } : {},
  );
  if (!context) return null;
  const edges = await documentRunningHeaders(service, input.documentId);
  const clean = await ensureCleanPages(service, {
    userId: input.userId,
    documentId: input.documentId,
    // Konu istendiyse bitişik çekirdek (ders gibi tek birim); tamamı istendiyse her konudan seçilmiş
    // sayfalar olduğu gibi (19 Ekim 2026: 8 sayfalık notta podcast son iki dönemi atlıyordu).
    // Birden çok konuda her konunun sayfaları zaten seçili (toplam ≤ 14); bitişik çekirdeğe kesilmez.
    pages: context.wholeDocument || context.topicTitles ? context.topicPages : corePageRun(context.topicPages),
    edges,
  });
  if (!clean.length) return null;
  return {
    mode: "document",
    pages: clean.map((item) => ({ page: item.page, text: item.text })),
    edges,
    fileName: context.fileName,
    wholeDocument: context.wholeDocument,
    matched: context.matched,
    scopeLine: context.topicTitles ? topicsScopeLine(context.topicTitles) : topicScopeLine(context, input.topic),
  };
}
