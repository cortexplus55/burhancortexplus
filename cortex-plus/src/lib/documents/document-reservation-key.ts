/*
  Belge ücreti ayırmasının anahtarı. Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): belge başına TEK kesinti
  (`DOCUMENT_UPLOAD`, sayfa kademesi `documentUploadCost`), anahtar belgeye bağlı: `doc:<belge>`. Pencereli işleme,
  kaldığı yerden süren okuma ve baş/parça kopyaları aynı anahtarı kullanır (ikinci kez ücretlenmez).

  Eski anahtar (`document_process_<belge>`, kaldığı yerden süren okumada `_p<ilk sayfa>`) göçten önce açılmış
  ayırmalar için okunmaya devam eder: takılı ayırma temizliği (credits/service.ts) belgeyi bu ayrıştırıcıyla bulur.
*/

const PREFIX = "doc:";
const LEGACY_PREFIX = "document_process_";
const RESUME = /^_p(\d+)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Yeni ayırmanın öneki. */
export const DOCUMENT_RESERVATION_PREFIX = PREFIX;
/** Göçten önce açılmış ayırmanın öneki (yalnız okuma). */
export const LEGACY_DOCUMENT_RESERVATION_PREFIX = LEGACY_PREFIX;

/** Belgenin ücret anahtarı (`doc:<belge>`). */
export function documentReservationKey(documentId: string): string {
  return `${PREFIX}${documentId}`;
}

/** Anahtardan belge (ve eski anahtarda ayırmanın kapsadığı ilk sayfa; yenide 1). Başka anahtar → null. */
export function parseDocumentReservationKey(key: string): { documentId: string; firstPage: number } | null {
  if (key.startsWith(PREFIX)) {
    const documentId = key.slice(PREFIX.length);
    return UUID.test(documentId) ? { documentId, firstPage: 1 } : null;
  }
  if (!key.startsWith(LEGACY_PREFIX)) return null;
  const rest = key.slice(LEGACY_PREFIX.length);
  const documentId = rest.slice(0, 36);
  if (!UUID.test(documentId)) return null;
  const suffix = rest.slice(36);
  if (!suffix) return { documentId, firstPage: 1 };
  const resume = RESUME.exec(suffix);
  return resume ? { documentId, firstPage: Number(resume[1]) } : null;
}
