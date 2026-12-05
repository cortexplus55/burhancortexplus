"use client";

import { NodeGenerationProgress } from "@/components/parity/node-generation-progress";

/**
 * Bekleme oyunu fikstürü (5 Aralık 2026): yol adımı bekleme kartı, hazırlık kimliğiyle. Tarayıcıda `/api/learning/exam-prep/review`
 * yanıtları test içinde kesilir (Playwright `route`); sayfa gerçek sunucuya gitmez.
 */
export function BeklemeFixture() {
  return (
    <main className="cp-sor-root dark" style={{ minHeight: "100dvh", background: "var(--cx-bg-0)" }}>
      <NodeGenerationProgress
        title="Dersin hazırlanıyor…"
        kind="lesson"
        topic="Atmosfer"
        reviewPrepId="22222222-2222-4222-8222-222222222222"
        onClose={() => undefined}
      />
    </main>
  );
}
