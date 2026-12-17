import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { commitCredits, refundCredits, reserveCredits, type ReservationResult } from "@/lib/credits/service";
import { documentUploadCost, scannedDocumentCreditsV2 } from "@/lib/credits/config";
import {
  DOCUMENT_RESERVATION_PREFIX,
  LEGACY_DOCUMENT_RESERVATION_PREFIX,
  documentReservationKey,
  parseDocumentReservationKey,
} from "@/lib/documents/document-reservation-key";

/*
  Belge ücreti (Merkezi Kredi, 3 Aralık 2026, Burhan'ın kararı): belge başına TEK kesinti `DOCUMENT_UPLOAD`, tutar
  toplam sayfadan kademeli (`documentUploadCost`: 1–10 sayfa 2, 11–50 sayfa 5, 51–150 sayfa 10 Kredi; metin sayfası ve
  fotoğraf / taranmış sayfa aynı sayılır, fotoğraf setinde fotoğraf sayısı). 150 sayfayı aşan belge kredi düşmeden
  reddedilir (önizleme `preflight` ve okumanın ilk adımı). Anahtar belgeye bağlı (`doc:<belge>`): pencereli işleme,
  kaldığı yerden süren okuma, baş kopyası ve parça kopyaları ikinci kez ücretlenmez (kopyalar hiç ayırmaz).

  Yaşam döngüsü: okumanın ilk adımında ayrılır; belge bitince kesinleşir; belge kalıcı olarak düşerse iade.
  Taranmış kitabın okuması öğrenci ilerledikçe duraklar (`settleDocumentHold`): belge kullanılabilir olduğu için ücret
  o anda kesinleşir. Eski sayfa başı (`DOCUMENT_PAGE_PROCESS`) ve taranmış sayfa (`DOCUMENT_SCAN_PAGE`) ücretleri
  yalnız göçten önce açılmış ayırmalarda kalır.
*/

/** Belgenin süren (kesinleşmemiş) ayırması: yeni anahtar, yoksa göçten önce açılmış eski anahtar. */
export async function documentReservation(
  service: SupabaseClient,
  userId: string,
  documentId: string,
): Promise<{ id: string; status: string; firstPage: number } | null> {
  const { data } = await service
    .from("credit_reservations")
    .select("id, status, idempotency_key, created_at")
    .eq("user_id", userId)
    .in("action_code", ["DOCUMENT_UPLOAD", "DOCUMENT_PAGE_PROCESS"])
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(200);
  for (const row of data ?? []) {
    const key = String(row.idempotency_key ?? "");
    if (!key.startsWith(`${DOCUMENT_RESERVATION_PREFIX}${documentId}`) && !key.startsWith(`${LEGACY_DOCUMENT_RESERVATION_PREFIX}${documentId}`)) continue;
    const parsed = parseDocumentReservationKey(key);
    if (parsed?.documentId === documentId) {
      return { id: String(row.id), status: String(row.status), firstPage: parsed.firstPage };
    }
  }
  return null;
}

export type DocumentCharge =
  | { ok: true; reservationId: string | null; credits: number; alreadyCharged: boolean }
  | { ok: false; reason: "document_too_large" | "document_empty"; pages: number; maxPages: number }
  | { ok: false; reason: "refused"; refusal: Extract<ReservationResult, { ok: false }> };

/**
 * Belgenin tek kesintisi. `pages` belgenin işlenecek toplam sayfası (metin + fotoğraf / taranmış). Aynı belge ikinci
 * kez ücretlenmez: ayırma sürüyorsa ya da kesinleştiyse onun kimliği döner (`alreadyCharged`).
 */
export async function chargeDocumentUpload(
  service: SupabaseClient,
  input: { userId: string; documentId: string; pages: number; /** K1: taranmış ya da fotoğraf belge (yeni tarifede 3 sayfa 1 kredi). */ scanned?: boolean },
): Promise<DocumentCharge> {
  const cost = documentUploadCost(input.pages);
  if (!cost.ok) {
    return {
      ok: false,
      reason: cost.error === "DOCUMENT_TOO_LARGE" ? "document_too_large" : "document_empty",
      pages: cost.pages,
      maxPages: cost.maxPages,
    };
  }
  const key = documentReservationKey(input.documentId);
  // Belge zaten ücretlendiyse (kaldığı yerden süren okuma, pencereli işleme; göçten önce eski anahtarla
  // `document_process_<belge>` ücretlenmiş belge de) ikinci kez ücretlenmez ve harcama sigortasına takılmaz: süren
  // ayırma varsa o kesinleşir.
  const [current, legacy] = await Promise.all([
    service
      .from("credit_reservations")
      .select("id, status")
      .eq("user_id", input.userId)
      .eq("idempotency_key", key)
      .in("status", ["pending", "committed"])
      .limit(1),
    service
      .from("credit_reservations")
      .select("id, status")
      .eq("user_id", input.userId)
      .like("idempotency_key", `${LEGACY_DOCUMENT_RESERVATION_PREFIX}${input.documentId}%`)
      .in("status", ["pending", "committed"])
      .limit(1),
  ]);
  const previous = current.data?.[0] ?? legacy.data?.[0];
  if (previous && typeof previous.id === "string") {
    return {
      ok: true,
      reservationId: previous.status === "pending" ? previous.id : null,
      credits: 0,
      alreadyCharged: true,
    };
  }

  const reservation = await reserveCredits(service, input.userId, "DOCUMENT_UPLOAD", key, input.pages, {
    amount: cost.credits,
    amountV2: input.scanned ? (scannedDocumentCreditsV2(input.pages) as { credits: number }).credits : cost.credits,
    metadata: { document_id: input.documentId, pages: input.pages },
  });
  if (reservation.ok) return { ok: true, reservationId: reservation.reservationId, credits: reservation.cost, alreadyCharged: false };
  if (reservation.reason === "operation_in_progress" || reservation.reason === "operation_completed") {
    const { data } = await service
      .from("credit_reservations")
      .select("id, status")
      .eq("user_id", input.userId)
      .eq("idempotency_key", key)
      .in("status", ["pending", "committed"])
      .maybeSingle();
    const id = typeof data?.id === "string" ? data.id : null;
    if (id) return { ok: true, reservationId: data?.status === "pending" ? id : null, credits: 0, alreadyCharged: true };
  }
  return { ok: false, reason: "refused", refusal: reservation };
}

/** Belge bitti: süren ücret kesinleşir. */
export async function commitDocumentCredits(service: SupabaseClient, userId: string, documentId: string) {
  const reservation = await documentReservation(service, userId, documentId);
  if (!reservation) return;
  await commitCredits(service, reservation.id);
}

/** Belge kalıcı olarak düştü (okuma ya da harita): süren ücret aynı havuzlara iade. */
export async function refundDocumentCredits(service: SupabaseClient, userId: string, documentId: string) {
  const reservation = await documentReservation(service, userId, documentId);
  if (reservation) await refundCredits(service, reservation.id).catch(() => {});
}

/**
 * Okuma duraklıyor (taranmış kitap, öğrenci ilerledikçe okunur): okunan kısım kullanılabilir olduğu için belge ücreti
 * kesinleşir (tek kesinti; sonraki pencereler aynı anahtarla yeniden ücretlenmez). Okuma sürerken (kira dolu)
 * dokunulmaz. `readThrough` eski imzayla uyum için.
 */
export async function settleDocumentHold(
  service: SupabaseClient,
  input: { userId: string; documentId: string; readThrough: number },
): Promise<boolean> {
  const { data: state } = await service
    .from("document_ingestion_state")
    .select("lease_until, reservation_id")
    .eq("document_id", input.documentId)
    .maybeSingle();
  if (!state?.reservation_id) return false;
  if (state.lease_until && Date.parse(String(state.lease_until)) > Date.now()) return false;
  const reservation = await documentReservation(service, input.userId, input.documentId);
  if (!reservation || reservation.id !== state.reservation_id || input.readThrough < 1) return false;
  const { data: released } = await service
    .from("document_ingestion_state")
    .update({ reservation_id: null })
    .eq("document_id", input.documentId)
    .eq("reservation_id", reservation.id)
    .is("lease_token", null)
    .select("document_id");
  if (!released?.length) return false;
  await commitCredits(service, reservation.id);
  return true;
}
