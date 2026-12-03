import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Senaryo öğrencinin kendi podcast'i mi (Merkezi Kredi, 3 Aralık 2026). Podcast'in bedeli üretimde tek seferde düşer
 * (`PODCAST_GENERATE`, 15 Kredi, sesi dahil); ses ucu yalnız öğrencinin kayıtlı bir podcast'inin satırlarını ücretsiz
 * seslendirir. Ses ucu senaryoyu istemciden alıyor: doğrulama olmadan herhangi bir metin bedava seslendirilirdi.
 *
 * Arama yeri: Çalışma Stüdyosu podcast'leri (`podcasts`), hazırlığın podcast önbelleği (`exam_prep_podcasts`) ve yol
 * adımının kaydı (`exam_prep_node_attempts`, gövde `chapters`). İlk satırın metniyle jsonb içerme sorgusu, sonra her
 * satır (konuşmacı + metin) aynı kayıtta aranır. Okuma düşerse false (çağıran sesi sesli okuma tarifesiyle ücretlendirir).
 */
type Line = { text: string; speaker: string };

const chaptersWith = (first: string) => [{ lines: [{ text: first }] }];

const SOURCES: { table: string; column: string; filter: (first: string) => unknown }[] = [
  { table: "podcasts", column: "chapters", filter: chaptersWith },
  { table: "exam_prep_podcasts", column: "chapters", filter: chaptersWith },
  { table: "exam_prep_node_attempts", column: "payload", filter: (first) => ({ chapters: chaptersWith(first) }) },
];

function linesOf(value: unknown): Line[] {
  const chapters = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { chapters?: unknown }).chapters)
      ? ((value as { chapters: unknown[] }).chapters)
      : [];
  const out: Line[] = [];
  for (const chapter of chapters) {
    const lines = chapter && typeof chapter === "object" ? (chapter as { lines?: unknown }).lines : null;
    if (!Array.isArray(lines)) continue;
    for (const line of lines) {
      if (line && typeof line === "object" && typeof (line as Line).text === "string") {
        out.push({ text: (line as Line).text, speaker: String((line as Line).speaker ?? "") });
      }
    }
  }
  return out;
}

export async function isOwnedPodcastScript(service: SupabaseClient, userId: string, lines: readonly Line[]): Promise<boolean> {
  const first = lines[0];
  if (!first) return false;
  for (const source of SOURCES) {
    try {
      const { data, error } = await service
        .from(source.table)
        .select(source.column)
        .eq("user_id", userId)
        .contains(source.column, source.filter(first.text) as Record<string, unknown>)
        .limit(5);
      if (error || !data?.length) continue;
      const owned = (data as unknown as Record<string, unknown>[]).some((row) => {
        const known = new Set(linesOf(row[source.column]).map((line) => `${line.speaker}\u0000${line.text}`));
        return lines.every((line) => known.has(`${line.speaker}\u0000${line.text}`));
      });
      if (owned) return true;
    } catch {
      // Sıradaki kaynağa bak.
    }
  }
  return false;
}
