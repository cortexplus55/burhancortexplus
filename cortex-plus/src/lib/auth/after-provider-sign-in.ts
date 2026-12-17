import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UNVERIFIED_FLAG, isEmailUnverified } from "@/lib/auth/email-verification";
import { consentStatusFrom } from "@/lib/legal/consent-evidence";
import { loadConsentRows } from "@/lib/legal/record-consent";
import { grantWelcomeWithNotice } from "@/lib/credits/welcome";
import { REWARD_HOLD_KEY, rewardGatesActive, screenProviderSignup } from "@/lib/abuse/reward-gate";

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
  created_at?: string | null;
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
  /** K0: ilk kayıtta IP ve geçici e-posta elemesi; takılan hesap açılır ama ödül almaz. Verilmezse atlanır. */
  screenSignup?: (user: ProviderUser) => Promise<void>;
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
  if (deps.screenSignup) {
    try {
      await deps.screenSignup(user);
    } catch (error) {
      console.error("provider_signup_screen_failed", { userId: user.id, message: messageOf(error) });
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
export function providerSignInDeps(
  session: SupabaseClient,
  service: () => SupabaseClient,
  options: { ipKey?: string | null } = {},
): ProviderSignInDeps {
  return {
    async screenSignup(user) {
      // K0: yalnız ödül bayrakları (free_daily_credits ya da referral_v2) bu hesapta açıkken.
      const client = service();
      const active =
        (await rewardGatesActive(client, user.id, "welcome")) || (await rewardGatesActive(client, user.id, "referral"));
      if (!active) return;
      const reason = await screenProviderSignup(client, {
        email: user.email,
        createdAt: user.created_at,
        ipKey: options.ipKey ?? null,
      });
      if (!reason) return;
      const { error } = await client.auth.admin.updateUserById(user.id, {
        app_metadata: { ...(user.app_metadata ?? {}), [REWARD_HOLD_KEY]: reason },
      });
      if (error) throw error;
      user.app_metadata = { ...(user.app_metadata ?? {}), [REWARD_HOLD_KEY]: reason };
      console.info("provider_signup_reward_hold", { reason });
    },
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
