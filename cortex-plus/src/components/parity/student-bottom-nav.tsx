"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode, Ref } from "react";
import { Library, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { isLibraryPath, isPlusPath, studentBottomTabs } from "@/components/parity/student-shell-nav";
import { PLUS_CLOSE_LABEL, PLUS_LABEL } from "@/lib/mobile/home";

/**
 * Telefon alt çubuğu (10 Aralık 2026, PR-4B; ürün sahibinin kararı): hap tepside dört öğe (Ana Sayfa, Sınavlar,
 * Kütüphane, Profil) ve sağında ayrı 56 px yuvarlak "+". 13 Kasım'ın beşli çubuğu ve 26 Kasım / 4 Aralık'ın "beşli
 * kalır" kararı bilerek değişti: Stüdyo sekmesi "+" eylem sayfasına taşındı. Kabuk ve anında iskelet aynı parçayı
 * çizer (`skeleton`: dokunulmaz yer tutucular, veri yok).
 */
export function StudentBottomNav({
  pathname,
  profileIcon,
  profileLabel,
  libraryOpen = false,
  onLibrary,
  plusOpen = false,
  onPlus,
  plusRef,
  onTab,
  onClickCapture,
  skeleton = false,
}: {
  pathname: string;
  profileIcon: ReactNode;
  profileLabel: string;
  libraryOpen?: boolean;
  onLibrary?: () => void;
  plusOpen?: boolean;
  onPlus?: () => void;
  plusRef?: Ref<HTMLButtonElement>;
  onTab?: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
  onClickCapture?: () => void;
  skeleton?: boolean;
}) {
  const libraryActive = isLibraryPath(pathname);
  const plusActive = isPlusPath(pathname);
  const tab = (id: string) => studentBottomTabs.find((item) => item.id === id)!;
  const link = (id: "home" | "exams" | "profile") => {
    const item = tab(id);
    const active = item.match(pathname) && !libraryActive && !plusActive;
    const Icon = item.icon;
    return (
      <Link
        key={item.id}
        href={item.href}
        className={cn("cp-sor-bottomnav-link", active && "cp-sor-bottomnav-link--active cx-glass")}
        aria-current={active ? "page" : undefined}
        aria-label={id === "profile" ? profileLabel : undefined}
        onClick={(event) => onTab?.(event, item.href)}
      >
        {id === "profile" ? profileIcon : <Icon className="h-5 w-5" aria-hidden />}
        <span aria-hidden={id === "profile" ? true : undefined}>{item.shortLabel ?? item.label}</span>
      </Link>
    );
  };
  return (
    <nav className="cp-sor-bottomnav" aria-label="Ana gezinme" data-bottom-nav onClickCapture={onClickCapture}>
      <div className="cp-sor-bottomnav-tray">
        {link("home")}
        {link("exams")}
        {skeleton ? (
          <span className={cn("cp-sor-bottomnav-link", libraryActive && "cp-sor-bottomnav-link--active cx-glass")} aria-hidden>
            <Library className="h-5 w-5" aria-hidden />
            <span>Kütüphane</span>
          </span>
        ) : (
          <button
            type="button"
            className={cn("cp-sor-bottomnav-link", libraryActive && "cp-sor-bottomnav-link--active cx-glass")}
            aria-haspopup="dialog"
            aria-expanded={libraryOpen}
            onClick={onLibrary}
          >
            <Library className="h-5 w-5" aria-hidden />
            <span>Kütüphane</span>
          </button>
        )}
        {link("profile")}
      </div>
      {skeleton ? (
        <span className="cp-sor-bottomnav-plus" data-on={plusActive || undefined} aria-hidden>
          <Plus aria-hidden />
        </span>
      ) : (
        <button
          ref={plusRef}
          type="button"
          className="cp-sor-bottomnav-plus"
          data-open={plusOpen || undefined}
          data-on={plusActive || undefined}
          aria-label={plusOpen ? PLUS_CLOSE_LABEL : PLUS_LABEL}
          aria-current={plusActive ? "page" : undefined}
          aria-haspopup="dialog"
          aria-expanded={plusOpen}
          onClick={onPlus}
        >
          <Plus aria-hidden />
        </button>
      )}
    </nav>
  );
}
