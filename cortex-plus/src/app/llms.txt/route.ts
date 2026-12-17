import { loadPublicPlanOffers } from "@/lib/billing/public-plan-offers";
import { buildLlmsTxt } from "@/lib/seo/llms-txt";
import { createPublicReadClient } from "@/lib/supabase/public-read";

/**
 * `https://cortexplus.app/llms.txt` (27 Kasım 2026, GEO): girişsiz, düz metin (Markdown). İçerik `buildLlmsTxt`'te;
 * paket fiyatları ana sayfayla aynı okumadan ve aynı tazelik süresiyle (5 dakika). Okuma düşerse fiyat yazılmaz.
 */
// V1 (17 Aralık 2026): kullanıcıya göre değişmez; saatte bir tazelenir (yorum ve izin değişikliği revalidatePath ile anında).
export const revalidate = 3600;

export async function GET() {
  const offers = await loadPublicPlanOffers(createPublicReadClient());
  return new Response(buildLlmsTxt(offers), {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
