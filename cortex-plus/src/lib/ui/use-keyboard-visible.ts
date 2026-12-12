"use client";

import { useEffect, type RefObject } from "react";

/**
 * Klavye açılınca etkin alan görünür kalsın (P3, 12 Aralık 2026). Telefonda klavye görünür alanı daraltır; odaklanan
 * alan klavyenin altında kalabiliyordu. Kabın içindeki alana odaklanınca ve görünür alan (visualViewport) küçülünce
 * alan ortaya kaydırılır. Hareket azaltmada anında. Desteklemeyen tarayıcıda hiçbir şey yapmaz.
 */
export function useKeyboardVisible(container: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = container.current;
    if (!root || typeof window === "undefined") return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const reveal = () => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !root.contains(active)) return;
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
      active.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = () => {
      if (timer) clearTimeout(timer);
      // Klavye açılış hareketi bitsin; erken kaydırma eski görünür alana göre hesaplanır.
      timer = setTimeout(reveal, 250);
    };
    root.addEventListener("focusin", later);
    window.visualViewport?.addEventListener("resize", later);
    return () => {
      if (timer) clearTimeout(timer);
      root.removeEventListener("focusin", later);
      window.visualViewport?.removeEventListener("resize", later);
    };
  }, [container]);
}
