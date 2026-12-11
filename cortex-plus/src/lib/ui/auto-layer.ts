/**
 * Kendiliğinden açılan katmanların tek sırası (12 Aralık 2026, denetim planı P1).
 *
 * Sorun: açılışta ruh hali baloncuğu, seri karşılaması, rozet duyurusu ve deneme teklifi aynı anda ana ekranın üstüne
 * açılabiliyordu. Kurallar:
 * 1. Uygulamanın (sekmenin) açıldığı İLK ekranda hiçbir katman kendiliğinden açılmaz; öğrenci bir sayfa geçişi yapınca
 *    sıra açılır.
 * 2. Oturum başına (sekme ömrü, `sessionStorage`) en çok BİR kendiliğinden katman.
 * 3. Aynı anda isteyenlerden önceliği en yüksek olan kazanır (`AUTO_LAYER_PRIORITY`); öbürleri bu oturumda açılmaz.
 * 4. "Şimdi değil" 7 gün hatırlanır (`snoozeAutoLayer`, `localStorage`).
 *
 * Kapsam dışı (hukuki ya da zorunlu, sıraya girmez): KVKK/koşullar onay kapısı, zorunlu güncelleme ve bakım ekranı,
 * uygulama kilidi, ilk açılış akışı, çevrim dışı şeridi, çerez bandı (yalnız web). Kutlama kartı ve sonuç ekranları
 * öğrencinin eylemine tepkidir, kendiliğinden açılmaz.
 */

export type AutoLayerId = "trial_offer" | "streak_welcome" | "badge_unlock";

/** Büyük olan önce. Mağaza denemesi yalnız yeni hesapta bir kez; seri karşılaması cihazda bir kez; rozet her yeni rozette. */
export const AUTO_LAYER_PRIORITY: Record<AutoLayerId, number> = {
  trial_offer: 30,
  streak_welcome: 20,
  badge_unlock: 10,
};

export const AUTO_LAYER_SNOOZE_DAYS = 7;
/** Aynı ekranda art arda gelen istekler bu süre toplanır, sonra en öncelikli olan açılır. */
export const AUTO_LAYER_WINDOW_MS = 350;

const VIEWS_KEY = "cp:auto-layer:views";
const SHOWN_KEY = "cp:auto-layer:shown";
const SNOOZE_PREFIX = "cp:auto-layer:snooze:";

type Pending = { id: AutoLayerId; resolve: (granted: boolean) => void };

let holder: AutoLayerId | null = null;
let pending: Pending[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let memoryViews = 0;
let memoryShown: string | null = null;
const memorySnooze = new Map<string, number>();

function session(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function local(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readViews(): number {
  const store = session();
  return store ? Number(store.getItem(VIEWS_KEY) ?? 0) || 0 : memoryViews;
}

let lastPath: string | null = null;

/** Kabuk her sayfa görünümünde çağırır; aynı yolun yeniden çizimi sayılmaz. Görünüm sayısını döndürür. */
export function noteRouteView(pathname: string): number {
  if (pathname === lastPath) return readViews();
  lastPath = pathname;
  const next = readViews() + 1;
  memoryViews = next;
  try {
    session()?.setItem(VIEWS_KEY, String(next));
  } catch {
    // depolama kapalı: bellekteki sayı yeter
  }
  return next;
}

/** İlk ekran mı: bu oturumda henüz bir sayfa geçişi olmadı. */
export function onFirstScreen(): boolean {
  return readViews() < 2;
}

export function autoLayerShownThisSession(): string | null {
  const store = session();
  return store ? store.getItem(SHOWN_KEY) : memoryShown;
}

export function isAutoLayerSnoozed(id: string, now = Date.now()): boolean {
  const store = local();
  // Depo açıksa tek kaynak odur (silinince erteleme de kalkar); bellek yalnız depo kapalıyken.
  const until = store ? Number(store.getItem(SNOOZE_PREFIX + id) ?? 0) : memorySnooze.get(id);
  return Boolean(until && until > now);
}

/** "Şimdi değil": bu katman 7 gün kendiliğinden açılmaz. */
export function snoozeAutoLayer(id: string, now = Date.now(), days = AUTO_LAYER_SNOOZE_DAYS): void {
  const until = now + days * 24 * 60 * 60_000;
  memorySnooze.set(id, until);
  try {
    local()?.setItem(SNOOZE_PREFIX + id, String(until));
  } catch {
    // depolama kapalı: bu oturumda bellek yeter
  }
}

/** Saf karar: bu istek şimdi sıraya girebilir mi (önce eleme; öncelik pencerede seçilir). */
export function autoLayerEligible(id: AutoLayerId, now = Date.now()): boolean {
  if (holder) return false;
  if (onFirstScreen()) return false;
  if (autoLayerShownThisSession()) return false;
  if (isAutoLayerSnoozed(id, now)) return false;
  return true;
}

function settle() {
  timer = null;
  const batch = pending;
  pending = [];
  if (!batch.length) return;
  if (holder || autoLayerShownThisSession() || onFirstScreen()) {
    for (const item of batch) item.resolve(false);
    return;
  }
  const winner = [...batch].sort((a, b) => AUTO_LAYER_PRIORITY[b.id] - AUTO_LAYER_PRIORITY[a.id])[0];
  holder = winner.id;
  memoryShown = winner.id;
  try {
    session()?.setItem(SHOWN_KEY, winner.id);
  } catch {
    // depolama kapalı
  }
  for (const item of batch) item.resolve(item === winner);
}

/**
 * Kendiliğinden açılmak isteyen katman sorar. `true` gelirse açılır ve kapanınca `releaseAutoLayer` çağırır. `false`
 * gelirse bu oturumda kendiliğinden açılmaz (ilk ekransa sonraki sayfada yeniden sorabilir).
 */
export function requestAutoLayer(id: AutoLayerId, now = Date.now()): Promise<boolean> {
  if (!autoLayerEligible(id, now)) return Promise.resolve(false);
  return new Promise((resolve) => {
    pending.push({ id, resolve });
    if (!timer) timer = setTimeout(settle, AUTO_LAYER_WINDOW_MS);
  });
}

export function releaseAutoLayer(id: AutoLayerId): void {
  if (holder === id) holder = null;
}

export function autoLayerHolder(): AutoLayerId | null {
  return holder;
}

/** Yalnız testler için. */
export function resetAutoLayers(): void {
  holder = null;
  pending = [];
  if (timer) clearTimeout(timer);
  timer = null;
  memoryViews = 0;
  memoryShown = null;
  lastPath = null;
  memorySnooze.clear();
  try {
    session()?.removeItem(VIEWS_KEY);
    session()?.removeItem(SHOWN_KEY);
    const store = local();
    if (store) {
      for (const key of Object.keys(store)) if (key.startsWith(SNOOZE_PREFIX)) store.removeItem(key);
    }
  } catch {
    // depolama kapalı
  }
}

/** Açılması onaylanmış ama gösterilemeden bırakılan katman (bileşen söküldü): yer ve oturum hakkı geri verilir. */
export function abandonAutoLayer(id: AutoLayerId): void {
  if (holder !== id) return;
  holder = null;
  if (memoryShown === id) memoryShown = null;
  try {
    if (session()?.getItem(SHOWN_KEY) === id) session()?.removeItem(SHOWN_KEY);
  } catch {
    // depolama kapalı
  }
}
