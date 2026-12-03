/**
 * İlerleme önbellek senkronizasyonu, istemci yarısı (1 Aralık 2026). Canlıda yazılı deneme ya da etkinlik bitince
 * hazırlığın İlerleme sekmesi ve Hazırlık puanı sayfa yenilenmeden %0 kalıyordu: tamamlama sunucuya yazılıyor ama
 * tarayıcı hazırlık sayfasını istemci önbelleğinden (geri hareketi, oturumun × düğmesi `router.back()`, önceden
 * yüklenmiş sayfa) eski verisiyle getiriyordu.
 *
 * Tek mekanizma: her tamamlama (ders, test, kartlar, doğru/yanlış, sözlü, podcast, yazılı deneme, stüdyo) ilgili
 * hazırlığı ve genel İlerleme'yi "bayat" işaretler (`markProgressStale`; tarayıcı deposu, kapsam ve zaman). Hazırlık
 * sayfası, hazırlık listesi ve /ilerleme açılırken işareti okur (`useProgressFreshness`): çizim işaretten eskiyse
 * sayfa sunucudan yenilenir (`router.refresh()`), yeni çizimde (işaretten sonra sunucuda çizilmiş) istek atılmaz.
 * Sunucu yarısı `progress-revalidate.ts`; kanca ve sayfa bileşeni `components/parity/progress-freshness.tsx`.
 *
 * Bu modül React içe aktarmaz: sunucu sayfaları kapsam adlarını buradan okur (React kancası sunucu grafiğine girmez).
 */

const STORAGE_KEY = "cp:progress-stale";
/** Eski işaret beklemez: bir gün sonra anlamsızdır (sayfa zaten yeniden çizilmiştir). */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
/**
 * Çizim zamanı sunucunun saatinden, işaret tarayıcınınkinden: iki saat birkaç dakika ayrışabilir. Çizim işaretten
 * ancak bu paydan daha yeniyse "taze" sayılır; arada kalan çizim bir kez fazladan yenilenir (zararsız), saati geri
 * kalan tarayıcıda eski çizim asla taze sanılmaz.
 */
export const PROGRESS_CLOCK_SKEW_MS = 5 * 60 * 1000;

/** Genel İlerleme sayfası (/ilerleme). */
export const PROGRESS_SCOPE_OVERVIEW = "ilerleme";
/** Sınav hazırlıklarım listesi (kartlardaki tamamlama ve "Sıradaki"). */
export const PROGRESS_SCOPE_PREP_LIST = "hazirliklar";

export function prepProgressScope(prepId: string): string {
  return `prep:${prepId}`;
}

/** Bir tamamlamanın bayatlattığı görünümler: hazırlığın sayfası (varsa), hazırlık listesi ve genel İlerleme. */
export function progressScopesFor(prepId?: string | null): string[] {
  return [...(prepId ? [prepProgressScope(prepId)] : []), PROGRESS_SCOPE_PREP_LIST, PROGRESS_SCOPE_OVERVIEW];
}

type StoreLike = Pick<Storage, "getItem" | "setItem">;

/** Tarayıcının kalıcı deposu: başka sekmede bitirilen etkinlik de bu sekmenin görünümünü bayatlatır. */
function browserStore(): StoreLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readMarks(store: StoreLike, now: number): Record<string, number> {
  try {
    const raw = JSON.parse(store.getItem(STORAGE_KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object") return {};
    const marks: Record<string, number> = {};
    for (const [scope, at] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof at === "number" && Number.isFinite(at) && now - at < MAX_AGE_MS) marks[scope] = at;
    }
    return marks;
  } catch {
    return {};
  }
}

function writeMarks(store: StoreLike, marks: Record<string, number>): void {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(marks));
  } catch {
    // Depolama kapalı (gizli sekme, kota): işaret yazılamaz; tamamlamadaki `router.refresh()` yine önbelleği boşaltır.
  }
}

/** Tamamlamadan sonra: hazırlığın ve genel ilerlemenin görünümleri bayat. */
export function markProgressStale(
  prepId?: string | null,
  options: { now?: number; store?: StoreLike | null } = {},
): void {
  const store = options.store === undefined ? browserStore() : options.store;
  if (!store) return;
  const now = options.now ?? Date.now();
  const marks = readMarks(store, now);
  for (const scope of progressScopesFor(prepId)) marks[scope] = now;
  writeMarks(store, marks);
}

/**
 * Görünüm açılırken: bu kapsam bayat işaretliyse ve çizim işaretten önce yapıldıysa (saat payıyla; ya da çizim
 * zamanı bilinmiyorsa) true döner; işaret her durumda silinir (bir kez yenilenir, döngü olmaz).
 */
export function takeProgressStale(
  scope: string,
  renderedAt?: number | null,
  options: { now?: number; store?: StoreLike | null } = {},
): boolean {
  const store = options.store === undefined ? browserStore() : options.store;
  if (!store) return false;
  const now = options.now ?? Date.now();
  const marks = readMarks(store, now);
  const at = marks[scope];
  if (at == null) return false;
  delete marks[scope];
  writeMarks(store, marks);
  return !(typeof renderedAt === "number" && Number.isFinite(renderedAt) && renderedAt > at + PROGRESS_CLOCK_SKEW_MS);
}

/** Tamamlama başarılı: işaret yazılır ve o anki sayfa yenilenir (Next istemci önbelleğini de boşaltır). */
export function refreshAfterCompletion(router: { refresh: () => void }, prepId?: string | null): void {
  markProgressStale(prepId);
  router.refresh();
}
