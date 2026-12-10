import { displayEmail } from "@/lib/auth/apple-relay";
import type { AuthProviders, SocialProvider } from "@/lib/auth/sign-in-providers";

/**
 * Ayarlar → "Giriş yöntemleri" (10 Aralık 2026, G-3). Karar saf: E-posta ve şifre, Google ve Apple; her biri bağlı mı,
 * bağlanabilir mi, kaldırılabilir mi. Amaç: e-postasını gizleyerek Apple ile ikinci hesap açmış öğrenci asıl hesabına
 * Apple'ı bağlayabilsin.
 *
 * - "Bağla" ve "Kaldır" yalnız Supabase'de elle bağlama açıksa (`AUTH_MANUAL_LINKING=on`; Supabase bu ayarı herkese açık
 *   ayar ucunda göstermediği için anahtar). Kapalıyken yalnız liste.
 * - "Kaldır" yalnız Google ve Apple için ve ancak en az bir başka yöntem kalıyorsa: son yöntem kaldırılamaz.
 * - E-posta ve şifre bağlı değilse "Şifre belirle" (şifre sıfırlama bağlantısı şifreyi ekler); kaldırılmaz.
 */

export type SignInMethodId = "email" | SocialProvider;

export type IdentityLike = { provider: string; identity_data?: Record<string, unknown> | null };

export type SignInMethodRow = {
  id: SignInMethodId;
  label: string;
  linked: boolean;
  /** Bağlı hesabın görünen e-postası (Apple'ın gizli adresi "Apple ile gizlenen e-posta"). */
  detail: string | null;
  canLink: boolean;
  canUnlink: boolean;
};

export const SIGN_IN_METHOD_LABEL: Record<SignInMethodId, string> = {
  email: "E-posta ve şifre",
  google: "Google",
  apple: "Apple",
};

export const SIGN_IN_METHODS_COPY = {
  title: "Giriş yöntemleri",
  linked: "Bağlı",
  link: "Bağla",
  unlink: "Kaldır",
  setPassword: "Şifre belirle",
  lastMethod: "Son giriş yöntemin; kaldırmak için önce başka bir yöntem bağla.",
  linkingOff: "Başka bir yöntem bağlamak şu an kapalı.",
  confirmTitle: (label: string) => `${label} bağlantısı kaldırılsın mı?`,
  confirmBody: (label: string) =>
    `Bundan sonra ${label} ile bu hesaba giremezsin. Hesabın ve verilerin yerinde kalır; istediğin an yeniden bağlayabilirsin.`,
  failed: "Şu an yapılamadı. Biraz sonra yeniden dene.",
} as const;

function identityEmail(identity: IdentityLike | undefined): string | null {
  const email = identity?.identity_data?.email;
  return typeof email === "string" && email ? displayEmail(email) : null;
}

export function signInMethodRows(input: {
  identities: readonly IdentityLike[];
  email: string | null;
  manualLinking: boolean;
  enabled: AuthProviders | null;
}): SignInMethodRow[] {
  const find = (provider: string) => input.identities.find((identity) => identity.provider === provider);
  const linked = {
    email: Boolean(find("email")),
    google: Boolean(find("google")),
    apple: Boolean(find("apple")),
  };
  const linkedCount = Object.values(linked).filter(Boolean).length;
  const providerOn = (provider: SocialProvider) =>
    provider === "google" ? (input.enabled?.google ?? true) : (input.enabled?.apple ?? false);

  const emailRow: SignInMethodRow = {
    id: "email",
    label: SIGN_IN_METHOD_LABEL.email,
    linked: linked.email,
    detail: input.email ? displayEmail(input.email) : null,
    canLink: false,
    canUnlink: false,
  };
  const social = (["google", "apple"] as const).map<SignInMethodRow>((provider) => ({
    id: provider,
    label: SIGN_IN_METHOD_LABEL[provider],
    linked: linked[provider],
    detail: linked[provider] ? identityEmail(find(provider)) : null,
    canLink: !linked[provider] && input.manualLinking && providerOn(provider),
    canUnlink: linked[provider] && input.manualLinking && linkedCount > 1,
  }));
  // Bağlı olmayan ve bağlanamayan sağlayıcı listede durmaz (kapalı sağlayıcı için ölü satır yok).
  return [emailRow, ...social.filter((row) => row.linked || row.canLink)];
}

/** Sunucuda da aynı kural: kaldırma ancak başka bir yöntem kalıyorsa. */
export function canRemoveIdentity(identities: readonly IdentityLike[], provider: SocialProvider): boolean {
  const providers = new Set(identities.map((identity) => identity.provider));
  if (!providers.has(provider)) return false;
  return [...providers].filter((item) => item === "email" || item === "google" || item === "apple").length > 1;
}
