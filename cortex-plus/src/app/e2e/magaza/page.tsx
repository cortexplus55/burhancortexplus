import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { NativeSubscriptionScreen } from "@/components/billing/native-subscription-screen";
import { AccountDeletionPanel } from "@/components/profile/account-deletion-panel";
import { storeOffersFromPlans } from "@/lib/billing/store-products";

export const dynamic = "force-dynamic";

/*
  Uçtan uca fikstür (26 Kasım 2026, mağaza uyumluluğu): uygulamanın abonelik ekranı (`?platform=ios|android`) ve
  Ayarlar'daki kalıcı hesap silme bölümü (`?ekran=silme`), giriş ve veritabanı olmadan. Fiyatlar canlı plan
  satırlarının biçiminde (kuruş). `?deneme=1` (L-2): satın alma açık ve mağaza 3 günlük deneme sunuyor; `?deneme=0`:
  satın alma açık, deneme sunulmuyor ("ücretsiz" kelimesi görünmemeli). Satın alma düğmesi tarayıcıda mağazaya
  ulaşamaz ("ürün görünmüyor" der).
*/
const PLAN_ROWS = [
  { slug: "plus-haftalik", price_try: 34900, active: true },
  { slug: "plus-aylik", price_try: 59900, active: true },
  { slug: "sigma-aylik", price_try: 199900, active: true },
];

export default async function E2eMagazaPage({
  searchParams,
}: {
  searchParams: Promise<{ platform?: string; ekran?: string; deneme?: string }>;
}) {
  if (!e2eFixturesEnabled()) notFound();
  const params = await searchParams;
  if (params.ekran === "silme") {
    return (
      <main className="cp-sor-main" style={{ padding: "24px 16px" }}>
        <h1>Hesabı sil</h1>
        <AccountDeletionPanel request={null} requestedAtLabel={null} />
      </main>
    );
  }
  const platform = params.platform === "android" ? "android" : "ios";
  return (
    <main className="cp-sor-main">
      <NativeSubscriptionScreen
        platform={platform}
        offers={storeOffersFromPlans(PLAN_ROWS)}
        currentPlan={null}
        {...(params.deneme === "1" || params.deneme === "0"
          ? {
              billing: { live: true, apiKey: "e2e-only" },
              userId: "00000000-0000-4000-8000-000000000001",
              trialDaysPreview: params.deneme === "1" ? 3 : 0,
            }
          : {})}
      />
    </main>
  );
}
