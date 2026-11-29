"use client";

import { ParitySorShell } from "@/components/parity/sor-shell";
import { ExamReadinessScreen } from "@/components/parity/exam-readiness-screen";
import type { ReadinessScreen } from "@/lib/learning/readiness-screen";
import { fixtureAccount } from "../ana-ekran/fixture";

/** Yalnız test fikstürü (E2E_FIXTURE=1): yol sonundaki "Hazırsın" ekranı, oturum kabuğunun içinde. */
export function HazirsinFixture({ screen, nextHref }: { screen: ReadinessScreen; nextHref: string }) {
  return (
    <ParitySorShell userInitial="Ö" streak={0} account={fixtureAccount(false)} chrome="session">
      <div className="cp-exam-page cp-exam-node">
        <ExamReadinessScreen screen={screen} nextHref={nextHref} />
      </div>
    </ParitySorShell>
  );
}
