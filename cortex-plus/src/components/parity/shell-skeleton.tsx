"use client";

import "@/styles/parity-shell.css";
import "@/styles/cx-shell.css";
import "@/styles/cx-pages.css";
import "@/styles/shell-skeleton.css";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Flame, Library, Sparkles, Zap } from "lucide-react";
import { isLibraryPath, studentBottomTabs, studentTopTabs } from "@/components/parity/student-shell-nav";
import { ProfileRing } from "@/components/parity/profile-identity";
import { getCreditState, subscribeCredits } from "@/lib/credits/wallet-store";
import { meterValue } from "@/lib/credits/wallet-view";
import type { PlanIdentity } from "@/lib/student/plan-identity";
import { readShellSnapshot } from "@/lib/ui/shell-snapshot";
import { MAIN_CONTENT_ID } from "@/lib/ui/main-content";
import { usePathCommitted } from "@/lib/ui/view-transition-nav";
import "@/styles/view-transitions.css";
import { cn } from "@/lib/utils";

/**
 * Anında iskelet (4 Aralık 2026, ürün sahibinin kararı). Ölçüm: daha önce açılmamış bir öğrenci ekranına dokununca
 * 1,1–2,2 sn hiçbir şey değişmiyordu. Sayfa sunucudan gelene kadar bu bileşen çizilir: gerçek kabuğun üst çubuğu ve
 * telefonun alt çubuğu birebir aynı sınıflarla, dokunulan sekme hemen seçili, içerik yerinde sayfanın biçiminde
 * parıldayan bloklar. Seri, kredi ve profil halkası son görünen kabuktan (`shell-snapshot.ts`, kredi deposu); yoksa
 * nötr yer tutucu.
 *
 * Bu projede iskeletin kuralı (4 Eylül 2026 dersi): eşzamanlı, veri okumaz, oturum okumaz. Hangi ekrana gidildiğini
 * yalnız adresten anlar (`skeletonKind`). Ders, test ve video gibi tam ekran oturumlarda çubuk çizilmez.
 */

export type SkeletonKind = "session" | "home" | "list" | "prep" | "grid" | "profile" | "page";

const PREP_ID = "[^/]+";
const SESSION_PATHS = [
  new RegExp(`^/deneme-sinavlari/${PREP_ID}/dugum/`),
  new RegExp(`^/deneme-sinavlari/${PREP_ID}/deneme/(?!kurulum)[^/]+`),
  new RegExp(`^/deneme-sinavlari/${PREP_ID}/ders/`),
  new RegExp(`^/deneme-sinavlari/${PREP_ID}/(tekrar|video)/?$`),
];

/** Adresten iskeletin biçimi. */
export function skeletonKind(path: string): SkeletonKind {
  const bare = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  if (SESSION_PATHS.some((pattern) => pattern.test(bare))) return "session";
  if (bare === "/ogretmen") return "home";
  if (bare === "/deneme-sinavlari" || bare === "/dokumanlar" || bare === "/deneme-sinavlari/hazirliklarim") return "list";
  if (/^\/deneme-sinavlari\/[^/]+$/.test(bare) && !/^\/deneme-sinavlari\/(olustur|ara|okulum|mufredat|resmi|hazirliklarim)$/.test(bare)) {
    return "prep";
  }
  if (bare === "/araclar") return "grid";
  if (bare === "/profil") return "profile";
  return "page";
}

const NEUTRAL_IDENTITY: PlanIdentity = {
  kind: "free",
  look: "free",
  label: "",
  mark: null,
  daysLeft: null,
  aria: "Profil",
};

const noSubscribe = () => () => undefined;
const nothing = () => null;
const readCreditSummary = () => getCreditState().summary ?? null;

function Block({ className }: { className: string }) {
  return <div className={cn("cx-skeleton", className)} aria-hidden />;
}

function SkeletonContent({ kind }: { kind: SkeletonKind }) {
  if (kind === "home") {
    return (
      <div className="cx-skel cx-skel--home">
        <Block className="cx-skel-line cx-skel-line--hero" />
        <Block className="cx-skel-line cx-skel-line--sub" />
        <Block className="cx-skel-card cx-skel-card--resume" />
        <Block className="cx-skel-composer" />
      </div>
    );
  }
  if (kind === "prep") {
    return (
      <div className="cx-skel cx-skel--prep">
        <Block className="cx-skel-line cx-skel-line--title" />
        <Block className="cx-skel-bar" />
        <Block className="cx-skel-card cx-skel-card--next" />
        <div className="cx-skel-path">
          {[0, 1, 2, 3].map((index) => (
            <Block key={index} className="cx-skel-node" />
          ))}
        </div>
      </div>
    );
  }
  if (kind === "grid") {
    return (
      <div className="cx-skel">
        <Block className="cx-skel-line cx-skel-line--title" />
        <div className="cx-skel-grid">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <Block key={index} className="cx-skel-card cx-skel-card--tile" />
          ))}
        </div>
      </div>
    );
  }
  if (kind === "profile") {
    return (
      <div className="cx-skel cx-skel--profile">
        <Block className="cx-skel-avatar" />
        <Block className="cx-skel-line cx-skel-line--sub" />
        {[0, 1, 2, 3].map((index) => (
          <Block key={index} className="cx-skel-row" />
        ))}
      </div>
    );
  }
  if (kind === "list") {
    return (
      <div className="cx-skel">
        <Block className="cx-skel-line cx-skel-line--title" />
        {[0, 1, 2].map((index) => (
          <Block key={index} className="cx-skel-card" />
        ))}
      </div>
    );
  }
  return (
    <div className="cx-skel">
      <Block className="cx-skel-line cx-skel-line--title" />
      <Block className="cx-skel-line cx-skel-line--sub" />
      <Block className="cx-skel-card" />
      <Block className="cx-skel-card cx-skel-card--short" />
    </div>
  );
}

export function ShellSkeleton() {
  const pathname = usePathname() ?? "";
  // Sinematik geçiş (5 Aralık 2026): sekmeye dokununca iskelet hemen gelir; geçiş onu beklemez, onunla sürer.
  usePathCommitted(pathname);
  const kind = skeletonKind(pathname);
  const loadingLabel = "Sayfa yükleniyor";
  // Sunucu çiziminde ve hidrasyonda null (uyuşmazlık olmasın); uygulama içi geçişte son görünen kabuk.
  const snapshot = useSyncExternalStore(noSubscribe, readShellSnapshot, nothing);
  const credits = useSyncExternalStore(subscribeCredits, readCreditSummary, nothing);

  if (kind === "session") {
    return (
      <div className="cp-sor-root cp-sor-root--session" data-shell-skeleton="">
        <main id={MAIN_CONTENT_ID} className="cp-sor-main" aria-busy="true" aria-label={loadingLabel}>
          <div className="cx-skel cx-skel--session">
            <Block className="cx-skel-bar" />
            <Block className="cx-skel-line cx-skel-line--title" />
            <Block className="cx-skel-card" />
            <Block className="cx-skel-card cx-skel-card--short" />
          </div>
        </main>
      </div>
    );
  }

  const identity = snapshot?.identity ?? NEUTRAL_IDENTITY;
  const libraryActive = isLibraryPath(pathname);

  return (
    <div className={cn("cp-sor-root", kind === "home" && "cp-sor-root--home")} data-shell-skeleton="">
      <header className="cx-home-top">
        <Link href="/ogretmen" className="cx-home-logo" aria-label="Cortex Plus Ana Sayfa">
          <span className="lg" aria-hidden="true">
            <i className="gl" />
            {/* eslint-disable-next-line @next/next/no-img-element -- kabuktaki logoyla aynı dosya ve ölçü */}
            <img src="/logo-mark-trim.png" alt="" width={432} height={280} draggable={false} />
            <i className="sh" />
            <i className="fl" />
          </span>
          <span className="cx-home-logo-word">
            Cortex <span className="gp">Plus</span>
          </span>
        </Link>
        <div className="cx-home-nav">
          <nav className="cx-home-tray" aria-label="Ana bölümler">
            {studentTopTabs
              .filter((tab) => tab.id !== "profile")
              .map((tab) => {
                const active = tab.match(pathname) && !libraryActive;
                const Icon = tab.icon;
                return (
                  <Link
                    key={tab.id}
                    href={tab.href}
                    className={cn("cx-home-tab", active && "is-active cx-glass")}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon className="cx-home-tab-icon" aria-hidden />
                    <span>{tab.label}</span>
                  </Link>
                );
              })}
          </nav>
          <span className={cn("cx-home-more", libraryActive && "is-active cx-glass")} aria-hidden>
            <Library aria-hidden />
            <span className="cx-home-more-label">Kütüphane</span>
          </span>
        </div>
        <div className="cx-home-actions" aria-hidden>
          <span className="cx-home-start cx-glass">
            <Sparkles aria-hidden />
            <span className="cx-home-start-label">Başla</span>
          </span>
          <span className="cx-home-streak cx-glass">
            <Flame aria-hidden />
            <span>{snapshot ? snapshot.streak : " "}</span>
          </span>
          <span className={cn("cx-home-credits cx-glass", credits?.unlimited && "is-unlimited")}>
            <Zap aria-hidden />
            <span className="cx-home-credits-num">{meterValue(credits)}</span>
            {credits?.unlimited ? null : <span className="cx-home-credits-word">Kredi</span>}
          </span>
          <span className="cx-bell">
            <span className="cx-bell-btn cx-glass">
              <Bell aria-hidden />
            </span>
          </span>
          <span className={cn("cx-capsule", `cx-capsule--${identity.look}`)}>
            <ProfileRing initial={snapshot?.initial ?? ""} identity={identity} />
            <span className="cx-capsule-text">
              <span className="cx-capsule-name">{snapshot?.name ?? " "}</span>
              <span className={cn("cx-plan-label", `cx-plan-label--${identity.look}`)}>{identity.label}</span>
            </span>
          </span>
        </div>
      </header>

      <main id={MAIN_CONTENT_ID} className="cp-sor-main cx-app-main" aria-busy="true" aria-label={loadingLabel}>
        <SkeletonContent kind={kind} />
      </main>

      <nav className="cp-sor-bottomnav" aria-label="Ana gezinme">
        {studentBottomTabs
          .filter((tab) => tab.id !== "profile")
          .map((tab) => {
            const Icon = tab.icon;
            const active = tab.match(pathname) && !libraryActive;
            return (
              <Link
                key={tab.id}
                href={tab.href}
                className={cn("cp-sor-bottomnav-link", active && "cp-sor-bottomnav-link--active cx-glass")}
                aria-current={active ? "page" : undefined}
              >
                <Icon className="h-5 w-5" aria-hidden />
                <span>{tab.shortLabel ?? tab.label}</span>
              </Link>
            );
          })}
        <span className={cn("cp-sor-bottomnav-link", libraryActive && "cp-sor-bottomnav-link--active cx-glass")} aria-hidden>
          <Library className="h-5 w-5" aria-hidden />
          <span>Kütüphane</span>
        </span>
        {studentBottomTabs
          .filter((tab) => tab.id === "profile")
          .map((tab) => {
            const active = tab.match(pathname);
            return (
              <Link
                key={tab.id}
                href={tab.href}
                className={cn("cp-sor-bottomnav-link", active && "cp-sor-bottomnav-link--active cx-glass")}
                aria-current={active ? "page" : undefined}
                aria-label="Profil"
              >
                <ProfileRing initial={snapshot?.initial ?? ""} identity={identity} size="s" />
                <span aria-hidden>{tab.label}</span>
              </Link>
            );
          })}
      </nav>
    </div>
  );
}
