"use client";

import { useEffect, useRef } from "react";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { PageShell } from "@/components/parity/page-shell";
import { ToolsHub } from "@/components/parity/tools-hub";
import { CreditUsageBody } from "@/components/credits/credit-usage-body";
import { UsagePageBody } from "@/components/credits/usage-overview";
import { EntitlementUiProvider, useEntitlementUi, type UsageUi } from "@/components/entitlements/entitlement-ui";
import { openInsufficientCredits } from "@/lib/credits/wallet-store";
import { ledgerEntriesFromRows, type LedgerRow, type WalletSummary } from "@/lib/credits/wallet-view";
import type { UsageRow } from "@/lib/credits/usage-view";
import { fixtureAccount } from "../ana-ekran/fixture";
import type { FixturePlan } from "../ana-ekran/plan";

export type KullanimScreen = "kullanim" | "studyo" | "pencere" | "yetmedi";

/** Fiyatlar (kuruş): veritabanındaki etkin planlarla aynı. Verilince sağlayıcı ağa gitmez. */
const PRICES = { plusMonthly: 59_900, plusWeekly: 34_900, sigmaMonthly: 199_900 };

function summaryFor(plan: FixturePlan): WalletSummary {
  if (plan === "plus") {
    return { periodCredits: 372, periodCreditsTotal: 600, periodExpiresAt: "2027-01-10T09:00:00.000Z", bonusTopupCredits: 0, totalCredits: 372, unlimited: false };
  }
  if (plan === "week") {
    return { periodCredits: 120, periodCreditsTotal: 350, periodExpiresAt: "2026-12-22T09:00:00.000Z", bonusTopupCredits: 0, totalCredits: 120, unlimited: false };
  }
  if (plan === "sigma") {
    return { periodCredits: 1_650, periodCreditsTotal: 2_200, periodExpiresAt: "2027-01-10T09:00:00.000Z", bonusTopupCredits: 40, totalCredits: 1_690, unlimited: false };
  }
  return { periodCredits: 2, periodCreditsTotal: 5, periodExpiresAt: "2026-12-17T21:00:00.000Z", bonusTopupCredits: 12, totalCredits: 14, unlimited: false, freeDaily: true };
}

const ROWS: UsageRow[] = [
  { label: "Ders + Canlı Defter", count: 18, credits: 108 },
  { label: "Podcast", count: 3, credits: 90 },
  { label: "Konu testi", count: 12, credits: 48 },
  { label: "Soru çözümü", count: 20, credits: 40 },
  { label: "Öğretmenle sohbet", count: 30, credits: 30 },
];
const EARNED: UsageRow[] = [
  { label: "Hoş geldin hediyesi", count: 1, credits: 25 },
  { label: "Davet hediyesi", count: 2, credits: 30 },
];
const LEDGER: LedgerRow[] = [
  { id: "l1", created_at: "2026-12-16T15:20:00.000Z", entry_type: "debit", delta: -6, feature_key: "lesson" },
  { id: "l2", created_at: "2026-12-16T10:05:00.000Z", entry_type: "debit", delta: -30, feature_key: "podcast" },
  { id: "l3", created_at: "2026-12-15T09:00:00.000Z", entry_type: "welcome_grant", delta: 25 },
];

/**
 * Yükseltme penceresi (kilitli podcast kartına dokunulmuş gibi). `auto` ise açık gelir (görüntü); değilse örnek ekranın
 * iskele düğmesi açar (her-tuş taraması pencerenin arkasındaki öğeleri ölçmesin).
 */
function OpenPlanSheet({ auto }: { auto: boolean }) {
  const ui = useEntitlementUi();
  const done = useRef(false);
  const open = () => ui?.openSheet({ state: "locked", reason: "feature_requires_plus", requiredPlan: "plus" }, "podcast.create");
  useEffect(() => {
    if (!auto || done.current || !ui) return;
    done.current = true;
    open();
  });
  return auto ? null : (
    <button type="button" className="cp-tap" data-her-tus="iskele" onClick={open}>
      Yükseltme penceresini aç
    </button>
  );
}

/** "Kredi yetmedi" penceresi (tahta isteği 402 dönmüş gibi): `auto` ise açık gelir, değilse iskele düğmesi açar. */
function OpenShortfall({ auto }: { auto: boolean }) {
  const done = useRef(false);
  const open = () => openInsufficientCredits({ required: 25, available: 12, deficit: 13, sourcePath: "/api/learning/board" });
  useEffect(() => {
    if (!auto || done.current) return;
    done.current = true;
    open();
  });
  return auto ? null : (
    <button type="button" className="cp-tap" data-her-tus="iskele" onClick={open}>
      Kredi yetmedi penceresini aç
    </button>
  );
}

export function KullanimFixture({ plan, screen, off, autoOpen = false }: { plan: FixturePlan; screen: KullanimScreen; off: boolean; autoOpen?: boolean }) {
  const account = fixtureAccount(plan);
  const usage: UsageUi | null = off ? null : { tariff: "v2", planLocks: plan === "free" };
  const summary = summaryFor(plan);
  const ledger = ledgerEntriesFromRows(LEDGER);
  const body =
    screen === "studyo" ? (
      <ToolsHub deck={{ dueCount: 0, total: 0 }} gated={!off} cram={{ href: "/e2e/sinav-sabahi", prepTitle: "YKS Matematik" }} />
    ) : (
      <PageShell width="read" title="Kredi & Kullanım">
        {off ? (
          <CreditUsageBody summary={summary} ledger={ledger} ledgerStatus="ready" headingLevel="h2" />
        ) : (
          <UsagePageBody summary={summary} unlimited={false} rows={ROWS} earned={EARNED} status="ready" ledger={ledger} />
        )}
      </PageShell>
    );
  return (
    <ParitySorShell userInitial="Ö" userName="Öğrenci" streak={2} account={{ ...account, credits: summary }} usage={usage} planV2={!off}>
      <EntitlementUiProvider prices={PRICES} usage={usage}>
        {body}
        {screen === "pencere" ? <OpenPlanSheet auto={autoOpen} /> : null}
        {screen === "yetmedi" ? <OpenShortfall auto={autoOpen} /> : null}
      </EntitlementUiProvider>
    </ParitySorShell>
  );
}
