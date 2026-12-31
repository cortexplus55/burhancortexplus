import { useEffect, useLayoutEffect, type MouseEvent } from "react";
import { isLibraryPath, studentBottomTabs } from "@/components/parity/student-shell-nav";

/**
 * Sinematik ekran geçişi (5 Aralık 2026, ürün sahibinin kararı: "oyunlaştırılmış + sinematik ama düzen sade"). Ana
 * sekmeler arasında tarayıcının görünüm geçişi (View Transitions): eski ekranın görüntüsü yerinde kalır, yenisi yönüne
 * göre kayarak üstüne gelir; üst çubuk ve alt çubuk yerinde durur, aktif sekme hapı yeni sekmeye süzülür (tasarım
 * sistemi: "aktif cam hap sekmeler arasında kayar"). Görünüm `styles/view-transitions.css`te.
 *
 * Kurallar:
 * - Yalnız bu işleve bağlanan bağlantılar (kabuğun sekmeleri ve "Geri"). Başka hiçbir gezinme değişmez.
 * - Tarayıcı desteklemiyorsa, "hareketi azalt" açıksa, değiştirici tuş ya da orta tık varsa, hedef aynı sayfaysa
 *   hiçbir şey yapılmaz: bağlantı bugünkü gibi çalışır.
 * - Geçiş yeni ekranın çizimini bekler; en çok `VIEW_TRANSITION_WAIT_MS`. Ana sekmelerin anında iskeleti olduğu için
 *   yeni ekran hemen gelir; gelmezse beklenmez, sayfa geçişsiz açılır (hareket beklemeye dönüşmez).
 */

export type TransitionDirection = "forward" | "back" | "fade";

/** Yeni ekran bu kadar sürede çizilmezse beklenmez. */
export const VIEW_TRANSITION_WAIT_MS = 450;

type Waiter = { path: string; resolve: () => void };
const waiters = new Set<Waiter>();

/** Kabuk ve anında iskelet, yeni adres ekrana işlendiğinde çağırır. */
export function notifyPathCommitted(pathname: string): void {
  for (const waiter of [...waiters]) {
    if (waiter.path !== pathname) continue;
    waiters.delete(waiter);
    waiter.resolve();
  }
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Yeni adres ekrana işlenir işlenmez (boyamadan önce) bekleyen geçişe haber verir. */
export function usePathCommitted(pathname: string | null): void {
  useIsoLayoutEffect(() => {
    if (pathname) notifyPathCommitted(pathname);
  }, [pathname]);
}

function waitForPath(path: string, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const waiter: Waiter = { path, resolve };
    waiters.add(waiter);
    setTimeout(() => {
      if (!waiters.delete(waiter)) return;
      resolve();
    }, ms);
  });
}

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
  updateCallbackDone: Promise<void>;
};
type DocumentWithTransitions = Document & { startViewTransition?: (update: () => Promise<void> | void) => ViewTransitionLike };

export function prefersReducedMotion(): boolean {
  // Kabuk, Hafif seçimini ve Otomatik moddaki cihaz koşullarını burada birleştirir.
  if (typeof document !== "undefined" && document.documentElement.hasAttribute("data-calm")) return true;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function canViewTransition(): boolean {
  if (typeof document === "undefined") return false;
  return typeof (document as DocumentWithTransitions).startViewTransition === "function" && !prefersReducedMotion();
}

/** Alt çubuktaki görünür sıra (10 Aralık 2026, PR-4B): Ana Sayfa, Sınavlar, Kütüphane, Profil. "+" bölgesi sekme değil. */
const TAB_ORDER = ["home", "exams", "library", "profile"] as const;

function tabIndex(pathname: string): number {
  if (isLibraryPath(pathname)) return TAB_ORDER.indexOf("library");
  const id = studentBottomTabs.find((tab) => tab.match(pathname))?.id;
  return id ? TAB_ORDER.indexOf(id as (typeof TAB_ORDER)[number]) : -1;
}

/**
 * Yön: sağdaki sekmeye geçince yeni ekran sağdan gelir, soldakine geçince soldan. Aynı sekmenin alt sayfasından
 * sekmenin kendisine dönüş "geri" (soldan). Sekme dışından ya da aynı düzeyde: yerinde belirir.
 */
export function tabDirection(from: string, to: string): TransitionDirection {
  const a = tabIndex(from);
  const b = tabIndex(to);
  if (a < 0 || b < 0) return "fade";
  if (b > a) return "forward";
  if (b < a) return "back";
  return to.length < from.length && from.startsWith(to) ? "back" : "fade";
}

/**
 * Bağlantının onClick'i. Next'in `Link`i `preventDefault` edilmiş tıklamada kendi gezinmesini yapmaz; geçiş içinde
 * gezinme `push` ile başlar.
 */
export function navigateWithTransition(
  event: MouseEvent<HTMLAnchorElement>,
  options: { href: string; push: (href: string) => void; direction: TransitionDirection },
): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!canViewTransition()) return;
  const target = new URL(options.href, window.location.href);
  if (target.origin !== window.location.origin || target.pathname === window.location.pathname) return;

  event.preventDefault();
  const root = document.documentElement;
  const destination = `${target.pathname}${target.search}${target.hash}`;
  root.dataset.vt = options.direction;
  const clear = () => {
    if (root.dataset.vt === options.direction) delete root.dataset.vt;
  };
  let transition: ViewTransitionLike;
  try {
    transition = (document as DocumentWithTransitions).startViewTransition!(async () => {
      options.push(destination);
      await waitForPath(target.pathname, VIEW_TRANSITION_WAIT_MS);
    });
  } catch {
    clear();
    options.push(destination);
    return;
  }
  // Başka bir geçiş araya girerse ya da atlanırsa sözler reddedilir; gezinme yine olur.
  transition.ready.catch(() => undefined);
  transition.updateCallbackDone.catch(() => undefined);
  transition.finished.catch(() => undefined).finally(clear);
}
