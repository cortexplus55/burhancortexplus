import { studioScreen } from "@/lib/studio-screen";
import { XCircle } from "lucide-react";
import { MarketingPage } from "@/components/layout/marketing-page";
import { ResultCard } from "@/components/marketing/result-card";

export const metadata = { title: "Ödeme tamamlanamadı" };

export default async function OdemeBasarisizPage() {
  return (
    <MarketingPage
      variant="auth"
      title="Ödeme tamamlanamadı"
      description="İşlem iptal edildi veya banka onaylamadı."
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
        detail="Siparişin oluşmadı, hesabında bir değişiklik yok. Kartını veya bakiyeni kontrol edip fiyatlandırmadan tekrar deneyebilirsin."
        primaryHref="/fiyatlandirma"
        primaryLabel="Paketlere dön"
        secondaryHref="/iletisim"
        secondaryLabel="Destek al"
      />
    </MarketingPage>
  );
}
