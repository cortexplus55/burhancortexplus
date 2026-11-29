/**
 * Parça parça açılan ders (18 Ekim 2026, ürün sahibinin kararı).
 *
 * Ders yazılırken her denetlenmiş kavram öğrencinin ders kaydına (`payload`) eklenir;
 * `building: true` dersin sürdüğünü söyler, `builtAt` son eklemenin anı. Öğrenci ekranı
 * kısa aralıklarla sorar (`action: "progress"`). Yazım bittiğinde bayraklar kalkar.
 *
 * Yazımı yürüten fonksiyon düşerse (zaman sınırı, dağıtım) kayıt `building`de takılı
 * kalırdı. Son eklemeden bu kadar süre geçtiyse ders olduğu kadarıyla kapanır.
 * Bir kavramın denetimi ve iki düzeltme turu normalde bir dakikanın altında.
 */
export const BUILD_STALE_MS = 120_000;

export type BuildFlags = {
  building?: boolean;
  builtAt?: string;
  upcoming?: string[];
  /** Yazarın ekran planı: yazım sürerken sayacın paydası. */
  plannedScreens?: number;
  /** Ana yazım bitti; yalnız isteğe bağlı ekler sürüyor (öğrenci beklemez). */
  writingDone?: boolean;
  truncated?: boolean;
};

export function isBuilding(payload: unknown): boolean {
  return Boolean(payload && typeof payload === "object" && (payload as BuildFlags).building === true);
}

/** Yazım sürüyor: denetlenen kısım + sıradaki kavramların adları. */
export function buildingPayload(payload: Record<string, unknown>, now = Date.now()): Record<string, unknown> {
  return { ...payload, building: true, builtAt: new Date(now).toISOString() };
}

/**
 * Ana yazım bittikten sonra (`writingDone`) ekler (onarım, kapsam ve alt başlık ekranları, şema) kalp atışı olmadan
 * sürer; kapsam turunun kendi sınırı 240 sn, fonksiyonun 300 sn. 29 Kasım 2026 (P0): 120 sn'de "takıldı" sayılıp
 * kesilen ders öğrencide 5 ekranda kalıyor, yazım sonra soruları olan ek ekranlarla tam dersi kayda yazıyordu;
 * gösterilmemiş sorular puanın paydasına giriyordu (3/3 doğru → "3/6"). Ekler sürerken fonksiyonun sınırı beklenir.
 */
export const BUILD_STALE_AFTER_WRITING_MS = 330_000;

/** Son eklemeden beri yazım ilerlemedi: fonksiyon düşmüş sayılır. */
export function isStaleBuild(payload: unknown, now = Date.now()): boolean {
  if (!isBuilding(payload)) return false;
  const flags = payload as BuildFlags;
  const at = Date.parse(String(flags.builtAt ?? ""));
  const limit = flags.writingDone === true ? BUILD_STALE_AFTER_WRITING_MS : BUILD_STALE_MS;
  return !Number.isFinite(at) || now - at > limit;
}

/** Ders olduğu kadarıyla kapanır: öğrenci okuduğunu kaybetmez, sonu özetsiz biter. */
export function truncatedPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const { building, builtAt, upcoming, plannedScreens, writingDone, ...rest } = payload as Record<string, unknown> & BuildFlags;
  void building;
  void builtAt;
  void upcoming;
  void plannedScreens;
  void writingDone;
  return { ...rest, truncated: true };
}
