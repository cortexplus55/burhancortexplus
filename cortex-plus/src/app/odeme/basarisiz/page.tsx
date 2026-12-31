import { redirect } from "next/navigation";
import { parseOrderId } from "@/lib/payments/activation";
import { studioScreen } from "@/lib/studio-screen";
import { XCircle } from "lucide-react";
import { MarketingPage } from "@/components/layout/marketing-page";
import { ResultCard } from "@/components/marketing/result-card";

export const metadata = { title: "Ödeme tamamlanamadı" };

export default async function OdemeBasarisizPage({ searchParams }: { searchParams: Promise<{ siparis?: string | string[] }> }) {
  const order = parseOrderId((await searchParams).siparis);
  // Dönüş adresi ödeme kanıtı olamaz. Aynı siparişi sunucudan doğrulayan ekranı kullan.
  if (order) redirect(`/odeme/basarili?siparis=${order}`);
  return (
    <MarketingPage
      variant="auth"
      title="Ödeme tamamlanamadı"
      description="Ödeme sonucunu doğrulayamadık."
    >
      <section {...studioScreen(138)} className="v2-payment-check">
        <h2>Tekrar denemeden önce</h2>
        <ol>
          <li><a href="/odemeler">Ödeme geçmişini aç</a></li>
          <li>Banka hareketlerini kontrol et.</li>
        </ol>
      </section>
      <ResultCard
        icon={XCircle}
        tone="error"
        detail="Ödeme sonucunu doğrulamadan yeni bir ödeme başlatma."
        primaryHref="/odemeler"
        primaryLabel="Ödeme geçmişi"
        secondaryHref="/iletisim"
        secondaryLabel="Destek al"
      />
    </MarketingPage>
  );
}
