"use client";

import Link from "next/link";
import { forwardRef, type ReactNode } from "react";
import { Home, Library, Plus, Target, User } from "lucide-react";
import { PLUS_CLOSE_LABEL, PLUS_LABEL } from "@/lib/mobile/home";
import "@/styles/mobile.css";

export type MobileTab = "home" | "exams" | "library" | "profile";

/**
 * Telefon alt çubuğu (10 Aralık 2026, PR-4): hap tepside dört sekme (Ana Sayfa, Sınavlar, Kütüphane, Profil) ve sağında
 * ayrı 56 px yuvarlak "+". 26 Kasım ve 4 Aralık'ın "alt çubuk beşli kalır" kararı bilerek değişti (Stüdyo sekmesi
 * "+" sayfasına taşındı). "+" açıkken 45° döner ve kapatma işaretine dönüşür. Kütüphane düğmesi panel açar; Profil
 * sekmesine profil halkası verilebilir.
 */
export const MobileTabBar = forwardRef<
  HTMLButtonElement,
  {
    active: MobileTab | "plus" | null;
    plusOpen: boolean;
    onPlus: () => void;
    onLibrary?: () => void;
    libraryOpen?: boolean;
    profileIcon?: ReactNode;
    profileLabel?: string;
    onNavigate?: (event: React.MouseEvent<HTMLAnchorElement>, href: string) => void;
  }
>(function MobileTabBar(props, plusRef) {
  const link = (tab: MobileTab, href: string, label: string, icon: ReactNode, aria?: string) => {
    const on = props.active === tab;
    return (
      <Link
        href={href}
        className="cxm-tab"
        data-on={on || undefined}
        aria-current={on ? "page" : undefined}
        aria-label={aria}
        onClick={(event) => props.onNavigate?.(event, href)}
      >
        {icon}
        <span aria-hidden={aria ? true : undefined}>{label}</span>
      </Link>
    );
  };
  const libraryOn = props.active === "library";
  return (
    <nav className="cxm-tabbar" aria-label="Ana gezinme" data-mobile-tabbar>
      <div className="cxm-tabtray">
        {link("home", "/ogretmen", "Ana Sayfa", <Home aria-hidden />)}
        {link("exams", "/deneme-sinavlari", "Sınavlar", <Target aria-hidden />)}
        <button
          type="button"
          className="cxm-tab"
          data-on={libraryOn || undefined}
          aria-haspopup="dialog"
          aria-expanded={props.libraryOpen ?? false}
          onClick={props.onLibrary}
        >
          <Library aria-hidden />
          <span>Kütüphane</span>
        </button>
        {link("profile", "/profil", "Profil", props.profileIcon ?? <User aria-hidden />, props.profileLabel)}
      </div>
      <button
        ref={plusRef}
        type="button"
        className="cxm-plus"
        data-open={props.plusOpen || undefined}
        data-on={props.active === "plus" || undefined}
        aria-label={props.plusOpen ? PLUS_CLOSE_LABEL : PLUS_LABEL}
        aria-haspopup="dialog"
        aria-expanded={props.plusOpen}
        onClick={props.onPlus}
      >
        <Plus aria-hidden />
      </button>
    </nav>
  );
});
