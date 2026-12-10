import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UNVERIFIED_FLAG, isEmailUnverified } from "@/lib/auth/email-verification";
import { consentStatusFrom } from "@/lib/legal/consent-evidence";
import { loadConsentRows } from "@/lib/legal/record-consent";
import { grantWelcomeWithNotice } from "@/lib/credits/welcome";

/**
 * Google ya da Apple ile oturum açıldıktan sonraki tek yol (10 Aralık 2026). Web ve uygulamanın tarayıcı akışı
 * `/auth/callback` ucundan, iPhone'un yerel Apple girişi (G-2) kendi ucundan aynı işlevi çağırır; iki yolun davranışı
 * testle eşit tutulur.
 *
 * Sıra (bugünkü dönüş ucuyla aynı):
 * 1. Doğrulanmamış hesabı sahiplen: e-posta + şifreyle doğrulanmadan açılmış bir hesaba (Paket J1) Google ya da Apple
 *    ile girildiyse ve sağlayıcı bu adresi DOĞRULANMIŞ veriyorsa, kutunun sahibi kanıtlandı: bayrak kalkar, şifre
 *    rastgele değişir, şifreyle açılmış öbür oturumlar kapanır.
 * 2. Hoş geldin kredisi (hesap başına bir kez; SQL sınar).
 * 3. Onayı eksik hesap onay ekranına (`/onay`); kayıt yüzeyinden gelen akış onayı kendi yüküyle yazar.
 * 4. `next`.
 *
 * Hiçbir adım girişi durdurmaz: düşen adım günlüğe yazılır, öğrenci yine devam eder.
 */

type IdentityLike = { provider?: string; identity_data?: Record<string, unknown> | null };
export type ProviderUser = {
  id: string;
  email?: string | null;
  app_metadata?: Record<string, unknown>;
  identities?: IdentityLike[] | null;
};

const CLAIM_PROVIDERS = new Set(["google", "apple"]);

function verifiedFlag(value: unknown): boolean {
  return value === true || value === "true";
}

/**
 * Sağlayıcı bu hesabın adresini doğrulanmış mı veriyor? Kimliğin adresi hesabınkiyle aynı olmalı: başka adresli bir
 * kimlik (ör. Apple'ın gizli adresi) bu hesabın kutusunun sahibi olduğunu kanıtlamaz.
 */
export function verifiedProviderIdentity(user: ProviderUser | null): "google" | "apple" | null {
  const email = (user?.email ?? "").trim().toLowerCase();
  if (!email) return null;
  for (const identity of user?.identities ?? []) {
    const provider = identity.provider ?? "";
    if (!CLAIM_PROVIDERS.has(provider)) continue;
    const data = identity.identity_data ?? {};
    const identityEmail = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
    if (identityEmail === email && verifiedFlag(data.email_verified)) return provider as "google" | "apple";
  }
  return null;
}

/** Sahiplenme gerekiyor mu: doğrulanmamış bayrak + bu adresi doğrulayan bir Google / Apple kimliği. */
export function shouldClaimUnverified(user: ProviderUser | null): boolean {
  return Boolean(user && isEmailUnverified(user.app_metadata) && verifiedProviderIdentity(user));
}

export type ProviderSignInDeps = {
  /** Şifreyi rastgele yapar ve bayrağı kaldırır. */
  claim: (user: ProviderUser) => Promise<void>;
  /** Bu oturum dışındaki oturumları kapatır. */
  revokeOthers: () => Promise<{ error?: unknown } | void>;
  grantWelcome: (userId: string) => Promise<void>;
  /** Onayı eksik mi; okunamazsa `null` (öğrenci kilitlenmez). */
  consentMissing: (userId: string) => Promise<boolean | null>;
};

export async function afterProviderSignIn(user: ProviderUser | null, next: string, deps: ProviderSignInDeps): Promise<string> {
  if (!user) return next;
  if (shouldClaimUnverified(user)) {
    try {
      await deps.claim(user);
      const revoked = await deps.revokeOthers().catch((error: unknown) => ({ error }));
      if (revoked && "error" in revoked && revoked.error) {
        console.error("unverified_claim_revoke_failed", { userId: user.id, message: messageOf(revoked.error) });
      }
    } catch (error) {
      console.error("unverified_claim_failed", { userId: user.id, message: messageOf(error) });
    }
  }
  try {
    await deps.grantWelcome(user.id);
  } catch {
    // Cüzdan ucu hediyeyi tembel olarak yeniden dener.
  }
  if (next.startsWith("/kayit") || next.startsWith("/onay")) return next;
  const missing = await deps.consentMissing(user.id).catch(() => null);
  return missing ? `/onay?next=${encodeURIComponent(next)}` : next;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
  return String(error);
}

/** Gerçek bağımlılıklar: oturum istemcisi (öbür oturumları kapatmak için) ve sunucu anahtarlı istemci. */
export function providerSignInDeps(session: SupabaseClient, service: () => SupabaseClient): ProviderSignInDeps {
  return {
    async claim(user) {
      const { error } = await service().auth.admin.updateUserById(user.id, {
        password: randomBytes(24).toString("base64url"),
        app_metadata: { ...(user.app_metadata ?? {}), [UNVERIFIED_FLAG]: false },
      });
      if (error) throw error;
    },
    revokeOthers: () => session.auth.signOut({ scope: "others" }),
    grantWelcome: async (userId) => {
      await grantWelcomeWithNotice(service(), userId);
    },
    async consentMissing(userId) {
      const rows = await loadConsentRows(service(), userId);
      if (!rows) return null;
      const status = consentStatusFrom(rows);
      return status.missing.length > 0 || status.ageNeeded;
    },
  };
}
