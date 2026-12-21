import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { PaymentActivation } from "@/components/billing/payment-activation";

export const dynamic = "force-dynamic";

/** Uçtan uca fikstür (Paket J denetimi #5): ödeme dönüşü yoklaması; durum ucu testte taklit edilir. */
export default function E2eOdemePage() {
  if (!e2eFixturesEnabled()) notFound();
  return <PaymentActivation orderId={"cp" + "a".repeat(28)} signedIn homeHref="/e2e/odeme?bitti=1" />;
}
