import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditLog } from "@/lib/audit";
import { appOrigin } from "@/lib/app-url";
import {
  LINK_PERMIT_SECONDS,
  REAUTH_COOKIE,
  UNDO_LINK_DAYS,
  reauthProofValid,
  sessionIdOf,
  sessionIsFresh,
  undoTokenFor,
  type SecurityEvent,
  type SessionClaims,
} from "@/lib/auth/account-security";
import { SOCIAL_PROVIDER_NAME, type SocialProvider } from "@/lib/auth/sign-in-providers";
import { renderIdentityChangeMail } from "@/lib/email/templates/account-security";
import { sendEmail } from "@/lib/email/mailer";
import { missingRelation } from "@/lib/learning/missing-column";
import { notifyInApp } from "@/lib/notifications/in-app";

/**
 * Güvenli elle bağlamanın veritabanı ve haber adımları (11 Aralık 2026, G-4). Saf kurallar `account-security.ts`'te;
 * burada yalnız okuma / yazma. Haber adımları (e-posta, bildirim, denetim kaydı) hiçbir zaman atmaz: işlemin kendisi
 * olmuştur, haber düşerse günlüğe yazılır.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SECURITY_EVENTS_TABLE = "account_security_events";
export const LINK_PERMITS_TABLE = "identity_link_permits";

/** Öteki imzalı bağlantılarla aynı sıra: APP_SECRET, yoksa servis anahtarı. */
export function accountSecuritySecret(): string | null {
  return process.env.APP_SECRET || process.env.SUPABASE_SECRET_KEY || null;
}

/** Elle bağlama açık mı (Supabase'de "Allow manual linking" ile birlikte açılır). */
export function manualLinkingEnabled(): boolean {
  return process.env.AUTH_MANUAL_LINKING?.trim().toLowerCase() === "on";
}

type CookieReader = { get(name: string): { value: string } | undefined };

/** Bu oturum son 10 dakikada doğrulandı mı: jetonun `amr`'ı ya da aynı oturuma imzalı yeniden doğrulama çerezi. */
export function hasFreshAuth(input: {
  /** `supabase.auth.getClaims()` iddiaları (imzası doğrulanmış). */
  claims: SessionClaims;
  cookies: CookieReader;
  userId: string;
  nowMs?: number;
}): boolean {
  const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (sessionIsFresh(input.claims, nowSeconds)) return true;
  return reauthProofValid(
    input.cookies.get(REAUTH_COOKIE)?.value,
    { userId: input.userId, sessionId: sessionIdOf(input.claims), nowSeconds },
    accountSecuritySecret(),
  );
}

/** Son 24 saatin bağlama / kaldırma kayıtları. Tablo yoksa boş; okuma düşerse `null` (çağıran işlemi durdurur). */
export async function loadRecentSecurityEvents(
  service: SupabaseClient,
  userId: string,
  nowMs = Date.now(),
): Promise<SecurityEvent[] | null> {
  const { data, error } = await service
    .from(SECURITY_EVENTS_TABLE)
    .select("id, kind, provider, created_at, undone_at")
    .eq("user_id", userId)
    .gte("created_at", new Date(nowMs - 24 * 60 * 60_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) {
    if (missingRelation(error)) return [];
    console.error("account_security_events_read_failed", { code: error.code ?? null });
    return null;
  }
  return (data ?? []) as SecurityEvent[];
}

/** Bağlama izni (10 dakika); veritabanı tetikleyicisi bağlamada tüketir. */
export async function createLinkPermit(
  service: SupabaseClient,
  userId: string,
  provider: SocialProvider,
  nowMs = Date.now(),
): Promise<boolean> {
  const { error } = await service.from(LINK_PERMITS_TABLE).upsert(
    { user_id: userId, provider, expires_at: new Date(nowMs + LINK_PERMIT_SECONDS * 1000).toISOString() },
    { onConflict: "user_id,provider" },
  );
  if (error) {
    console.error("identity_link_permit_failed", { code: error.code ?? null });
    return false;
  }
  return true;
}

/** Bağlama tamamlanınca (ya da vazgeçilince) kalan izin silinir; düşerse süresi zaten 10 dakikada biter. */
export async function clearLinkPermit(service: SupabaseClient, userId: string, provider: SocialProvider): Promise<void> {
  try {
    await service.from(LINK_PERMITS_TABLE).delete().eq("user_id", userId).eq("provider", provider);
  } catch {
    /* süresi dolar */
  }
}

/**
 * Kayıt: kimlik başına tek "bağlandı" / "kaldırıldı" satırı. `created: false` → bu kimlik için zaten yazılmış (aynı
 * dönüş ikinci kez işlendi); haber ikinci kez gönderilmez. `null` → yazılamadı.
 */
export async function recordSecurityEvent(
  service: SupabaseClient,
  input: { userId: string; kind: SecurityEvent["kind"]; provider: SocialProvider; identityId: string | null },
): Promise<{ id: string; created: boolean } | null> {
  const { data, error } = await service
    .from(SECURITY_EVENTS_TABLE)
    .insert({ user_id: input.userId, kind: input.kind, provider: input.provider, identity_id: input.identityId })
    .select("id")
    .single();
  if (!error && data?.id) return { id: String(data.id), created: true };
  if (error?.code === "23505" && input.identityId) {
    const { data: existing } = await service
      .from(SECURITY_EVENTS_TABLE)
      .select("id")
      .eq("identity_id", input.identityId)
      .eq("kind", input.kind)
      .maybeSingle();
    return existing?.id ? { id: String(existing.id), created: false } : null;
  }
  console.error("account_security_event_failed", { code: error?.code ?? null, kind: input.kind });
  return null;
}

async function firstNameOf(service: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data } = await service.from("profiles").select("full_name").eq("id", userId).maybeSingle();
    const full = typeof data?.full_name === "string" ? data.full_name.trim() : "";
    return full ? full.split(/\s+/)[0] : null;
  } catch {
    return null;
  }
}

/** "Bu ben değilim" bağlantısı (tam adres, 7 gün). İmza sırrı yoksa ayarlara gider. */
export function undoUrlFor(eventId: string, nowMs = Date.now()): string {
  const origin = appOrigin();
  const secret = accountSecuritySecret();
  if (!secret) return `${origin}/ayarlar#giris-yontemleri`;
  const expiresAt = Math.floor(nowMs / 1000) + UNDO_LINK_DAYS * 24 * 60 * 60;
  return `${origin}/hesap-guvenligi?t=${encodeURIComponent(undoTokenFor(eventId, expiresAt, secret))}`;
}

/** Bağlandı / kaldırıldı haberi: e-posta + uygulama içi bildirim + denetim kaydı. Hiçbir zaman atmaz. */
export async function announceIdentityChange(
  service: SupabaseClient,
  input: {
    userId: string;
    email: string | null | undefined;
    provider: SocialProvider;
    kind: SecurityEvent["kind"];
    eventId: string;
    at?: string;
  },
): Promise<void> {
  const at = input.at ?? new Date().toISOString();
  const linked = input.kind === "identity_linked";
  const providerName = SOCIAL_PROVIDER_NAME[input.provider];
  const undoUrl = undoUrlFor(input.eventId);
  const undoPath = (() => {
    try {
      const url = new URL(undoUrl);
      return `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return "/ayarlar#giris-yontemleri";
    }
  })();

  try {
    await auditLog(service, {
      actorId: input.userId,
      action: linked ? "auth.identity_linked" : "auth.identity_unlinked",
      entityType: "auth_identity",
      metadata: { provider: input.provider, event: input.eventId },
    });
  } catch {
    /* denetim kaydı haber adımını durdurmaz */
  }

  await notifyInApp(service, {
    userId: input.userId,
    kind: "account",
    title: linked ? `${providerName} ile giriş bağlandı` : `${providerName} ile giriş kaldırıldı`,
    body: linked
      ? `Hesabına artık ${providerName} ile de girilebilir. Bunu sen yapmadıysan bu bildirime dokun ve bağlantıyı kaldır.`
      : `Hesabına artık ${providerName} ile girilemez. Bunu sen yapmadıysan bu bildirime dokun ve hesabını koru.`,
    actionUrl: undoPath,
    dedupeKey: `security:${input.eventId}`,
  });

  const email = input.email?.trim();
  if (!email) return;
  try {
    const mail = renderIdentityChangeMail({
      firstName: await firstNameOf(service, input.userId),
      provider: input.provider,
      kind: linked ? "linked" : "unlinked",
      at,
      origin: appOrigin(),
      undoUrl,
    });
    const sent = await sendEmail({ to: email, ...mail, idempotencyKey: `security-${input.eventId}` });
    if (!sent.ok) console.error("account_security_mail_failed", { reason: sent.reason, kind: input.kind });
  } catch (error) {
    console.error("account_security_mail_failed", { reason: String(error), kind: input.kind });
  }
}

/** Bağlamadan sonra bu cihazın eski oturumu kapanır (yeni oturum açıldı; cihaz sınırında yer tutmasın). */
export async function retireOldSession(
  service: SupabaseClient,
  userId: string,
  oldSessionId: string | null,
  newSessionId: string | null,
): Promise<void> {
  if (!oldSessionId || !newSessionId || oldSessionId === newSessionId) return;
  try {
    const { error } = await service.rpc("retire_auth_session", { p_user: userId, p_session: oldSessionId });
    if (error && !missingRelation(error)) console.warn("retire_auth_session_failed", { code: error.code ?? null });
  } catch {
    /* eski oturum kendi süresinde biter */
  }
}

type LinkedUser = {
  id: string;
  email?: string | null;
  identities?: { identity_id?: string; provider?: string; created_at?: string }[] | null;
};

/** Yeni bağlanma penceresi: kimlik son 10 dakikada eklendiyse ve hesapta başka bir yöntem de varsa. */
export const FRESH_LINK_WINDOW_MS = 10 * 60_000;

/**
 * Bu girişte sağlayıcının kimliği hesaba YENİ mi eklendi (Ayarlar'dan bağlama ya da aynı e-postanın kendiliğinden
 * birleşmesi)? Hesabın ilk ve tek kimliği (yeni kayıt) sayılmaz.
 */
export function freshlyLinkedIdentity(
  user: LinkedUser | null | undefined,
  provider: SocialProvider,
  nowMs = Date.now(),
): { identityId: string | null } | null {
  const identities = user?.identities ?? [];
  if (identities.length < 2) return null;
  const identity = identities.find((item) => item.provider === provider);
  if (!identity) return null;
  const createdAt = Date.parse(String(identity.created_at ?? ""));
  if (!Number.isFinite(createdAt) || nowMs - createdAt > FRESH_LINK_WINDOW_MS || createdAt - nowMs > 60_000) return null;
  const identityId = typeof identity.identity_id === "string" && UUID.test(identity.identity_id) ? identity.identity_id : null;
  return { identityId };
}

/**
 * Bağlamanın tek kaydı (web ve uygulamanın tarayıcı dönüşü, iPhone'un yerel Apple bağlaması aynı işlevi çağırır).
 * Kayıt hemen yazılır (24 saatlik kilit bir sonraki istekte geçerli olsun); haber (`defer` verilirse) yanıttan sonra.
 * Kimlik yeni değilse hiçbir şey yazılmaz.
 */
export async function recordLinkedIdentity(
  service: SupabaseClient,
  input: { user: LinkedUser; provider: SocialProvider; nowMs?: number },
  defer: (task: () => Promise<unknown>) => void = (task) => void task(),
): Promise<"recorded" | "repeat" | "not_fresh" | "failed"> {
  const fresh = freshlyLinkedIdentity(input.user, input.provider, input.nowMs);
  if (!fresh) return "not_fresh";
  const event = await recordSecurityEvent(service, {
    userId: input.user.id,
    kind: "identity_linked",
    provider: input.provider,
    identityId: fresh.identityId,
  });
  defer(() => clearLinkPermit(service, input.user.id, input.provider));
  if (!event) return "failed";
  if (!event.created) return "repeat";
  const email = input.user.email;
  defer(() =>
    announceIdentityChange(service, {
      userId: input.user.id,
      email,
      provider: input.provider,
      kind: "identity_linked",
      eventId: event.id,
    }),
  );
  return "recorded";
}
