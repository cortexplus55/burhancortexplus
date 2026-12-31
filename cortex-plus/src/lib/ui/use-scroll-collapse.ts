"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import {
  SCROLL_COLLAPSE_INITIAL,
  clampScroll,
  holdScrollCollapse,
  stepScrollCollapse,
  type ScrollCollapseState,
} from "@/lib/ui/scroll-collapse";

/**
 * Kaydırmaya duyarlı küçülme kancası (11 Aralık 2026). Kayan kabı (verilmezse pencere) dinler, kararı saf
 * `stepScrollCollapse`'a bırakır. Her kaydırma olayında değil, karede bir okur (`requestAnimationFrame`, pasif
 * dinleyici). Durum yalnız gerçekten değişince React'e yazılır; kaydırma boyunca yeniden çizim yok.
 *
 * Donma (durum değişmez, yalnız çapa taşınır):
 * - klavye açık: uygulamada `html.cx-keyboard-open`, web'de yazı alanı odakta;
 * - odak `holdRef` öğesinin içinde ve parmakla gelmedi (klavye, TalkBack, VoiceOver): çubuk okunurken küçülmez.
 *
 * Yalnız telefon genişliğinde (`media`, varsayılan <768 px): geniş ekranda alt çubuk yok, yuvarlağın ineceği yer yok.
 */

export const SCROLL_COLLAPSE_MEDIA = "(max-width: 767px)";

/** Parmakla dokunma bu kadar içinde odak getirdiyse odak "parmakla geldi" sayılır (ms). */
const POINTER_FOCUS_WINDOW_MS = 800;

const NON_TEXT_INPUTS = new Set(["button", "checkbox", "radio", "range", "submit", "reset", "file", "color", "image", "hidden"]);

function editableFocused(): boolean {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable || element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(element.type);
}

function keyboardOpen(): boolean {
  return document.documentElement.classList.contains("cx-keyboard-open") || editableFocused();
}

function readScroll(container: HTMLElement | null): { y: number; max: number } {
  // Uzun mobil listelerde yalnız ana alan, kısa/yatay pencerelerde belge kayar.
  // Yön değişince bile ölçüm ve dinlenen hedef aynı kalsın.
  if (container && container.scrollHeight > container.clientHeight + 1) {
    return { y: container.scrollTop, max: container.scrollHeight - container.clientHeight };
  }
  const root = document.scrollingElement ?? document.documentElement;
  return { y: window.scrollY, max: root.scrollHeight - window.innerHeight };
}

function useMediaMatch(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener?.("change", onChange);
      return () => list.removeEventListener?.("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    // Ölçemeyen ortamda (test) telefon sayılır; sunucuda hiç küçülmez.
    () => (window.matchMedia ? window.matchMedia(query).matches : true),
    () => false,
  );
}

export type UseScrollCollapseOptions = {
  /** Kayan kap (iç liste); verilmezse pencere. */
  target?: RefObject<HTMLElement | null>;
  /** Odak bu öğenin içindeyken (parmakla gelmediyse) küçülme olmaz. */
  holdRef?: RefObject<HTMLElement | null>;
  /** Kapalıyken hep açık. */
  enabled?: boolean;
  /** Küçülmenin geçerli olduğu medya sorgusu. */
  media?: string;
  topOffset?: number;
  hysteresis?: number;
};

export type ScrollCollapse = {
  collapsed: boolean;
  /** Elle aç (yuvarlağa dokunma): çapa bugünkü konuma taşınır. */
  expand: () => void;
};

export function useScrollCollapse({
  target,
  holdRef,
  enabled = true,
  media = SCROLL_COLLAPSE_MEDIA,
  topOffset,
  hysteresis,
}: UseScrollCollapseOptions = {}): ScrollCollapse {
  const active = useMediaMatch(media) && enabled;
  const [collapsed, setCollapsed] = useState(false);
  const stateRef = useRef<ScrollCollapseState>(SCROLL_COLLAPSE_INITIAL);
  const pointerFocusRef = useRef(false);

  // Dinleyiciler belgede: tutulan öğe yeniden takılsa da (portal) olay anındaki öğeye bakılır.
  useEffect(() => {
    if (!holdRef) return;
    let lastPointer = Number.NEGATIVE_INFINITY;
    const inside = (event: Event) => event.target instanceof Node && Boolean(holdRef.current?.contains(event.target));
    const onPointer = (event: Event) => {
      if (inside(event)) lastPointer = performance.now();
    };
    const onFocus = (event: Event) => {
      if (inside(event)) pointerFocusRef.current = performance.now() - lastPointer < POINTER_FOCUS_WINDOW_MS;
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("focusin", onFocus, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("focusin", onFocus, true);
    };
  }, [holdRef]);

  useEffect(() => {
    if (!active) return;
    const container = target?.current ?? null;
    let frame = 0;
    const held = () => {
      if (keyboardOpen()) return true;
      const hold = holdRef?.current;
      const focused = document.activeElement;
      return Boolean(hold && focused && focused !== document.body && hold.contains(focused) && !pointerFocusRef.current);
    };
    const update = () => {
      frame = 0;
      const { y, max } = readScroll(container);
      const previous = stateRef.current;
      const next = held() ? holdScrollCollapse(previous, y, max) : stepScrollCollapse(previous, y, max, { topOffset, hysteresis });
      stateRef.current = next;
      if (next.collapsed !== previous.collapsed) setCollapsed(next.collapsed);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    container?.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      container?.removeEventListener("scroll", schedule);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [active, target, holdRef, topOffset, hysteresis]);

  const expand = useCallback(() => {
    const { y, max } = readScroll(target?.current ?? null);
    stateRef.current = { collapsed: false, anchor: clampScroll(y, max) };
    setCollapsed(false);
  }, [target]);

  return { collapsed: active && collapsed, expand };
}
