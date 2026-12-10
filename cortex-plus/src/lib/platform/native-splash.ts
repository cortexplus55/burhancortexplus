/**
 * Yerel açılış ekranının kapanışı (10 Aralık 2026, PR-1). Önceden `NativeBootstrap` sayfa hidrate olur olmaz ekranı
 * kapatıyordu; ilk açılış akışı (ayrı parça, sonra iner) ve giriş sonrası karşılama henüz çizilmemişken altta kalan
 * siyah zemin ve yarım sayfa görünüyordu ("ilk 2 sn simsiyah, sonra parça parça").
 *
 * Kural: açılış ekranı ancak ilk anlamlı boyama hazır olunca kalkar. Ekranı tutmak isteyen her parça (ilk açılış
 * akışı, giriş sonrası karşılama) çizilmeden önce `holdSplash` der, ilk karesi boyanınca `releaseSplash` der. Kabuk
 * hidrasyondan iki kare sonra `splashBootReady` der. Tutan kalmayınca ekran 250 ms solarak kalkar.
 *
 * Üst sınır iki yerde: yerel yapılandırma (`capacitor.config.ts`, 4 sn) ve burada sayfa açılışından 4 sn. Web'de ve
 * köprü yokken hiçbir şey yapmaz, hiçbir zaman atmaz.
 */

export const SPLASH_MAX_MS = 4000;
export const SPLASH_FADE_MS = 250;

const holds = new Set<string>();
let bootReady = false;
let hidden = false;
let capTimer: ReturnType<typeof setTimeout> | null = null;

type Hider = () => Promise<void>;

async function defaultHide(): Promise<void> {
  try {
    const { SplashScreen } = await import("@capacitor/splash-screen");
    await SplashScreen.hide({ fadeOutDuration: SPLASH_FADE_MS });
  } catch {
    /* köprü yoksa yerel yapılandırmadaki süre dolunca kendiliğinden kalkar */
  }
}

let hider: Hider = defaultHide;

function hideNow(): void {
  if (hidden) return;
  hidden = true;
  holds.clear();
  if (capTimer) clearTimeout(capTimer);
  capTimer = null;
  void hider();
}

function settle(): void {
  if (!hidden && bootReady && holds.size === 0) hideNow();
}

/** Ekran kapanmasın: parça henüz çizilmedi. Ekran zaten kalktıysa hiçbir şey yapmaz. */
export function holdSplash(key: string): void {
  if (hidden) return;
  holds.add(key);
}

/** Parçanın ilk karesi boyandı (ya da çizilmeyecek). */
export function releaseSplash(key: string): void {
  if (!holds.delete(key)) return;
  settle();
}

/** Bir sonraki iki kare boyanınca çağırır: ilk `rAF` boyamadan önce, ikincisi boyamadan sonra çalışır. */
export function afterPaint(run: () => void): void {
  if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
    run();
    return;
  }
  window.requestAnimationFrame(() => window.requestAnimationFrame(run));
}

/**
 * Kabuk hidrate oldu ve ilk karesi boyandı. Üst sınırı da kurar: sayfa açılışından (performance.now) 4 sn sonra
 * tutan kalsa da ekran kalkar.
 */
export function splashBootReady(): void {
  if (hidden) return;
  if (!capTimer) {
    const elapsed = typeof performance !== "undefined" ? performance.now() : 0;
    capTimer = setTimeout(hideNow, Math.max(0, SPLASH_MAX_MS - elapsed));
  }
  bootReady = true;
  settle();
}

/** Tutan parçalar (test ve tanılama için). */
export function splashHolds(): string[] {
  return [...holds];
}

export function splashHidden(): boolean {
  return hidden;
}

/** Yalnız testler için: durum ve gizleyici. */
export function resetSplashForTests(nextHider?: Hider): void {
  holds.clear();
  bootReady = false;
  hidden = false;
  if (capTimer) clearTimeout(capTimer);
  capTimer = null;
  hider = nextHider ?? defaultHide;
}
