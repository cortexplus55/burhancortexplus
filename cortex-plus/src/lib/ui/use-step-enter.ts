import { useEffect, useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/ui/view-transition-nav";

/**
 * Adım girişi (5 Aralık 2026, sinematik geçişler). Ders adımı ya da test sorusu değişince yeni içerik ilerleme yönünden
 * kayarak gelir (ileri: sağdan, geri: soldan). Yalnız giriş: eski adım beklenmez, yeni adım hemen görünür ve hemen
 * dokunulur (opaklık 0'dan değil, okunur bir değerden başlar). Durum sıfırlanmaz (yeniden takma yok, Web Animations).
 * İlk çizimde, "hareketi azalt"ta ve tarayıcı desteklemiyorsa hiçbir şey yapmaz.
 */

export const STEP_ENTER_MS = 300;
export const STEP_ENTER_SHIFT = 24;
const STEP_ENTER_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function stepEnterKeyframes(direction: 1 | -1): Keyframe[] {
  return [
    { opacity: 0.35, transform: `translateX(${direction * STEP_ENTER_SHIFT}px)` },
    { opacity: 1, transform: "translateX(0)" },
  ];
}

export function useStepEnter(getTargets: () => ReadonlyArray<Element | null | undefined>, index: number, enabled: boolean): void {
  const previous = useRef(index);
  const running = useRef<Animation[]>([]);
  useIsoLayoutEffect(() => {
    const before = previous.current;
    previous.current = index;
    if (before === index || !enabled || prefersReducedMotion()) return;
    for (const animation of running.current) animation.cancel();
    running.current = [];
    const direction: 1 | -1 = index > before ? 1 : -1;
    for (const target of getTargets()) {
      if (!target || typeof (target as HTMLElement).animate !== "function") continue;
      running.current.push(
        (target as HTMLElement).animate(stepEnterKeyframes(direction), { duration: STEP_ENTER_MS, easing: STEP_ENTER_EASE }),
      );
    }
    // getTargets her çizimde yeni bir işlev; yalnız adım değişince çalışır.
  }, [index, enabled]);
}
