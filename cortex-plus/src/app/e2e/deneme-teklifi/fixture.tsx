"use client";

import { useState } from "react";
import { TrialOfferScreen } from "@/components/billing/trial-offer-screen";
import { TRIAL_OFFER_DEFAULT_BALANCE } from "@/lib/billing/store-trial";
import { fixtureCallback } from "@/app/e2e/fixture-callback";

const START = new Date("2026-12-11T09:00:00+03:00");
const PRICE_KURUS = 59900;

export function TrialOfferFixture({ balance }: { balance?: number | null }) {
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <main className="cp-sor-main" style={{ padding: 24 }}>
        <p data-testid="trial-offer-closed">Teklif kapandı.</p>
        <button type="button" data-her-tus="iskele" onClick={() => setOpen(true)}>
          Teklifi yeniden aç
        </button>
      </main>
    );
  }
  return (
    <TrialOfferScreen
      priceKurus={PRICE_KURUS}
      start={START}
      balance={balance === undefined ? TRIAL_OFFER_DEFAULT_BALANCE : balance}
      busy={busy}
      onStart={() => {
        setBusy(true);
        fixtureCallback("onStart")();
      }}
      onContinue={() => setOpen(false)}
      onRestore={fixtureCallback("onRestore")}
      onClose={() => setOpen(false)}
    />
  );
}
