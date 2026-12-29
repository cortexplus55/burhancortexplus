import { storePurchaseKind, type StorePurchaseKind } from "./store-products";
import { RECENT_PAYMENT_WINDOW_MS } from "@/lib/payments/activation";
import { journalTransaction } from "./store-journal";
import { isNativeApp } from "@/lib/platform/native";

// Yalnız mağaza ekranını yeniden açmak için. Fiş, işlem numarası, satın alma
// anahtarı veya öğrenci metni saklanmaz. Sorgudan yalnız tahta bağlamı alınır. Hak sunucuda doğrulanır.
export type StoreIntent = {
  attemptId?: string;
  productId: string; kind: StorePurchaseKind; startedAt: number; returnTo: string | null;
};
function key(user: string) { return "cp.store.wait.v1." + user; }
function lesson(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.split(/[?#]/,1)[0];
  if (path === "/tahta") {
    // "soru" otomatik ücretli üretim başlatır. Yalnız doğrulanabilir ders
    // kimliklerini taşı, eski soruyu veya çözüm metnini geri yükleme.
    const params = new URLSearchParams(value.split("#", 1)[0].slice(path.length));
    const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
    const prep = params.get("hazirlik");
    const node = params.get("dugum");
    if (!prep || !uuid.test(prep) || params.getAll("hazirlik").length !== 1) return path;
    const lesson = node && uuid.test(node) && params.getAll("dugum").length === 1 ? "&dugum=" + node : "";
    return path + "?hazirlik=" + prep + lesson;
  }
  return /^\/(?:deneme-sinavlari|ogretmen|ders|araclar|konu|dersler|bilge|kutuphane)(?:\/[a-zA-Z0-9_-]{1,90}){0,8}$/.test(path) ? path : null;
}
export function saveStoreIntent(user: string, intent: StoreIntent | null) {
  if (!user || !isNativeApp()) return;
  try {
    if (!intent) { localStorage.removeItem(key(user)); return; }
    const { productId, kind, startedAt, returnTo, attemptId } = intent;
    const raw = JSON.stringify({ productId, kind, startedAt, returnTo: lesson(returnTo), attemptId });
    localStorage.setItem(key(user), raw);
    return localStorage.getItem(key(user)) === raw;
  } catch { return false; }
}
// Doğrulama sonrası tek yazımla sipariş yerine sadece ders yolu kalır.
// Cihazdaki kayıt ödeme kanıtı değildir ve hak açmaz.
export function finishStoreIntent(user: string, path: string | null) {
  if (!user || !isNativeApp()) return;
  const returnTo = lesson(path);
  if (!returnTo) { saveStoreIntent(user, null); return; }
  try {
    localStorage.setItem(key(user), JSON.stringify({ returnTo, confirmedAt: Date.now() }));
  } catch { /* Eski kayıt kalırsa yeniden satın almak yerine aynı işlem kontrol edilir. */ }
}

function readStoreRecord(user: string): StoreIntent | string | null {
  if (!user || !isNativeApp()) return null;
  try {
    const raw = localStorage.getItem(key(user));
    if (!raw) return null;
    const value = JSON.parse(raw);
    const { productId, kind, startedAt, returnTo, confirmedAt } = value;
    if (Number.isSafeInteger(confirmedAt)) {
      const elapsed = Date.now() - confirmedAt;
      if (elapsed >= 0 && elapsed < RECENT_PAYMENT_WINDOW_MS) return lesson(returnTo);
    }
    const age = Date.now() - startedAt;
    if (typeof productId === "string" && kind && storePurchaseKind(productId) === kind &&
        Number.isSafeInteger(startedAt) && age >= 0 && age < RECENT_PAYMENT_WINDOW_MS) {
      return { productId, kind, startedAt, returnTo: lesson(returnTo),
        ...(validId(value.attemptId) ? { attemptId: value.attemptId } : {}) };
    }
  } catch { /* Geçersiz kayıt kesinlikle bir işlem açmaz. */ }
  saveStoreIntent(user, null);
  return null;
}

export function loadStoreIntent(user: string): StoreIntent | null {
  const record = readStoreRecord(user);
  return typeof record === "string" ? null : record;
}

export function loadStoreReturn(user: string): string | null {
  const record = readStoreRecord(user);
  return typeof record === "string" ? record : null;
}

// Açık kalan ekranda da ödeme dönüşü eski soruyu otomatik göndermesin.
export function storeReturnPath(path: string | null) {
  return path?.split(/[?#]/, 1)[0] === "/tahta" ? lesson(path) : path;
}

// localStorage yalnız hızlı görünüm ve eski sürümle uyum içindir. İki saatlik
// görüntüleme süresinin dolması karşılığı belirsiz bir alımı yeniden açmamalı.
type Attempt = StoreIntent & { attemptId: string };
function validId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

function checkedAttempt(raw: unknown): Attempt | null {
  if (raw === undefined) return null;
  const row = raw as Attempt & { closed?: boolean };
  if (!validId(row?.attemptId)) throw new Error("Geçersiz girişim.");
  if (row.closed === true) return null;
  const { attemptId, productId, kind, startedAt, returnTo } = row;
  if (!Number.isSafeInteger(startedAt) || startedAt <= 0 || typeof productId !== "string" ||
      !kind || storePurchaseKind(productId) !== kind || lesson(returnTo) !== returnTo) {
    throw new Error("Geçersiz sipariş.");
  }
  return { attemptId, productId, kind, startedAt, returnTo };
}

export function pendingAttempt(user: string) {
  return journalTransaction(user, raw => ({ value: checkedAttempt(raw) }));
}

// Uygulama iptal kaydından hemen sonra kapanırsa hızlı kopya eski kalabilir.
// Kaydın yokluğu tek başına iptal değildir. Yalnız aynı girişimin kesin sonunu kabul et.
export function attemptClosed(user: string, attemptId: string) {
  return journalTransaction(user, raw => {
    const row = raw as Partial<Attempt> & { closed?: boolean } | undefined;
    return { value: row?.closed === true && row.attemptId === attemptId };
  });
}

export function claimAttempt(user: string, input: StoreIntent) {
  const next = checkedAttempt({ ...input, returnTo: lesson(input.returnTo), attemptId: crypto.randomUUID() });
  if (!next) throw new Error("Girişim oluşturulamadı.");
  return journalTransaction<{ intent: Attempt; created: boolean }>(user, raw => {
    const found = checkedAttempt(raw);
    if (found) return { value: { intent: found, created: false } };
    return { value: { intent: next, created: true }, write: next };
  });
}

// Gecikmiş onay, iptal veya iade daha yeni bir girişimi kapatamaz.
export function closeAttempt(user: string, attemptId: string) {
  return journalTransaction(user, raw => checkedAttempt(raw)?.attemptId === attemptId
    ? { value: true, write: { attemptId, closed: true } }
    : { value: false });
}
