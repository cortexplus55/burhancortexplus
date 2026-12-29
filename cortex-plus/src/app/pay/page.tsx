import { paymentReturnPath } from "@/lib/payments/purchasable";
import { createServiceClient } from "@/lib/supabase/server";
import { loadCreditForecast } from "@/lib/credits/forecast-server";
import { creditTariff } from "@/lib/credits/tariff";
import { PLAN_DISPLAY_NAMES } from "@/lib/student/plan-identity";
import { AppShell } from "@/components/layout/app-shell";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";
import "@/styles/ui-v2-pay.css";
// P13: odeme pay'den sonra (fikstürle aynı sıra); kurallar zaten sıradan bağımsız yazıldı.
import "@/styles/ui-v2-odeme.css";
import { SubscriptionCards } from "@/components/parity/subscription-cards";
import { PromoRedeem } from "@/components/billing/promo-redeem";
import { requireUser } from "@/lib/auth/session";
import { getSubscriptionBadge } from "@/lib/student/subscription-badge";
import { getUserEntitlements } from "@/lib/billing/entitlements";
import { paytrCheckoutMode } from "@/lib/payments/paytr";
import Link from "next/link";
import { getStudentAccountContext } from "@/lib/student/account-context";
import { FounderBadge } from "@/components/student/founder-chip";
import { headers } from "next/headers";
import { nativePlatformFromUserAgent } from "@/lib/platform/native-ua";
import { storeBillingFor } from "@/lib/billing/store-billing-config";
import { NativeSubscriptionScreen } from "@/components/billing/native-subscription-screen";
import {
  GO_PASS,
  STORE_CONSUMABLES,
  STORE_PRODUCTS,
  storeConsumableOffers,
  storeOffersFromPlans,
} from "@/lib/billing/store-products";

export const metadata = { title: "Abonelik" };

/** Referans ürün `/pay` — uygulama içi Plus satın alma (checkout altyapısı /paketler ile aynı). */
export default async function PayPage({ searchParams }: { searchParams: Promise<{ kod?: string | string[]; returnTo?: string | string[] }> }) {
  const { supabase, user } = await requireUser();
  // Mobil uygulamada (26 Kasım 2026, App Store 3.1.1 / Google Play): yalnız mağaza aboneliği. PayTR, veli ödeme
  // bağlantısı, kampanya kodu ve "Plus'ın bir ayı" satışı uygulamada çizilmez.
  const service = await Promise.resolve().then(() => createServiceClient()).catch(() => null);
  const forecast = service ? await loadCreditForecast(service, user.id).catch(() => null) : null;
  const nativePlatform = nativePlatformFromUserAgent((await headers()).get("user-agent"));
  if (nativePlatform) {
    const { returnTo } = await searchParams;
    const [planRows, entitlements, account] = await Promise.all([
      supabase.from("plans").select("slug, price_try, description, active").in(
        "slug",
        [...STORE_PRODUCTS.map((product) => product.slug), ...STORE_CONSUMABLES.map((item) => item.slug)],
      ),
      getUserEntitlements(supabase, user.id),
      getStudentAccountContext(supabase, user.id).catch(() => null),
    ]);
    return (
      <AppShell focus>
        <NativeSubscriptionScreen
          returnTo={paymentReturnPath(typeof returnTo === "string" ? returnTo : null)}
          forecast={forecast}
          platform={nativePlatform}
          offers={storeOffersFromPlans(planRows.data)}
          consumables={storeConsumableOffers(planRows.data)}
          currentPlan={!entitlements.isPremium ? null : entitlements.planSlug === GO_PASS.slug
            ? PLAN_DISPLAY_NAMES.week : (entitlements.badge ?? entitlements.planName ?? "Plus")}
          founder={account?.isAdmin === true}
          billing={storeBillingFor(nativePlatform)}
          userId={user.id}
        />
      </AppShell>
    );
  }
  // Beta kodu bağlantısı (/pay?kod=BETA-…): kutu dolu açılır, öğrenci "Kodu kullan"a basar.
  const kodParam = (await searchParams).kod;
  const initialCode = (Array.isArray(kodParam) ? kodParam[0] : kodParam)?.slice(0, 40) ?? "";

  const [extendedPlans, currentBadge, entitlements, account, payV2, odemeV2] = await Promise.all([
    supabase
      .from("plans")
      .select(
        "id, slug, name, description, price_try, credit_amount, is_premium, billing_period, tier, period_days",
      )
      .eq("active", true)
      .order("sort_order"),
    getSubscriptionBadge(supabase, user.id),
    getUserEntitlements(supabase, user.id),
    getStudentAccountContext(supabase, user.id).catch(() => null),
    uiV2("pay", user.id),
    // P13 (17 Aralık 2026): ödeme ekranı sade görünüm (yalnız görünüş).
    uiV2("odeme", user.id),
  ]);
  // Kurucu hesabı (8 Kasım 2026): bütün özellikler açık; "Plus'a yükselt" satışı yerine hesabın durumu.
  const founder = account?.isAdmin === true;
  const tariff = forecast?.tariff ?? (service ? await creditTariff(service, user.id) : undefined);

  let plans = extendedPlans.data;
  if (extendedPlans.error) {
    const { data: legacyPlans } = await supabase
      .from("plans")
      .select("id, name, description, price_try, credit_amount, is_premium")
      .eq("active", true)
      .order("sort_order");
    plans = (legacyPlans ?? []).map((plan) => ({
      ...plan,
      slug: null,
      billing_period: null,
      tier: null,
      period_days: null,
    }));
  }

  return (
    <AppShell focus>
      <UiScope keys={[...(payV2 ? ["pay"] : []), ...(odemeV2 ? ["odeme"] : [])]}>
      {founder ? (
        <section className="cp-pay-founder" aria-label="Hesabının durumu">
          <FounderBadge />
          <h1>Bütün özellikler açık</h1>
          <p>Kurucu hesabında ödeme gerekmez ve işlemler krediden düşmez. Aşağıdaki paketler öğrencinin gördüğü hâliyle duruyor.</p>
          <Link href="/krediler" className="cp-pay-founder-link">
            Kredi &amp; Kullanım
          </Link>
        </section>
      ) : null}
      <div id="planlar">
        <SubscriptionCards
          forecast={founder ? null : forecast}
          tariff={tariff}
          plans={plans ?? []}
          embedded
          headingLevel={founder ? "h2" : "h1"}
          currentBadge={currentBadge}
          currentPlanSlug={entitlements.planSlug}
          checkoutEnabled={paytrCheckoutMode() !== null}
          twoToneHeading={odemeV2}
        />
      </div>
      {/* Merkezi Kredi (3 Aralık 2026): "Plus'ın bir ayı" adet tablosu kalktı; kartlar kredi ve süreyi söyler. */}
      <PromoRedeem initialCode={initialCode} />
      </UiScope>
    </AppShell>
  );
}
