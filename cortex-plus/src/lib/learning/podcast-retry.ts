// Sadece bu işlemin sunucuda doğrulanan kesin iadesi yeni bir onaya izin verir.
export function isPodcastRefund(status: number, data: Record<string, unknown> | null, id: unknown) {
  return status === 409 && typeof id === "string" && id.length > 0 &&
    data?.code === "operation_refunded" && data.refunded === true &&
    data.settlement === "refunded" && data.clientRequestId === id;
}

// Stüdyo ve çok konulu kart aynı güncel teklifi okur. GET ücret ayırmaz.
// Tarife yeniden değişirse onaylanan fiyatı sunucu kesintiden önce reddeder.
export async function podcastQuote(documentId?:string):Promise<{price:number;weakTopics:string[]} | undefined> {
  try {
    const query = documentId ? "?weakDocumentId="+encodeURIComponent(documentId) : "";
    const res = await fetch("/api/learning/podcast/generate"+query, { cache: "no-store", signal: AbortSignal.timeout(12000) });
    if (!res.ok) return;
    const quote = await res.json();
    if (!Number.isSafeInteger(quote?.price) || quote.price < 0) return;
    const weakTopics = documentId && Array.isArray(quote.weakTopics) && quote.weakTopics.length<=3 &&
      quote.weakTopics.every((topic:unknown)=>typeof topic==="string" && topic.trim() && topic.length<=120)
      ? quote.weakTopics : [];
    return {price:quote.price,weakTopics};
  } catch { /* Eski işlem kimliğini koru. */ }
}

export async function podcastRetryPrice(): Promise<number | undefined> {
  return (await podcastQuote())?.price;
}

// Kesin iade, kayıtlı bölümün teslim edildiğini ya da yeni ücret onayını göstermez.
export const PODCAST_REVIEW = "Kredin iade edildi. Bölüm kayıtlı ama teslimi doğrulanamadı. Yeniden ücret alınmadı.";
export const PODCAST_UNCONFIRMED = "Bölümün teslimi doğrulanamadı. Kredi durumunu işlem geçmişinden kontrol edebilirsin.";
export const PODCAST_UPDATE = "Bu ekran eski. Dersini kaydettikten sonra sayfayı yenile ve önce kayıtlı podcast’lerini kontrol et.";

export function isPodcastReview(status: number, data: Record<string, unknown> | null, id: unknown) {
  return status === 409 && typeof id === "string" && id.length > 0 &&
    data?.code === "podcast_refund_review" && data.settlement === "refunded" &&
    data.delivery === "unverified" && data.clientRequestId === id;
}
