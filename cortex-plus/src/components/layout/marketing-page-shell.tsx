import Link from "next/link";
import { cn } from "@/lib/utils";
import { ParityMarketingShell } from "@/components/parity/marketing-shell";
import { CinematicPrimaryCta } from "@/components/marketing/cinematic-cta";
import { WELCOME_CTA } from "@/lib/credits/config";

type MarketingPageProps = {
  title: string;
  description?: string;
  children?: React.ReactNode;
  variant?: "marketing" | "auth" | "legal";
  /** İçerik kabının ek sınıfları (ör. uzun liste sayfasında daha geniş alt boşluk). */
  contentClassName?: string;
};

/** Sayfa gövdesi: tanıtım varyantında ortak genişlik kabı, öbürlerinde içerik olduğu gibi. */
export function MarketingPageBody({
  variant = "marketing",
  contentClassName,
  children,
}: Pick<MarketingPageProps, "variant" | "contentClassName" | "children">) {
  return variant === "marketing" ? (
    <div className={cn("mx-auto max-w-6xl px-4 pb-16", contentClassName)} data-cinematic-reveal>
      {children}
    </div>
  ) : (
    <>{children}</>
  );
}

/**
 * İstemci sayfaları için (P14, 18 Aralık 2026): bayrak okuyucusu sunucuya özel olduğu için `MarketingPage` yerine bu
 * sürüm kullanılır; çıktı bayrak kapalıyken `MarketingPage` ile aynıdır.
 */
export function MarketingPageShell({ title, description, children, variant = "marketing", contentClassName }: MarketingPageProps) {
  return (
    <ParityMarketingShell title={title} description={description} variant={variant}>
      <MarketingPageBody variant={variant} contentClassName={contentClassName}>
        {children}
      </MarketingPageBody>
    </ParityMarketingShell>
  );
}

/** P14 (`ui.v2.tanitim`): açıkken kayıt düğmesi öbür kayıt düğmeleriyle aynı etiketi taşır. */
export function MarketingCta({ tanitim = false }: { tanitim?: boolean } = {}) {
  return (
    <div className="mt-10 flex flex-wrap gap-3">
      <CinematicPrimaryCta label={tanitim ? WELCOME_CTA : "Başla"} />
      <Link
        href="/fiyatlandirma"
        className={cn("mk-btn-outline inline-flex px-8 py-3 text-sm font-medium")}
      >
        CORTEX PLUS SATIN AL
      </Link>
    </div>
  );
}

export type { MarketingPageProps };
