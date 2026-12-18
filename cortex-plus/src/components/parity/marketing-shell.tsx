import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
import "@/styles/parity-marketing.css";
import "@/styles/cinematic-home.css";
import "@/styles/ui-v2-tanitim.css";
import { ParitySiteHeader } from "@/components/marketing/parity-site-header";
import { MARKETING_NAV } from "@/lib/parity/marketing-nav";
import { EXAM_LANDING_LINKS } from "@/lib/marketing/exam-landing-links";
import { GUIDE_INDEX_PATH, SUBJECT_INDEX_PATH } from "@/lib/marketing/content-hub-links";
import { CinematicPageHero } from "@/components/marketing/cinematic-page-hero";
import { CinematicScrollReveal } from "@/components/marketing/cinematic-scroll-reveal";
import { CookiePreferencesButton } from "@/components/legal/cookie-banner";
import { LOGO_FULL_ASPECT } from "@/components/brand/logo-oran";
import { MAIN_CONTENT_ID } from "@/lib/ui/main-content";


export { ParitySiteHeader } from "@/components/marketing/parity-site-header";

export function ParitySiteFooter() {
  return (
    <footer className="cs-marketing border-t border-[var(--mk-border)] py-12 text-sm text-[var(--mk-muted)]">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 md:grid-cols-3 lg:grid-cols-5">
        <div>
          {/* Yeni 3B logo (9 Kasım 2026): pazarlama kabuğu temadan bağımsız hep koyu, açık yazılı sürüm. */}
          <Link
            href="/"
            aria-label="Cortex Plus ana sayfa"
            className="inline-flex min-h-11 items-center rounded-md outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mk-primary)]"
          >
            <Image
              src="/logo-full.png"
              width={Math.round(36 * LOGO_FULL_ASPECT)}
              height={36}
              alt="Cortex Plus"
              draggable={false}
              className="h-9 w-auto select-none"
            />
          </Link>
          <p className="mt-2">Çalışma ve sınav hazırlığı için AI öğretmen.</p>
        </div>
        <div className="mk-footer-links flex flex-col gap-2">
          <Link href="/ornek">Nasıl çalışır</Link>
          {/* Ders ve rehber dizinleri (27 Kasım 2026, SEO): ana sayfadan iki tıkta her ders ve rehber. */}
          <Link href={SUBJECT_INDEX_PATH}>Dersler</Link>
          <Link href={GUIDE_INDEX_PATH}>Rehber</Link>
          {MARKETING_NAV.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
        </div>
        {/* Sınav açılış sayfaları (27 Kasım 2026, SEO): her pazarlama sayfasından, ana sayfa dahil, tek tıkta. */}
        <nav className="mk-footer-links flex flex-col gap-2" aria-label="Sınava göre hazırlık">
          {EXAM_LANDING_LINKS.map((link) => (
            <Link key={link.path} href={link.path}>
              {link.navLabel}
            </Link>
          ))}
        </nav>
        <div className="mk-footer-links flex flex-col gap-2">
          <Link href="/gizlilik">Gizlilik</Link>
          <Link href="/kvkk">KVKK</Link>
          <Link href="/kullanim-kosullari">Kullanım koşulları</Link>
          <Link href="/cerez-politikasi">Çerez politikası</Link>
          {/* Google Play hesap silme politikası (26 Kasım 2026): giriş yapmadan silme yolu her sayfadan bulunur. */}
          <Link href="/hesap-silme">Hesap silme</Link>
          {/* Kurul'un çerez rehberi: rıza her sayfadan kolayca geri alınabilmeli (7 Kasım 2026). */}
          <CookiePreferencesButton className="mk-footer-pref" />
          {/* Mesafeli satışta bu dördü sitede erişilebilir olmak zorunda. */}
          <Link href="/mesafeli-satis">Mesafeli satış sözleşmesi</Link>
          <Link href="/on-bilgilendirme">Ön bilgilendirme formu</Link>
          <Link href="/iptal-iade">İptal ve iade</Link>
          <Link href="/teslimat">Teslimat</Link>
        </div>
        <div className="mk-footer-links flex flex-col gap-2">
          <Link href="/iletisim">Bize ulaşın</Link>
          <Link href="/kunye">Künye</Link>
        </div>
      </div>
    </footer>
  );
}

export function ParityMarketingShell({
  children,
  title,
  description,
  className,
  variant = "marketing",
  tanitim = false,
  titanyum = false,
}: {
  children?: React.ReactNode;
  title?: string;
  description?: string;
  className?: string;
  variant?: "marketing" | "auth" | "legal" | "home";
  /** P14 (`ui.v2.tanitim`): açıkken kabuk `data-ui="tanitim"` alır, üst çubuğun kayıt düğmesi ortak etiketle ikincil hap olur. */
  tanitim?: boolean;
  /** Titanyum ana düğme (`ui.v2.titanyum`): açıkken kök `data-ui` listesine "titanyum" eklenir. */
  titanyum?: boolean;
}) {
  const shellClass = cn(
    "cs-marketing cinematic-marketing flex min-h-screen flex-col",
    variant === "home" && "cinematic-home",
    variant === "auth" && "cinematic-auth",
    className,
  );

  // Bayraklar kapalıyken kökte `data-ui` yok (DOM eskisiyle aynı); yalnız P14 açıkken "tanitim".
  const uiKeys = [tanitim && "tanitim", titanyum && "titanyum"].filter(Boolean).join(" ");

  return (
    <div className={shellClass} {...(uiKeys ? { "data-ui": uiKeys } : {})}>
      <ParitySiteHeader tanitim={tanitim} />
      <CinematicScrollReveal>
        <main id={MAIN_CONTENT_ID} className="min-w-0 flex-1">
          {title && variant === "marketing" ? (
            <CinematicPageHero title={title} description={description} />
          ) : null}
          {variant === "auth" ? (
            <div className="mk-auth-stack">
              {title ? (
                <div className="mb-6 text-center" data-cinematic-reveal>
                  <h1 className="mk-display text-3xl">{title}</h1>
                  {description ? (
                    <p className="mt-2 text-sm text-[var(--mk-muted)]">
                      {description}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {children}
            </div>
          ) : variant === "legal" ? (
            <div className="mx-auto max-w-6xl px-4 pb-16 pt-10" data-cinematic-reveal>
              <h1 className="mk-display text-3xl md:text-4xl">{title}</h1>
              {description ? (
                <p className="mt-3 max-w-2xl text-[var(--mk-muted)]">
                  {description}
                </p>
              ) : null}
              <div className="mt-8">{children}</div>
            </div>
          ) : (
            children
          )}
        </main>
      </CinematicScrollReveal>
      <ParitySiteFooter />
    </div>
  );
}
