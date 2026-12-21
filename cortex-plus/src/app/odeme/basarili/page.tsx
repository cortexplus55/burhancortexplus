import { ParityMarketingPage } from "@/components/parity/marketing";
import { PaymentActivation } from "@/components/billing/payment-activation";
import { createClient } from "@/lib/supabase/server";
import { APP_HOME_PATH, parseOrderId } from "@/lib/payments/activation";
import { paymentReturnPath } from "@/lib/payments/purchasable";

export const metadata = { title: "Ödeme durumu" };
// Oturum çerezi ve sipariş numarası okunuyor; sayfa her istekte çizilir (Suspense sınırı yok).
export const dynamic = "force-dynamic";

/** Tutar, ürün, alıcı ve onay sunucudan gelir. Adres yalnız siparişi ve güvenli dönüş yolunu taşır. */
export default async function OdemeBasariliPage({
  searchParams,
}: {
  searchParams: Promise<{ siparis?: string | string[]; donus?: string | string[] }>;
}) {
  const { siparis, donus } = await searchParams;
  const orderId = parseOrderId(siparis);
  const back = paymentReturnPath(typeof donus === "string" ? donus : null);

  let signedIn = false;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    signedIn = Boolean(data.user);
  } catch {
    signedIn = false;
  }

  const query = new URLSearchParams();
  if (orderId) query.set("siparis", orderId);
  if (back) query.set("donus", back);
  const self = query.toString() ? `/odeme/basarili?${query.toString()}` : "/odeme/basarili";

  return (
    <ParityMarketingPage variant="auth">
      <PaymentActivation
        signedIn={signedIn}
        orderId={orderId}
        homeHref={back ?? APP_HOME_PATH}
        returnPath={self}
      />
    </ParityMarketingPage>
  );
}
