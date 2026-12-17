"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * P9 (17 Aralık 2026): istemci bileşeni yeni görünüm sarmalayıcısının (`data-ui~="<anahtar>"`) içinde mi.
 * Sunucuda ve ilk çizimde false (bayrak kapalıyken DOM aynı kalsın, hidrasyon uyuşsun); açıldıktan sonra okunur.
 */
export function useInUiScope(ref: RefObject<HTMLElement | null>, key: string): boolean {
  const [inside, setInside] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    setInside(Boolean(node.closest(`[data-ui~="${key}"]`)));
  }, [ref, key]);
  return inside;
}

/**
 * P10: sayfada `data-ui~="<anahtar>"` sarmalayıcısı var mı (sarmalayıcı sayfa düzeyinde; bileşenin ref'i gerekmez).
 * Sunucuda ve ilk çizimde false; açıldıktan sonra okunur.
 */
export function useUiScopeOnPage(key: string): boolean {
  const [inside, setInside] = useState(false);
  useEffect(() => {
    setInside(Boolean(document.querySelector(`[data-ui~="${key}"]`)));
  }, [key]);
  return inside;
}
