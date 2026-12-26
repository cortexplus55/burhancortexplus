import { studioScreen } from "@/lib/studio-screen";
import { CortexMark } from "@/components/brand/cortex-mark";
import { AuthHeroRing, AuthLogo } from "@/components/layout/auth-brand";
import { Check } from "lucide-react";
import Link from "next/link";
import "@/styles/cortex-premium.css";

export function PremiumAuthShell({
  studioId,
  title,
  subtitle,
  children,
}: {
  studioId: 111 | 112 | 113;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div {...studioScreen(studioId)} className="cortex-premium-auth">
      <div className="cortex-premium-auth__grid">
        <aside className="cortex-premium-auth__hero" aria-hidden={true} data-web-only>
          <div className="cortex-premium-auth__hero-inner">
            <AuthHeroRing />
            <AuthLogo decorative />
            <p className="cortex-premium-auth__brand flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-[var(--cpx-gold)]">
              <CortexMark size={20} />
              Cortex Plus
            </p>
            {/*
              Bu yan panel dekoratif: sayfanın konusu sağdaki form. Başlık
              seviyesi bunu yansıtmalı — `h1` karttaki başlıkta. Sınıf aynı
              kaldığı için görünüm değişmiyor.
            */}
            <p className="cortex-premium-auth__hero-title">
              <span className="cx-auth-tone">Sınav hazırlığını</span>{" "}
              <span>adım adım ilerlet</span>
            </p>
            <p className="cortex-premium-auth__hero-lead">
              Notundan ders, podcast, test ve sözlü pratik — kendi hızında, sınav gününe
              kadar.
            </p>
            <div className="cortex-premium-auth__badges">
              {["Adım adım çözüm", "Tüm dersler", "Mobil + web"].map((badge) => (
                <span key={badge} className="cortex-premium-auth__badge">
                  <Check className="cx-auth-badge-icon" aria-hidden strokeWidth={3} />
                  {badge}
                </span>
              ))}
            </div>
          </div>
        </aside>
        <div className="cortex-premium-auth__panel">
          <div className="cortex-premium-auth__topbar">
            <Link
              data-web-only
              href="/"
              className="cortex-premium-auth__logo inline-flex items-center gap-2"
            >
              <CortexMark size={24} />
              Cortex Plus
            </Link>
            {/* Yeni görünümde telefonda logo burada; geniş ekranda sol panelde. */}
            <AuthLogo className="cx-auth-logo--head" />
            {/* Uygulamada pazarlama başlığı yok (10 Aralık 2026, PR-1): "Ücretsiz dene" ve ana sayfa bağlantısı web'de. */}
            <Link
              data-web-only
              href="/kayit"
              className="cp-tap text-sm font-medium text-[var(--cpx-gold-hover)] hover:underline"
            >
              Ücretsiz dene
            </Link>
          </div>
          <div className="cortex-premium-auth__card">
            {/* Yeni 3B logo (9 Kasım 2026): kartın üstünde ortalanmış işaret. */}
            <div className="cx-auth-mark mb-5 flex justify-center">
              <CortexMark size={72} priority className="h-16 w-16 sm:h-[72px] sm:w-[72px]" />
            </div>
            <span className={studioId === 112 ? "v2-gem v2-gem-12 fr2-auth-symbol" : "v2-gem v2-gem-15 fr2-auth-symbol"} aria-hidden />
            <h1 className="cortex-premium-auth__title">{title}</h1>
            {subtitle ? (
              <p className="cortex-premium-auth__subtitle">{subtitle}</p>
            ) : null}
            <div className="mt-6">{children}</div>
          </div>
          <p className="mx-auto mt-8 max-w-sm text-center text-xs text-[var(--cpx-muted)]">
            <span data-web-only>
              <Link href="/" className="cp-tap-link underline hover:text-[var(--cpx-text)]">
                Ana sayfaya dön
              </Link>
              {" · "}
            </span>
            <Link href="/yardim" className="cp-tap-link underline hover:text-[var(--cpx-text)]">
              Yardım
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
