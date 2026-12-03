import { ParityMarketingPage } from "@/components/parity/marketing";
import { PaymentActivation } from "@/components/billing/payment-activation";
import { createClient } from "@/lib/supabase/server";
import { APP_HOME_PATH, activationParams } from "@/lib/payments/activation";
import { paymentReturnPath } from "@/lib/payments/purchasable";

export const metadata = { title: "Ödeme alındı" };
// Oturum çerezi ve `?kaynak=` okunuyor; sayfa her istekte çizilir (Suspense sınırı yok).
export const dynamic = "force-dynamic";

/**
 * PayTR'nin başarılı ödeme dönüşü (31 Ekim 2026). Plus'ı açan sunucu bildirimi 5-15 sn sonra
 * gelebildiği için sayfa düz bir "Ödeme alındı" kartı değil: durumu yoklayan ekran
 * (`PaymentActivation`). Oturum telefonda düştüyse yoklama başlamaz, giriş bağlantısı çıkar.
 * Hesapsız velinin bağlantıyla ödemesi kendi sayfalarında (`/odeme/veli/...`), buraya gelmez.
 *
 * 3 Aralık 2026 (Merkezi Kredi): Ek Kredi de aynı ekrandan doğrulanır (`tur=ek-kredi`, `miktar=`); `donus=` (güvenli iç
 * yol) varsa onay gelince öğrenci çalıştığı sayfaya döner.
 */
export default async function OdemeBasariliPage({
  searchParams,
}: {
  searchParams: Promise<{ kaynak?: string; tur?: string; miktar?: string; donus?: string }>;
}) {
  const { kaynak, tur, miktar, donus } = await searchParams;
  const forChild = kaynak === "veli";
  const purchase = activationParams({ tur: tur ?? null, miktar: miktar ?? null });
  const back = paymentReturnPath(donus ?? null);

  let signedIn = false;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    signedIn = Boolean(data.user);
  } catch {
    signedIn = false;
  }

  const query = new URLSearchParams();
  if (forChild) query.set("kaynak", "veli");
  if (purchase) {
    query.set("tur", "ek-kredi");
    if (purchase.credits) query.set("miktar", String(purchase.credits));
  }
  if (back) query.set("donus", back);
  const self = query.toString() ? `/odeme/basarili?${query.toString()}` : "/odeme/basarili";

  return (
    <ParityMarketingPage variant="auth">
      <PaymentActivation
        signedIn={signedIn}
        forChild={forChild}
        purchase={purchase}
        homeHref={back ?? APP_HOME_PATH}
        returnPath={self}
      />
    </ParityMarketingPage>
  );
}
