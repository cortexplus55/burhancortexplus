"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import type { MouseEvent, Ref } from "react";
import { Library, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { isLibraryPath, isPlusPath, studentBottomTabs } from "@/components/parity/student-shell-nav";
import { PLUS_CLOSE_LABEL, PLUS_LABEL } from "@/lib/mobile/home";

/**
 * Telefon alt çubuğu (10 Aralık 2026, T-1; onaylı tasarım). Cam tepside dört sekme, YALNIZ SİMGE (Ana Sayfa, Sınavlar,
 * Kütüphane, Profil; ad ekranda yok, erişilebilir adda), etkin sekmede cam hap ve simgenin altında kısa kurdele çizgi;
 * sağında 62 px kurdele halkalı "+". PR-4B'nin yazılı sekmeleri ve Profil'deki planlı halka bilerek değişti (tek ikon
 * dili). Kabuk ve anında iskelet aynı parçayı çizer (`skeleton`: dokunulmaz yer tutucular, veri yok).
 */
export function StudentBottomNav({
  pathname,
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
  const mark = <span className="cp-sor-bottomnav-mark" aria-hidden />;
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
        aria-label={id === "profile" ? profileLabel : item.label}
        onClick={(event) => onTab?.(event, item.href)}
      >
        <Icon className="cp-sor-bottomnav-icon" aria-hidden />
        {mark}
      </Link>
    );
  };
  return (
    <nav className="cp-sor-bottomnav" {...studioScreen(144)} aria-label="Ana gezinme" data-bottom-nav onClickCapture={onClickCapture}>
      <div className="cp-sor-bottomnav-tray">
        {link("home")}
        {link("exams")}
        {skeleton ? (
          <span className={cn("cp-sor-bottomnav-link", libraryActive && "cp-sor-bottomnav-link--active cx-glass")} aria-hidden>
            <Library className="cp-sor-bottomnav-icon" aria-hidden />
            {mark}
          </span>
        ) : (
          <button
            type="button"
            className={cn("cp-sor-bottomnav-link", libraryActive && "cp-sor-bottomnav-link--active cx-glass")}
            aria-label="Kütüphane"
            aria-haspopup="dialog"
            aria-expanded={libraryOpen}
            onClick={onLibrary}
          >
            <Library className="cp-sor-bottomnav-icon" aria-hidden />
            {mark}
          </button>
        )}
        {link("profile")}
      </div>
      {skeleton ? (
        <span className="cp-sor-bottomnav-plus" data-on={plusActive || undefined} aria-hidden>
          <span className="cp-sor-bottomnav-plus-disc">
            <Plus aria-hidden />
          </span>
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
          <span className="cp-sor-bottomnav-plus-disc">
            <Plus aria-hidden />
          </span>
        </button>
      )}
    </nav>
  );
}
