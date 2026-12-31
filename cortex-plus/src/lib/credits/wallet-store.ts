import { useEffect, useSyncExternalStore } from "react";
import {
  CREDITS_CHANGED_EVENT,
  INSUFFICIENT_CREDITS_EVENT,
  isInsufficientCreditsBody,
  notifyCreditsChanged,
  notifyInsufficientCredits,
  shortfallFromBody,
  type CreditShortfall,
  type CreditsChangedDetail,
  type InsufficientCreditsDetail,
} from "@/lib/credits/credit-events";
import { ACCOUNT_REFRESH_EVENT } from "@/lib/credits/spendable";
import { isPlanRequiredBody, notifyPlanRequired } from "@/lib/credits/plan-required";
import type { LedgerEntryView, WalletSummary } from "@/lib/credits/wallet-view";

/**
 * Tarayıcıdaki kredi durumu (3 Aralık 2026, Merkezi Kredi): üst çubuktaki gösterge, "Kredi & Kullanım" penceresi ve
 * "Yetersiz Kredi" penceresi tek depodan okur. Sayfa geçişlerinde (kabuk yeniden kurulsa da) değer kalır.
 *
 *   - İlk değer sunucudan (kabuğun hesap bağlamı) gelir; yoksa `GET /api/credits/wallet?ozet=1`.
 *   - `cp:credits-changed`, eski `cp-account-refresh`, sekmeye dönüş ve odak bakiyeyi yeniden okutur.
 *   - Kredi düşüren her istemci isteği (uygulamanın `/api/` uçlarına başarılı POST) bitince bakiye kısa bir gecikmeyle
 *     yenilenir; 402 `INSUFFICIENT_CREDITS` (ya da eski `insufficient_credits`) "Yetersiz Kredi" penceresini açar.
 *     Bunun için `window.fetch` bir kez, yalnız gözlemlemek üzere sarılır: istek ve cevap değişmez.
 */

export const WALLET_URL = "/api/credits/wallet";
/** Arka arkaya gelen yenileme isteklerinin en kısa aralığı. */
const MIN_REFRESH_MS = 2500;
/** Odakta yenileme: bundan eski değer tazelenir. */
const FOCUS_STALE_MS = 15_000;
/** Başarılı POST'tan sonra bakiyeyi okumadan önce kısa bekleme (birden çok istek tek okumada birleşir). */
const AFTER_POST_DELAY_MS = 900;

export type CreditStatus = "idle" | "loading" | "ready" | "error";

export type CreditState = {
  summary: WalletSummary | null;
  status: CreditStatus;
  fetchedAt: number;
  forecast?: import("@/lib/credits/forecast").CreditForecast | null;
  ledger: LedgerEntryView[] | null;
  ledgerStatus: CreditStatus;
};

const INITIAL: CreditState = { summary: null, status: "idle", fetchedAt: 0, ledger: null, ledgerStatus: "idle" };

let state: CreditState = INITIAL;
const listeners = new Set<() => void>();
let requestVersion = 0;
let balanceVersion = 0;
let inflight: Promise<void> | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;

function setState(patch: Partial<CreditState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export function getCreditState(): CreditState {
  return state;
}

export function subscribeCredits(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Sunucunun ilk değeri: depoda daha yeni bir değer yoksa yazılır. */
export function hydrateCredits(summary: WalletSummary | null | undefined): void {
  if (!summary) return;
  if (state.summary && state.fetchedAt > 0) return;
  setState({ summary, status: "ready", fetchedAt: Date.now() });
}

/** Bakiyeyi istek atmadan günceller (ör. ödeme dönüşü ya da işin cevabındaki yeni bakiye). */
export function setCreditTotal(totalCredits: number): void {
  if (!state.summary || !Number.isFinite(totalCredits)) return;
  balanceVersion += 1;
  const total = Math.max(0, Math.trunc(totalCredits));
  const period = Math.min(state.summary.periodCredits, total);
  setState({ summary: { ...state.summary, totalCredits: total, periodCredits: period, bonusTopupCredits: total - period }, fetchedAt: Date.now() });
}

type WalletResponse = { forecast?: import("@/lib/credits/forecast").CreditForecast; wallet?: WalletSummary; ledger?: LedgerEntryView[] | null };

async function load(withLedger: boolean): Promise<void> {
  const version = ++requestVersion;
  const balanceAtStart = balanceVersion;
  const url = withLedger ? WALLET_URL : `${WALLET_URL}?ozet=1`;
  if (withLedger) setState({ ledgerStatus: "loading", forecast: null });
  if (!state.summary) setState({ status: "loading" });
  try {
    const response = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
    if (version !== requestVersion) return;
    if (!response.ok) {
      // Oturum yoksa (401) ya da okunamadıysa son bilinen değer kalır.
      setState({ status: state.summary ? "ready" : "error", ...(withLedger ? { ledgerStatus: "error" as const } : {}) });
      return;
    }
    const body = (await response.json()) as WalletResponse;
    if (version !== requestVersion) return;
    // POST sonucu bakiyeyi güncellediyse önceki GET yalnızca tarife ve dökümü tamamlayabilir.
    const wallet = balanceAtStart === balanceVersion ? body.wallet : state.summary;
    // Özet tarife taşımaz. Tam yanıtta tarife yoksa eski v1 sözleşmesi geçerli.
    const tariff = withLedger ? body.forecast?.tariff ?? body.wallet?.tariff ?? "v1" : state.summary?.tariff;
    const summary = wallet && tariff ? { ...wallet, tariff } : wallet;
    setState({
      ...(summary ? { summary, status: "ready" as const, fetchedAt: Date.now() } : {}),
      ...(withLedger ? { forecast: body.forecast ?? null, ledger: body.ledger ?? null,
        ledgerStatus: body.ledger ? "ready" as const : "error" as const } : {}),
    });
  } catch {
    if (version !== requestVersion) return;
    setState({ status: state.summary ? "ready" : "error", ...(withLedger ? { ledgerStatus: "error" as const } : {}) });
  }
}

/** Bakiyeyi yeniden okur (aynı anda tek istek; `withLedger` pencere açılınca son işlemleri de getirir). */
export function refreshCredits(options: { force?: boolean; withLedger?: boolean } = {}): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (inflight && !options.withLedger) return inflight;
  if (!options.force && !options.withLedger && state.fetchedAt && Date.now() - state.fetchedAt < MIN_REFRESH_MS) {
    return Promise.resolve();
  }
  const run = load(Boolean(options.withLedger)).finally(() => {
    if (inflight === run) inflight = null;
  });
  inflight = run;
  return run;
}

/** Kısa gecikmeyle tek yenileme (birden çok tetik birleşir). */
function scheduleRefresh(delay = AFTER_POST_DELAY_MS) {
  if (typeof window === "undefined") return;
  if (pendingTimer) clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    if (listeners.size === 0 && !state.summary) return;
    void refreshCredits({ force: true });
  }, delay);
}

// ---- Yetersiz Kredi penceresinin durumu -------------------------------------------------------------------------

export type InsufficientState = {
  open: boolean;
  shortfall: CreditShortfall | null;
  message: string | null;
  /** Ödeme dönüşü (verilmezse pencerenin açıldığı sayfa). */
  returnPath?: string | null;
  /** K2: 402'yi döndüren adres (daha ucuz yol önerisi için). */
  sourcePath?: string | null;
};

const CLOSED_INSUFFICIENT: InsufficientState = { open: false, shortfall: null, message: null, returnPath: null };
let insufficient: InsufficientState = CLOSED_INSUFFICIENT;
const insufficientListeners = new Set<() => void>();
let hosts = 0;

function setInsufficient(next: InsufficientState) {
  insufficient = next;
  for (const listener of insufficientListeners) listener();
}

export function getInsufficientState(): InsufficientState {
  return insufficient;
}

export function subscribeInsufficient(listener: () => void): () => void {
  insufficientListeners.add(listener);
  return () => insufficientListeners.delete(listener);
}

/** Kabuktaki tek pencere bağlandı mı (bileşen kapıları buna bakıp kendi penceresini çizmez). */
export function insufficientHostMounted(): boolean {
  return hosts > 0;
}

export function registerInsufficientHost(): () => void {
  hosts += 1;
  return () => {
    hosts = Math.max(0, hosts - 1);
  };
}

/** Pencereyi aç: aynı anda gelen ikinci istek (gözlemci + bileşen kapısı) ikinci pencere açmaz, bilgiyi birleştirir. */
export function openInsufficientCredits(detail: InsufficientCreditsDetail = {}): void {
  const shortfall: CreditShortfall | null =
    typeof detail.required === "number"
      ? {
          required: detail.required,
          available: detail.available ?? 0,
          deficit: detail.deficit ?? Math.max(0, detail.required - (detail.available ?? 0)),
        }
      : insufficient.open
        ? insufficient.shortfall
        : null;
  setInsufficient({
    open: true,
    shortfall,
    message: detail.message ?? (insufficient.open ? insufficient.message : null),
    returnPath: detail.returnPath ?? (insufficient.open ? (insufficient.returnPath ?? null) : null),
    sourcePath: detail.sourcePath ?? (insufficient.open ? (insufficient.sourcePath ?? null) : null),
  });
  if (shortfall) setCreditTotal(shortfall.available);
  void refreshCredits({ force: true });
}

export function closeInsufficientCredits(): void {
  setInsufficient(CLOSED_INSUFFICIENT);
}

// ---- Olaylar ve istek gözlemcisi ------------------------------------------------------------------------------------

let listening = false;

function apiPath(input: RequestInfo | URL): string | null {
  try {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    return url.pathname.startsWith("/api/") ? url.pathname : null;
  } catch {
    return null;
  }
}

function methodOf(input: RequestInfo | URL, init?: RequestInit): string {
  const fromInit = init?.method;
  if (fromInit) return fromInit.toUpperCase();
  if (typeof Request !== "undefined" && input instanceof Request) return input.method.toUpperCase();
  return "GET";
}

/** Cevabı gözler: 402 → pencere, başarılı POST → bakiye yenilemesi. İsteğin kendisine dokunmaz. */
export function observeCreditResponse(path: string, method: string, response: Response): void {
  if (path === WALLET_URL) return;
  // Üretici değil, okuyucu: sunucunun insufficient_credits / INSUFFICIENT_CREDITS cevabını tanır (admin-no-402 sınıfı).
  if (response.status === 402) {
    void response
      .clone()
      .json()
      .then((body: unknown) => {
        // K2: paket kilidi (sunucu `plus_required`) ayrı olay; yalnız `ui.v2.kullanim` açıkken dinlenir.
        if (isPlanRequiredBody(body)) {
          notifyPlanRequired(path);
          return;
        }
        if (!isInsufficientCreditsBody(body)) return;
        notifyInsufficientCredits({ ...(shortfallFromBody(body) ?? {}), sourcePath: path });
      })
      .catch(() => undefined);
    return;
  }
  if (response.ok && method !== "GET" && method !== "HEAD") scheduleRefresh();
}

const FETCH_MARK = Symbol.for("cortex.credit-fetch-observer");

function installFetchObserver() {
  const current = window.fetch as typeof window.fetch & { [FETCH_MARK]?: boolean };
  if (typeof current !== "function" || current[FETCH_MARK]) return;
  const original = current.bind(window);
  const observed = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await original(input, init);
    try {
      const path = apiPath(input);
      if (path) observeCreditResponse(path, methodOf(input, init), response);
    } catch {
      // Gözlem asla isteği bozmaz.
    }
    return response;
  }) as typeof window.fetch & { [FETCH_MARK]?: boolean };
  observed[FETCH_MARK] = true;
  window.fetch = observed;
}

/** Kabuk bağlanınca bir kez: olay dinleyicileri ve istek gözlemcisi. */
export function startCreditListeners(): void {
  if (typeof window === "undefined" || listening) return;
  listening = true;
  window.addEventListener(CREDITS_CHANGED_EVENT, (event) => {
    const detail = (event as CustomEvent<CreditsChangedDetail>).detail;
    if (detail && typeof detail.totalCredits === "number") setCreditTotal(detail.totalCredits);
    else scheduleRefresh(300);
  });
  window.addEventListener(ACCOUNT_REFRESH_EVENT, () => scheduleRefresh(300));
  window.addEventListener(INSUFFICIENT_CREDITS_EVENT, (event) => {
    openInsufficientCredits((event as CustomEvent<InsufficientCreditsDetail>).detail ?? {});
  });
  const onFocus = () => {
    if (document.visibilityState === "hidden") return;
    if (Date.now() - state.fetchedAt > FOCUS_STALE_MS) void refreshCredits();
  };
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onFocus);
  installFetchObserver();
}

/** Göstergenin kancası: ilk değer sunucudan, yoksa bir kez okunur. */
export function useCreditWallet(initial?: WalletSummary | null): CreditState {
  // Sunucu ve hidrasyon anlık görüntüsü hep boş depo: ilk çizim sunucunun değeriyle (`initial`) aynı kalır.
  const snapshot = useSyncExternalStore(subscribeCredits, getCreditState, () => INITIAL);
  useEffect(() => {
    startCreditListeners();
    hydrateCredits(initial ?? null);
    if (!getCreditState().summary) void refreshCredits({ force: true });
  }, [initial]);
  // İlk çizimde (sunucu ve tarayıcı aynı) depo boşsa sunucunun değeri gösterilir.
  if (!snapshot.summary && initial) return { ...snapshot, summary: initial, status: "ready" };
  return snapshot;
}

/** Yalnız testler: depoyu sıfırlar. */
export function resetCreditStoreForTests(): void {
  requestVersion += 1;
  state = INITIAL;
  insufficient = CLOSED_INSUFFICIENT;
  inflight = null;
  if (pendingTimer) clearTimeout(pendingTimer);
  pendingTimer = null;
  hosts = 0;
}

export { notifyCreditsChanged };
