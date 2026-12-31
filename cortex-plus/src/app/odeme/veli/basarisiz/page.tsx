import { redirect } from "next/navigation";
import { parseOrderId } from "@/lib/payments/activation";
import { XCircle } from "lucide-react";
import { MarketingPage } from "@/components/layout/marketing-page";
import { ResultCard } from "@/components/marketing/result-card";
import { PARENT_PAY_PATH } from "@/lib/payments/parent-link";

export const metadata = { title: "Ödeme tamamlanmadı" };
export const dynamic = "force-dynamic";

/** Dönüş adresi tek başına ödemenin gerçekleşmediğini kanıtlamaz. */
export default async function ParentPayFailedPage({ searchParams }: {
  searchParams: Promise<{ token?: string | string[]; siparis?: string | string[] }>;
}) {
  const { token, siparis } = await searchParams;
  const order = parseOrderId(siparis);
  if (order && typeof token === "string" && /^[A-Za-z0-9._-]{20,600}$/.test(token)) {
    redirect(`${PARENT_PAY_PATH}/${token}/tamam?siparis=${order}`);
  }
  return (
    <MarketingPage variant="auth" title="Ödeme tamamlanmadı" description="Ödeme sonucunu doğrulayamadık.">
      <ResultCard
        icon={XCircle}
        tone="error"
        detail="Yeni bir ödeme başlatmadan önce banka hareketlerinizi kontrol edin."
        primaryHref="/iletisim"
        primaryLabel="Destek"
        secondaryHref="/"
        secondaryLabel="Ana sayfa"
      />
    </MarketingPage>
  );
}
