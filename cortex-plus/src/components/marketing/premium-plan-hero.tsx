import { CREDIT_POOLS_SENTENCE, NO_FEATURE_LOCK_SENTENCE, WELCOME_GIFT_SENTENCE } from "@/lib/billing/free-tier-copy";

/** Merkezi Kredi (3 Aralık 2026): hediye, kilit yok ve iki havuz; cümleler tek kaynaktan (`free-tier-copy.ts`). */
const DEFAULT_DESCRIPTION = `${WELCOME_GIFT_SENTENCE} ${NO_FEATURE_LOCK_SENTENCE} ${CREDIT_POOLS_SENTENCE} Web aboneliği kendiliğinden yenilenmez.`;

export function PremiumPlanHero({
  eyebrow = "Plus",
  title = "Daha fazla çalış, sınırda kalma",
  description = DEFAULT_DESCRIPTION,
  align = "center",
  headingLevel = "h2",
}: {
  eyebrow?: string;
  title?: string;
  description?: string;
  align?: "center" | "start";
  /**
   * Sayfada tek bir `h1` olmalı. Bu blok `/fiyatlandirma`'da sayfanın kendi
   * başlığının altında bir bölüm; orada `h2`. `/pay`'de ise sayfanın konusu
   * bunun kendisi, orada `h1` geçilir.
   */
  headingLevel?: "h1" | "h2";
}) {
  const Heading = headingLevel;
  return (
    <header className={align === "center" ? "text-center" : "text-left"}>
      <p className="cortex-premium-section-eyebrow">{eyebrow}</p>
      <Heading className="cortex-premium-section-title mt-2">{title}</Heading>
      <p className="mt-2 text-sm leading-relaxed text-[var(--cs-muted)]">
        {description}
      </p>
    </header>
  );
}
