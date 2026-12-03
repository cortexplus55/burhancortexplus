import { DOCUMENT_MAX_PAGES, DOCUMENT_UPLOAD_TIERS, documentUploadCost } from "@/lib/credits/config";

/*
  Belge ücretinin ön görünümü (Merkezi Kredi, 3 Aralık 2026, Burhan'ın kararı): belge başına tek kesinti, tutar toplam
  sayfanın kademesi (`documentUploadCost`). Saf: ön kontrol ucu ve testler okur. Asıl kesinti okumanın ilk adımında
  (`pdf-ingestion.ts`, `document-credits.ts`).
*/

/** Tek seferde en çok 150 sayfa: öğrenci aralık seçer ya da belgeyi böler; kredi düşmez. */
export const DOCUMENT_TOO_LARGE_WARNING =
  `Tek seferde en çok ${DOCUMENT_MAX_PAGES} sayfa yükleyebilirsin. Bu belgeden en çok ${DOCUMENT_MAX_PAGES} sayfalık bir aralık seç ya da belgeyi bölerek yükle; kredin düşmedi.`;

export type DocumentSummary = { pages: number; credits: number; maxPages: number; tooLarge: boolean };

/** Belgenin kademesi: sayfa, kredi, en çok sayfa; 150'yi aşarsa `tooLarge` ve 150 sayfalık aralığın kredisi. */
export function documentSummary(pages: number): DocumentSummary {
  const cost = documentUploadCost(Math.max(1, pages));
  if (cost.ok) return { pages: cost.pages, credits: cost.credits, maxPages: DOCUMENT_MAX_PAGES, tooLarge: false };
  const top = DOCUMENT_UPLOAD_TIERS[DOCUMENT_UPLOAD_TIERS.length - 1]!;
  return { pages: Math.max(1, Math.floor(pages)), credits: top.credits, maxPages: DOCUMENT_MAX_PAGES, tooLarge: true };
}

/**
 * İşlenebilecek en çok sayfa: bakiyenin yettiği en büyük kademe (yetmiyorsa 0) ve 150 sayfa sınırı. Bakiye bütün
 * belgeye yetiyor ve belge 150 sayfayı aşmıyorsa `null` (sınır yok).
 */
export function affordablePages(balance: number, pages: number): number | null {
  const wanted = Math.min(Math.max(1, Math.floor(pages)), DOCUMENT_MAX_PAGES);
  const cost = documentUploadCost(wanted);
  if (!Number.isFinite(balance) || (cost.ok && balance >= cost.credits)) {
    return pages > DOCUMENT_MAX_PAGES ? DOCUMENT_MAX_PAGES : null;
  }
  let best = 0;
  for (const tier of DOCUMENT_UPLOAD_TIERS) if (balance >= tier.credits) best = tier.maxPages;
  return Math.min(best, wanted);
}
