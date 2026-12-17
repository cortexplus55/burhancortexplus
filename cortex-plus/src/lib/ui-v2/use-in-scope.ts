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
