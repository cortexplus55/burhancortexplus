import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/guards";
import { isAdminUser } from "@/lib/auth/roles";
import { storeBillingFor } from "@/lib/billing/store-billing-config";
import { STORE_PRODUCTS } from "@/lib/billing/store-products";
import { trialOfferAccountState } from "@/lib/billing/store-trial";
import { STORE_TRIAL_DAYS, STORE_TRIAL_PLAN_SLUG, storeTrialCredits } from "@/lib/credits/config";
import { nativePlatformFromUserAgent } from "@/lib/platform/native-ua";

export const dynamic = "force-dynamic";

/**
 * Deneme teklifi ekranının sunucu tarafı (11 Aralık 2026, L-2). Yalnız okur. Teklif ancak uygulamada, mağaza satışı
 * açıkken (`storeBillingFor`), kurucu değilken ve hesabın süren bir Plus/Sigma'sı (deneme dahil) yokken döner. Fiyat
 * `plans` satırından. `auto`: hesap yeni ve daha önce mağaza denemesi almamış (teklif kayıttan sonra bir kez kendiliğinden
 * açılabilir). Mağazanın hesap için denemeyi gerçekten sunup sunmadığına cihaz karar verir (`storeTrialQuote`).
 */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "app-trial-offer", limit: 20 });
  if (!guard.ok) return guard.response;
  const { supabase, service, userId } = guard.ctx;

  const none = NextResponse.json({ offer: null });
  const platform = nativePlatformFromUserAgent(request.headers.get("user-agent"));
  if (!platform) return none;
  const billing = storeBillingFor(platform);
  if (!billing.live || !billing.apiKey) return none;
  const product = STORE_PRODUCTS.find((item) => item.slug === STORE_TRIAL_PLAN_SLUG);
  if (!product) return none;

  const nowIso = new Date().toISOString();
  const [founder, plan, subs, trials, account] = await Promise.all([
    isAdminUser(service, userId).catch(() => true),
    service.from("plans").select("price_try, active").eq("slug", STORE_TRIAL_PLAN_SLUG).maybeSingle(),
    service
      .from("subscriptions")
      .select("id, plans!inner(is_premium)")
      .eq("user_id", userId)
      .eq("status", "active")
      .eq("plans.is_premium", true)
      .gt("current_period_end", nowIso)
      .limit(1),
    service.from("store_trials").select("order_id", { count: "exact", head: true }).eq("user_id", userId),
    supabase.auth.getUser().catch(() => null),
  ]);
  const row = plan.data as { price_try?: number; active?: boolean } | null;
  // Okunamayan durumda teklif sunulmaz: yanlış "ücretsiz" sözü verilmesin.
  if (plan.error || subs.error || !row || row.active === false || typeof row.price_try !== "number" || row.price_try <= 0) return none;
  const state = trialOfferAccountState({
    createdAt: account?.data.user?.created_at ?? null,
    now: new Date(),
    premium: (subs.data ?? []).length > 0,
    founder,
    // Tablo henüz yoksa (göç uygulanmadı) daha önce deneme alınmamış sayılır.
    hadStoreTrial: !trials.error && (trials.count ?? 0) > 0,
  });
  if (!state.offer) return none;
  return NextResponse.json({
    offer: {
      productId: product.productId,
      priceKurus: Math.round(row.price_try),
      days: STORE_TRIAL_DAYS,
      credits: storeTrialCredits(),
    },
    apiKey: billing.apiKey,
    // RevenueCat öğrencinin kendi kimliğiyle kurulur (mağaza bildirimi aynı hesaba yazılsın).
    userId,
    auto: state.auto,
  });
}
