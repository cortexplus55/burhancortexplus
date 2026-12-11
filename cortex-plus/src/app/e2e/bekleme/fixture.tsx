"use client";

import { NodeGenerationProgress } from "@/components/parity/node-generation-progress";
import { fixtureCallback } from "../fixture-callback";

/**
 * Bekleme fikstürü: yol adımının bekleme ekranı (10 Aralık 2026, T-2; mobilde tam ekran, masaüstünde kart) ve bekleme
 * oyunu (5 Aralık 2026). Tarayıcıda `/api/learning/exam-prep/wait-stage` (gerçek aşama) ve `/api/learning/exam-prep/review`
 * yanıtları test içinde kesilir (Playwright `route`); sayfa gerçek sunucuya gitmez.
 */
export function BeklemeFixture() {
  return (
    <main className="cp-sor-root dark" style={{ minHeight: "100dvh", background: "var(--cx-bg-0)" }}>
      <NodeGenerationProgress
        title="Dersin hazırlanıyor…"
        kind="lesson"
        nodeId="33333333-3333-4333-8333-333333333333"
        stepName="Hücre bölünmesi"
        topic="Atmosfer"
        reviewPrepId="22222222-2222-4222-8222-222222222222"
        onClose={fixtureCallback("onClose")}
      />
    </main>
  );
}
