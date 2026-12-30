// Sadece bu işlemin sunucuda doğrulanan kesin iadesi yeni bir onaya izin verir.
export function isPodcastRefund(status: number, data: Record<string, unknown> | null, id: unknown) {
  return status === 409 && typeof id === "string" && id.length > 0 &&
    data?.code === "operation_refunded" && data.refunded === true &&
    data.settlement === "refunded" && data.clientRequestId === id;
}

// Stüdyo ve çok konulu kart aynı güncel teklifi okur. GET ücret ayırmaz.
// Tarife yeniden değişirse onaylanan fiyatı sunucu kesintiden önce reddeder.
export async function podcastRetryPrice(): Promise<number | undefined> {
  try {
    const res = await fetch("/api/learning/podcast/generate", { cache: "no-store", signal: AbortSignal.timeout(12000) });
    if (!res.ok) return;
    const quote = await res.json();
    if (Number.isSafeInteger(quote?.price) && quote.price >= 0) return quote.price;
  } catch { /* Eski işlem kimliğini koru. */ }
}
