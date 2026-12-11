"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, Sparkles, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { navigateWithTransition, usePathCommitted, type TransitionDirection } from "@/lib/ui/view-transition-nav";
import "@/styles/parity-shell.css";
import "@/styles/cx-shell.css";
import "@/styles/view-transitions.css";

/**
 * Sinematik ekran geçişi fikstürü (5 Aralık 2026). Kabuğun üst çubuğu ve telefonun alt çubuğu aynı sınıflarla, üç
 * "sekme" (`/e2e/gecis/bir|iki|uc`); geçiş kabuktaki işlevin aynısı. Oturum ve ağ isteği yok.
 */
const PAGES = [
  { slug: "bir", label: "Birinci", icon: Home },
  { slug: "iki", label: "İkinci", icon: Target },
  { slug: "uc", label: "Üçüncü", icon: Sparkles },
] as const;

export function GecisFixture({ slug }: { slug: string }) {
  const pathname = usePathname();
  const router = useRouter();
  usePathCommitted(pathname);
  const current = PAGES.findIndex((page) => page.slug === slug);
  const go = (index: number) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    const direction: TransitionDirection = index > current ? "forward" : index < current ? "back" : "fade";
    navigateWithTransition(event, { href: `/e2e/gecis/${PAGES[index]!.slug}`, push: (href) => router.push(href), direction });
  };
  return (
    <div className="cp-sor-root" style={{ minHeight: "100dvh", background: "var(--cx-bg-0)" }}>
      <header className="cx-home-top">
        <span className="cx-home-logo-word">Cortex Plus</span>
        <div className="cx-home-nav">
          <nav className="cx-home-tray" aria-label="Ana bölümler">
            {PAGES.map((page, index) => (
              <Link
                key={page.slug}
                href={`/e2e/gecis/${page.slug}`}
                className={cn("cx-home-tab", index === current && "is-active cx-glass")}
                aria-current={index === current ? "page" : undefined}
                onClick={go(index)}
              >
                <page.icon className="cx-home-tab-icon" aria-hidden />
                <span>{page.label}</span>
              </Link>
            ))}
          </nav>
        </div>
        <span />
      </header>
      <main style={{ display: "grid", gap: 16, maxWidth: 720, margin: "0 auto", padding: "24px 16px 120px" }}>
        <h1 style={{ margin: 0, color: "var(--cx-text-primary)", font: "600 2rem/1.1 var(--font-ui)" }}>{PAGES[current]!.label} ekran</h1>
        {Array.from({ length: 6 }, (_, i) => (
          <section key={i} style={{ padding: 20, borderRadius: 24, background: "var(--cx-bg-1)", color: "var(--cx-text-secondary)" }}>
            {PAGES[current]!.label} ekranın {i + 1}. kartı
          </section>
        ))}
      </main>
      <nav className="cp-sor-bottomnav" aria-label="Ana gezinme" data-her-tus="iskele">
        {PAGES.map((page, index) => (
          <Link
            key={page.slug}
            href={`/e2e/gecis/${page.slug}`}
            className={cn("cp-sor-bottomnav-link", index === current && "cp-sor-bottomnav-link--active cx-glass")}
            aria-current={index === current ? "page" : undefined}
            onClick={go(index)}
          >
            <page.icon className="h-5 w-5" aria-hidden />
            <span>{page.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
