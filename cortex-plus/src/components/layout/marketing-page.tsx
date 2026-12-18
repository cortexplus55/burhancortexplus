import { ParityMarketingPage } from "@/components/parity/marketing";
import { MarketingPageBody, type MarketingPageProps } from "@/components/layout/marketing-page-shell";

export { MarketingCta, MarketingPageShell } from "@/components/layout/marketing-page-shell";

/**
 * Tanıtım sayfası kabuğu (sunucu). Bayrak `ui.v2.tanitim` `ParityMarketingPage` içinde okunur. İstemci sayfaları
 * `MarketingPageShell` kullanır (`marketing-page-shell.tsx`).
 */
export function MarketingPage({ title, description, children, variant = "marketing", contentClassName }: MarketingPageProps) {
  return (
    <ParityMarketingPage title={title} description={description} variant={variant}>
      <MarketingPageBody variant={variant} contentClassName={contentClassName}>
        {children}
      </MarketingPageBody>
    </ParityMarketingPage>
  );
}
