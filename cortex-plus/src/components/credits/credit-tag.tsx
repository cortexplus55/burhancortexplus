"use client";

import { useEntitlementUi } from "@/components/entitlements/entitlement-ui";
import type { FeatureKey } from "@/lib/credits/config";
import { creditTagLabel } from "@/lib/credits/usage-view";
import { cn } from "@/lib/utils";
import "@/styles/credits.css";

/**
 * K2 (17 Aralık 2026, bayrak `ui.v2.kullanim`): pahalı düğmede küçük kredi etiketi ("30 Kredi"). Rakam `config.ts`'ten,
 * öğrencinin tarifesine göre (K1). Bayrak kapalıyken, ucuz işte ve kabuğu olmayan sayfada hiçbir şey çizmez.
 */
export function CreditTag({ feature, className }: { feature: FeatureKey | null | undefined; className?: string }) {
  const usage = useEntitlementUi()?.usage ?? null;
  if (!usage || !feature) return null;
  const label = creditTagLabel(feature, usage.tariff);
  if (!label) return null;
  return (
    <span className={cn("cx-credit-tag", className)} data-testid="credit-tag">
      {label}
    </span>
  );
}
