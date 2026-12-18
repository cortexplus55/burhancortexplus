"use client";

import { SubscriptionCards } from "@/components/parity/subscription-cards";

const PLANS = [
  { id: "plus-haftalik", name: "Sınav Haftası", description: null, price_try: 34900, credit_amount: 2700, is_premium: true, billing_period: "weekly", tier: "plus", period_days: 7 },
  { id: "plus-aylik", name: "Plus", description: null, price_try: 59900, credit_amount: 600, is_premium: true, billing_period: "monthly", tier: "plus", period_days: 30 },
  { id: "sigma-aylik", name: "Sigma", description: null, price_try: 199900, credit_amount: 60000, is_premium: true, billing_period: "monthly", tier: "sigma", period_days: 30 },
  // Merkezi Kredi (3 Aralık 2026): tek seferlik, süresiz Ek Kredi.
  { id: "ek-kredi-200", slug: "ek-kredi-200", name: "200 Ek Kredi", description: null, price_try: 19900, credit_amount: 200, is_premium: false, billing_period: "one_time", tier: null, period_days: null },
  { id: "ek-kredi-600", slug: "ek-kredi-600", name: "600 Ek Kredi", description: null, price_try: 59900, credit_amount: 600, is_premium: false, billing_period: "one_time", tier: null, period_days: null },
];

export function PaketlerFixture({ twoToneHeading = false }: { twoToneHeading?: boolean }) {
  return (
    <div id="planlar">
      <SubscriptionCards plans={PLANS} embedded headingLevel="h1" currentBadge={null} currentAllowance={0} checkoutEnabled twoToneHeading={twoToneHeading} />
    </div>
  );
}
