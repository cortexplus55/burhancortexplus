/**
 * Oturum bağlamı önbellek anahtarları (Faz 2). Middleware (Edge) ve sunucu aynı anahtarı kullanır; bu dosya
 * `server-only` değildir ve hiçbir şey içe aktarmaz.
 */
export const SESSION_CACHE_VERSION = 1;
export const SESSION_CONTEXT_TTL_SECONDS = 45;

export function sessionContextKey(userId: string) {
  return `cortex:sess:ctx:v${SESSION_CACHE_VERSION}:${userId}`;
}

export function sessionGateKey(userId: string) {
  return `cortex:sess:gate:v${SESSION_CACHE_VERSION}:${userId}`;
}

/**
 * "Yönetici değil" kaydı (4 Aralık 2026, yük testi). API kapısı her istekte `is_admin` RPC'sini soruyordu; öğrenci
 * trafiğinin tamamı "hayır" cevabıdır. Yalnız olumsuz cevap 45 sn tutulur: yeni verilen yetki en geç 45 sn gecikir
 * (güvenli yön), geri alınan yetki hiç gecikmez (olumlu cevap önbelleğe yazılmaz, her istekte sorulur). Yetki
 * verilince kayıt silinir (`invalidateSessionUserContext`).
 */
export function sessionNotAdminKey(userId: string) {
  return `cortex:sess:notadmin:v${SESSION_CACHE_VERSION}:${userId}`;
}

/** Middleware'in yönlendirme kararı için tuttuğu küçük kayıt. Yalnız etkin ve kurulumu bitmiş hesap yazılır. */
export type SessionGate = {
  active: true;
  primary_role: string | null;
  onboarding_completed_at: string;
  deleted_at: null;
};

/** Önbellekten okunan değer geçerli bir oturum kaydı mı (etkin, silinmemiş, kurulumu bitmiş)? */
export function isLiveSessionGate(value: unknown): value is SessionGate {
  if (!value || typeof value !== "object") return false;
  const gate = value as Partial<SessionGate>;
  return gate.active === true && gate.deleted_at == null && typeof gate.onboarding_completed_at === "string";
}

export function gateFromProfile(
  active: boolean | null,
  profile: { primary_role?: string | null; onboarding_completed_at?: string | null; deleted_at?: string | null } | null,
): SessionGate | null {
  if (active !== true || !profile || profile.deleted_at || !profile.onboarding_completed_at) return null;
  return {
    active: true,
    primary_role: profile.primary_role ?? null,
    onboarding_completed_at: profile.onboarding_completed_at,
    deleted_at: null,
  };
}
