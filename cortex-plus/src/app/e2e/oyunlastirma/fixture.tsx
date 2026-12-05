"use client";

import { FeedbackSettings } from "@/components/parity/feedback-settings";
import { GamificationHost } from "@/components/parity/gamification-host";
import { LevelBar } from "@/components/parity/level-bar";
import { StarsCountUp } from "@/components/parity/stars-count-up";
import { announceStarsEarned } from "@/lib/stars/events";

/**
 * Oyunlaştırma fikstürü (5 Aralık 2026): seviye çubuğu, "+N yıldız" sayacı, Ayarlar'daki ses/titreşim anahtarları ve
 * kutlama katmanı. "/api/stars" yanıtı test içinde kesilir (Playwright `route`); sayfa gerçek sunucuya gitmez.
 */
export function OyunlastirmaFixture() {
  // Tema testte `localStorage.theme` ile seçilir (next-themes); fikstür temaya dokunmaz.
  return (
    <main className="cp-sor-root" style={{ minHeight: "100dvh", padding: "24px 16px", background: "var(--cx-bg-0)" }}>
      <div style={{ display: "grid", gap: 16, maxWidth: 640, margin: "0 auto" }}>
        <StarsCountUp value={17} />
        <LevelBar total={340} />
        <FeedbackSettings />
        <button type="button" className="cp-review-btn cp-review-btn--primary" onClick={() => announceStarsEarned(40)}>
          Kazanç
        </button>
      </div>
      <GamificationHost />
    </main>
  );
}
