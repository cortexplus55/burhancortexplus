"use client";

import { ParitySorShell } from "@/components/parity/sor-shell";
import { ToolsHub } from "@/components/parity/tools-hub";
import { UiScope } from "@/lib/ui-v2/scope";
import { fixtureAccount } from "../ana-ekran/fixture";

/**
 * Yalnız test fikstürü (E2E_FIXTURE=1). `v2`: /araclar'ın `ui.v2.studyo` açıkken yaptığı gibi (Faz 8). `broke`: kredisi
 * hiç kalmamış ücretsiz hesap (Merkezi Kredi, 4 Aralık 2026): kredi isteyen stüdyo kartı kilitli, basınca "Yetersiz
 * Kredi" penceresi.
 */
export function StudyoFixture({
  plus,
  v2 = false,
  broke = false,
  tek = false,
}: {
  plus: boolean;
  v2?: boolean;
  broke?: boolean;
  /** P9 (`?ui=tek`): ui.v2.studyoTek açıkken (iki sekme, tek dil). */
  tek?: boolean;
}) {
  const base = fixtureAccount(plus);
  const account =
    broke && base.credits
      ? { ...base, balance: 0, credits: { ...base.credits, periodCredits: 0, bonusTopupCredits: 0, totalCredits: 0 } }
      : base;
  return (
    <ParitySorShell userInitial="Ö" streak={2} account={account}>
      <UiScope keys={[...(v2 || tek ? ["studyo"] : []), ...(tek ? ["studyoTek"] : [])]}>
        <ToolsHub gated={v2 || tek} tabs={tek} />
      </UiScope>
    </ParitySorShell>
  );
}
