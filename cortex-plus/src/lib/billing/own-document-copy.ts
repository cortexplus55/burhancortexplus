import { DOCUMENT_TIER_LINE } from "@/lib/billing/free-tier-copy";

/**
 * Resmî müfredat kurulumunda "Kendi belgeni de ekle" seçeneğinin açıklaması (6 Kasım 2026, Paket 4). Merkezi Kredi
 * (3 Aralık 2026): belge sayfa sayısına göre kademeli kredilendirilir (`config.ts` `DOCUMENT_UPLOAD_TIERS`, tek kaynak);
 * eski "ücretsiz hesapta toplam N sayfa / Plus'ta ayda N sayfa" cümlesi kalktı. Sayılar elle yazılmaz.
 */
export const OWN_DOCUMENT_NOTE =
  `Belgen sayfa sayısına göre kredilendirilir: ${DOCUMENT_TIER_LINE}. ` +
  `Belgen bir üniteyi kapsıyorsa o ünitenin dersine "Senin belgenden ek" bölümü ünite başına bir kez eklenir.`;
