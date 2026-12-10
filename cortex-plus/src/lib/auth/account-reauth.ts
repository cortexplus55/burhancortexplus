import "server-only";
import { randomInt } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import {
  REAUTH_CODE_MAX_ATTEMPTS,
  REAUTH_CODE_RESEND_SECONDS,
  REAUTH_CODE_SECONDS,
  REAUTH_CODE_SENDS_PER_WINDOW,
  REAUTH_CODE_WINDOW_SECONDS,
  REAUTH_COOKIE,
  REAUTH_PROOF_SECONDS,
  reauthCodeHash,
  reauthCodeMatches,
  reauthProofValue,
  sessionIdOf,
} from "@/lib/auth/account-security";
import { maskEmail } from "@/lib/auth/apple-relay";
import type { ReauthMethods } from "@/lib/auth/account-security-copy";
import { accountSecuritySecret } from "@/lib/auth/account-security-server";
import { renderReauthCodeMail } from "@/lib/email/templates/account-security";
import { sendEmail } from "@/lib/email/mailer";
import { appOrigin } from "@/lib/app-url";
import { missingRelation } from "@/lib/learning/missing-column";
import { serverCookieSecure } from "@/lib/supabase/cookie-options";

/**
 * Yeniden kimlik doğrulama (11 Aralık 2026, G-4): giriş yöntemlerini değiştirmeden önce öğrencinin kendisi olduğu
 * kanıtlanır. İki yol: hesabın şifresi (şifreyle açılmış hesapta) ya da e-postaya gelen 6 haneli kod. Başarıda aynı
 * oturuma bağlı, imzalı, httpOnly bir çerez 10 dakika geçerli olur (`cp_reauth`, yalnız `/api/auth` altına gider).
 */

export const REAUTH_CODES_TABLE = "account_reauth_codes";

export type { ReauthMethods };

/** Öğrencinin kullanabileceği doğrulama yolları. */
export function reauthMethodsFor(user: Pick<User, "email" | "identities" | "app_metadata">): ReauthMethods {
  const email = user.email?.trim() || null;
  const password =
    Boolean(email) &&
    ((user.identities ?? []).some((identity) => identity.provider === "email") || user.app_metadata?.provider === "email");
  return { password, code: Boolean(email), emailHint: maskEmail(email) };
}

export type PasswordCheck = "ok" | "wrong" | "too_many" | "failed";

/**
 * Şifre doğrulaması: Supabase'in kendi giriş ucu, oturumu hiçbir yere yazmayan ayrı bir istemciyle. Açılan geçici
 * oturum hemen kapatılır (yalnız o oturum; öğrencinin öbür oturumları değişmez).
 */
export async function verifyAccountPassword(email: string, userId: string, password: string): Promise<PasswordCheck> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return "failed";
  const isolated = createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await isolated.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429 || error.code === "over_request_rate_limit") return "too_many";
    if (error.status === 400 || error.code === "invalid_credentials") return "wrong";
    console.warn("reauth_password_check_failed", { status: error.status ?? null, code: error.code ?? null });
    return "failed";
  }
  const signedIn = data.user?.id === userId;
  try {
    await isolated.auth.signOut({ scope: "local" });
  } catch {
    /* geçici oturum kendi süresinde biter */
  }
  return signedIn ? "ok" : "wrong";
}

export type CodeSend =
  | { ok: true; resendIn: number }
  | { ok: false; error: "code_limit" | "send_failed" | "unavailable"; retryIn?: number };

/** 6 haneli kod üretir, özetini saklar ve e-postayla gönderir. */
export async function sendReauthCode(
  service: SupabaseClient,
  user: { id: string; email: string; firstName: string | null },
  nowMs = Date.now(),
): Promise<CodeSend> {
  const secret = accountSecuritySecret();
  if (!secret) return { ok: false, error: "unavailable" };
  const { data: existing, error: readError } = await service
    .from(REAUTH_CODES_TABLE)
    .select("sent_count, window_started_at, created_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (readError) {
    if (!missingRelation(readError)) console.error("reauth_code_read_failed", { code: readError.code ?? null });
    return { ok: false, error: "unavailable" };
  }
  const windowMs = REAUTH_CODE_WINDOW_SECONDS * 1000;
  let sentCount = 1;
  let windowStart = nowMs;
  if (existing) {
    const lastSent = Date.parse(String(existing.created_at));
    if (Number.isFinite(lastSent) && nowMs - lastSent < REAUTH_CODE_RESEND_SECONDS * 1000) {
      return { ok: false, error: "code_limit", retryIn: Math.ceil((REAUTH_CODE_RESEND_SECONDS * 1000 - (nowMs - lastSent)) / 1000) };
    }
    const started = Date.parse(String(existing.window_started_at));
    if (Number.isFinite(started) && nowMs - started < windowMs) {
      if (Number(existing.sent_count) >= REAUTH_CODE_SENDS_PER_WINDOW) {
        return { ok: false, error: "code_limit", retryIn: Math.ceil((windowMs - (nowMs - started)) / 1000) };
      }
      sentCount = Number(existing.sent_count) + 1;
      windowStart = started;
    }
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { error: writeError } = await service.from(REAUTH_CODES_TABLE).upsert(
    {
      user_id: user.id,
      code_hash: reauthCodeHash(user.id, code, secret),
      expires_at: new Date(nowMs + REAUTH_CODE_SECONDS * 1000).toISOString(),
      attempts: 0,
      sent_count: sentCount,
      window_started_at: new Date(windowStart).toISOString(),
      created_at: new Date(nowMs).toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (writeError) {
    console.error("reauth_code_write_failed", { code: writeError.code ?? null });
    return { ok: false, error: "unavailable" };
  }
  const mail = renderReauthCodeMail({ firstName: user.firstName, code, origin: appOrigin() });
  const sent = await sendEmail({ to: user.email, ...mail }).catch(() => ({ ok: false as const, reason: "throw" }));
  if (!sent.ok) {
    console.error("reauth_code_mail_failed", { reason: sent.reason });
    return { ok: false, error: "send_failed" };
  }
  return { ok: true, resendIn: REAUTH_CODE_RESEND_SECONDS };
}

export type CodeCheck =
  | { ok: true }
  | { ok: false; error: "no_code" | "code_expired" | "wrong_code" | "unavailable"; remaining?: number };

/** Kodu denetler; deneme önce sayılır (veritabanında, tek adımda). Doğru kod satırı siler. */
export async function checkReauthCode(
  service: SupabaseClient,
  userId: string,
  code: string,
  nowMs = Date.now(),
): Promise<CodeCheck> {
  const secret = accountSecuritySecret();
  if (!secret) return { ok: false, error: "unavailable" };
  const { data, error } = await service.rpc("reauth_code_attempt", {
    p_user: userId,
    p_max: REAUTH_CODE_MAX_ATTEMPTS,
  });
  if (error) {
    if (!missingRelation(error)) console.error("reauth_code_attempt_failed", { code: error.code ?? null });
    return { ok: false, error: "unavailable" };
  }
  const row = (Array.isArray(data) ? data[0] : data) as
    | { code_hash?: string; expires_at?: string; attempts?: number }
    | null
    | undefined;
  if (!row?.code_hash) {
    // Kod yok ya da deneme hakkı bitti: hangisi olduğunu satırdan öğreniriz.
    const { data: exists } = await service.from(REAUTH_CODES_TABLE).select("user_id").eq("user_id", userId).maybeSingle();
    return exists ? { ok: false, error: "wrong_code", remaining: 0 } : { ok: false, error: "no_code" };
  }
  if (Date.parse(String(row.expires_at)) < nowMs) return { ok: false, error: "code_expired" };
  if (!reauthCodeMatches(row.code_hash, userId, code, secret)) {
    return { ok: false, error: "wrong_code", remaining: Math.max(0, REAUTH_CODE_MAX_ATTEMPTS - Number(row.attempts ?? 0)) };
  }
  await service.from(REAUTH_CODES_TABLE).delete().eq("user_id", userId);
  return { ok: true };
}

/** Başarılı doğrulamanın çerezi: aynı oturuma bağlı, 10 dakika. */
export function reauthCookie(
  userId: string,
  accessToken: string | null | undefined,
  nowMs = Date.now(),
): { name: string; value: string; options: Record<string, unknown> } | null {
  const secret = accountSecuritySecret();
  const sessionId = sessionIdOf(accessToken);
  if (!secret || !sessionId) return null;
  const expiresAt = Math.floor(nowMs / 1000) + REAUTH_PROOF_SECONDS;
  return {
    name: REAUTH_COOKIE,
    value: reauthProofValue({ userId, sessionId, expiresAt }, secret),
    options: {
      httpOnly: true,
      secure: serverCookieSecure(),
      sameSite: "strict",
      path: "/api/auth",
      maxAge: REAUTH_PROOF_SECONDS,
    },
  };
}
