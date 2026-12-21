import { ParentPayShell, ParentPaymentUnverified } from "@/components/billing/veli/parent-pay-shell";

export const metadata = { title: "Ödeme durumu" };

/** Eski dönüş adresi sipariş veya imzalı bağlantı içermediğinden onay gösteremez. */
export default function ParentPayThanksPage() {
  return (
    <ParentPayShell>
      <ParentPaymentUnverified />
    </ParentPayShell>
  );
}
