import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getUserEntitlements, type Audience, type UserEntitlements } from "@/lib/billing/entitlements";
import { freePreview, previewWallet, type FreePreview } from "@/lib/billing/free-preview";
import { allowanceShare, formatResetAt, quotaView, type PeriodKind } from "@/lib/credits/period";
import { type SubscriptionBadge } from "@/lib/student/subscription-badge";
import { isAdminUser } from "@/lib/auth/roles";
import { createServiceClient } from "@/lib/supabase/server";
import { loadFreeMeters } from "@/lib/billing/free-usage-server";
import type { FreeMeterView } from "@/lib/billing/free-meters";
import { getSessionUserContext } from "@/lib/auth/session-context";
import { walletSummaryFromRow, type WalletSummary } from "@/lib/credits/wallet-view";

export type StudentAccountContext = {
  draftScope?: string;
  audience: Audience;
  balance: number;
  freeAllowanceRemaining: number;
  isPremium: boolean;
  /** Ücretsize özel Satın al / bant / sohbet kartı. */
  showsUpgradeChrome: boolean;
  subscriptionBadge: SubscriptionBadge;
  subscriptionAllowance: number | null;
  subscriptionPeriodEnd: string | null;
  /**
   * Aboneliğin plan kodu ("plus-aylik", "plus-haftalik" …); profil kapsülü Sınav Haftası'nı buradan tanır
   * (13 Kasım 2026). Ücretsizde ve önizlemede null.
   */
  planSlug?: string | null;
  canSpend: boolean;
  /**
   * `user_roles` içinde iptal edilmemiş `admin` satırı.
   * İstemciden gelmez; sunucu okur. Kredi engeli ve satın alma uyarıları buna bakar.
   * Ücretsiz önizlemede `false`: yönetici ücretsiz hesabın gördüğünü görür.
   */
  isAdmin: boolean;
  /**
   * Yönetim paneline girebilir mi (yönetici ya da kurucu; 6 Kasım 2026). Sunucu okur, istemciden gelmez.
   * Ücretsiz önizlemede de doğru: önizleme isAdmin'i kapatır ama panele dönüş düğmesi kalır.
   */
  adminPanel?: boolean;
  /** Yönetici "ücretsiz gibi gör" önizlemesinde (free-preview.ts). */
  freePreview?: boolean;
  /**
   * "5 Eylül 2026 03:00" — hakkın ne zaman yenileneceği.
   *
   * Yükseltme kapısında gösteriliyor: hakkı dolan öğrenciye yalnızca "abone
   * ol" demek eksik cevap. Beklerse de çözülüyor ve bunu saklamıyoruz.
   */
  resetsAtLabel: string;
  /** Aynı an, ISO — yükseltme kapısındaki geri sayım için (kıyas ürünü gibi). */
  resetsAtIso?: string;
  periodKind: PeriodKind;
  /** Dönem hakkının kullanılan yüzdesi — öğrenciye gösterilen tek sayı. */
  usedPercent: number;
  /** Satın alınmış ek paketin dönem hakkına oranı (%); yoksa null. */
  extraPercent: number | null;
  /**
   * Dönem hakkının kalanı ve toplamı, tembel yenileme uygulanmış (`quotaView`; Faz 3A hak kapısı okur). Ham
   * `freeAllowanceRemaining` dönem dolmuşsa eski değeri taşır; sunucu ilk işte yeniler. Ücretsizde yok.
   */
  quotaRemaining?: number;
  quotaAllowance?: number;
  /** Ücretsiz hesabın sayaçları (günlük mesaj ve fotoğraf; 24 Ekim 2026). Ders sayacı yok (11 Kasım 2026 akşamı). */
  freeMeters?: FreeMeterView[];
  /**
   * Merkezi Kredi (3 Aralık 2026): iki havuzun özeti; üst çubuktaki göstergenin ilk değeri. Cüzdan satırı yeni sütunları
   * taşımıyorsa (oturum bağlamı göçünden önceki önbellek) yok: gösterge bakiyeyi kendisi okur.
   */
  credits?: WalletSummary | null;
};

/**
 * Ücretsiz hesabın görünümü: kredi yüzdesi yerine günlük mesaj sayacı, yenilenme gece yarısı. 11 Kasım 2026
 * akşamına kadar haftalık ders sayacıydı; ücretsiz hesap artık tek ders (sayaç yok).
 */
function freeView(meters: FreeMeterView[]): Pick<StudentAccountContext, "freeMeters" | "usedPercent" | "resetsAtLabel" | "resetsAtIso"> {
  const chat = meters.find((item) => item.meter === "chat");
  const resetsAt = chat ? new Date(chat.resetsAtIso) : new Date();
  return {
    freeMeters: meters,
    usedPercent: chat ? Math.round((chat.used / Math.max(1, chat.limit)) * 100) : 0,
    resetsAtLabel: formatResetAt(resetsAt),
    resetsAtIso: resetsAt.toISOString(),
  };
}

export type AccountWalletRow = {
  balance?: number | null;
  free_allowance_remaining?: number | null;
  period_allowance?: number | null;
  period_ends_at?: string | null;
  period_kind?: string | null;
  /** Merkezi Kredi havuzları (göç 20261203130000 ile oturum bağlamına girer). */
  period_credits?: number | null;
  period_credits_total?: number | null;
  period_expires_at?: string | null;
  bonus_topup_credits?: number | null;
} | null;

/**
 * Ham satırlardan hesap bağlamı (Faz 2): tek bağlam RPC'si (`get_session_user_context`) ile ayrı okumalar aynı
 * kuraldan geçer. Saf; ağ çağrısı yok.
 */
export function buildStudentAccountContext(input: {
  wallet: AccountWalletRow;
  entitlements: UserEntitlements;
  isAdmin: boolean;
  /** Ücretsiz sayaçlar; abone ve yöneticide null. */
  meters: FreeMeterView[] | null;
}): StudentAccountContext {
  const { wallet, entitlements, isAdmin, meters } = input;
  const subscriptionBadge = entitlements.badge;
  const isPremium = entitlements.isPremium;
  const balance = wallet?.balance ?? 0;
  const freeAllowanceRemaining = wallet?.free_allowance_remaining ?? 0;
  const quota = quotaView(
    wallet as Parameters<typeof quotaView>[0],
    isPremium,
    new Date(),
    entitlements.monthlyAllowance ?? undefined,
    entitlements.subscriptionPeriodEnd,
  );
  return {
    audience: entitlements.audience,
    balance,
    freeAllowanceRemaining,
    isPremium,
    showsUpgradeChrome: !isAdmin && entitlements.showsUpgradeChrome,
    subscriptionBadge,
    subscriptionAllowance: entitlements.monthlyAllowance,
    subscriptionPeriodEnd: entitlements.subscriptionPeriodEnd,
    planSlug: entitlements.planSlug ?? null,
    canSpend: isAdmin || balance > 0 || freeAllowanceRemaining > 0,
    isAdmin,
    adminPanel: isAdmin,
    resetsAtLabel: formatResetAt(quota.resetsAt),
    resetsAtIso: quota.resetsAt.toISOString(),
    periodKind: quota.kind,
    usedPercent: quota.usedPercent,
    extraPercent: allowanceShare(balance, quota.allowance),
    ...(isPremium ? { quotaRemaining: quota.remaining, quotaAllowance: quota.allowance } : {}),
    ...(meters ? { ...freeView(meters), canSpend: true } : {}),
    ...creditsOf(wallet, isAdmin),
  };
}

/** Merkezi Kredi özeti; satır yeni sütunları taşımıyorsa alan hiç yazılmaz. */
function creditsOf(wallet: AccountWalletRow, isAdmin: boolean): { credits?: WalletSummary } {
  const credits = walletSummaryFromRow(wallet, { unlimited: isAdmin });
  return credits ? { credits } : {};
}

/** Yöneticinin "ücretsiz gibi gör" önizlemesindeki görünüm. */
export function buildPreviewAccountContext(preview: FreePreview, meters: FreeMeterView[]): StudentAccountContext {
  const quota = quotaView(previewWallet(preview), false);
  return {
    audience: "free",
    balance: 0,
    freeAllowanceRemaining: quota.remaining,
    isPremium: false,
    showsUpgradeChrome: true,
    subscriptionBadge: null,
    subscriptionAllowance: null,
    subscriptionPeriodEnd: null,
    // Sayaçlar SQL'de; kapı kalan hakkı ve yenilenme saatini buradan okur.
    canSpend: true,
    isAdmin: false,
    freePreview: true,
    adminPanel: true,
    periodKind: quota.kind,
    extraPercent: null,
    ...freeView(meters),
  };
}

/**
 * Önbelleksiz, doğrudan okuma (oturum bağlamı RPC'si yokken ya da sunucu işinde). Sayfalar ve API'ler
 * `getStudentAccountContext` kullanır: istek içinde tek okuma + 45 sn paylaşımlı önbellek.
 */
export async function loadStudentAccountContextDirect(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ account: StudentAccountContext; entitlements: UserEntitlements; isAdmin: boolean }> {
  const [{ data: wallet }, entitlements, isAdmin] = await Promise.all([
    supabase
      .from("credit_wallets")
      .select(
        "balance, free_allowance_remaining, period_allowance, period_ends_at, period_kind",
      )
      .eq("user_id", userId)
      .maybeSingle(),
    getUserEntitlements(supabase, userId),
    isAdminUser(supabase, userId),
  ]);

  // Önizleme tablosu yalnız sunucu anahtarıyla okunur.
  const preview = isAdmin ? await freePreview(createServiceClient(), userId).catch(() => null) : null;
  if (preview) {
    const meters = await loadFreeMeters(createServiceClient(), userId);
    return { account: buildPreviewAccountContext(preview, meters), entitlements, isAdmin };
  }

  const meters = !entitlements.isPremium && !isAdmin ? await loadFreeMeters(createServiceClient(), userId) : null;
  return {
    account: buildStudentAccountContext({ wallet: wallet as AccountWalletRow, entitlements, isAdmin, meters }),
    entitlements,
    isAdmin,
  };
}

/**
 * Hesap bağlamı (abonelik + kredi özeti + ücretsiz sayaçlar). Faz 2: istek boyunca bir kez okunur (`React.cache`)
 * ve 45 sn paylaşımlı önbellekte durur (`getSessionUserContext`). Kredi düşümü, ödeme ve profil güncellemesi
 * önbelleği anında temizler. Harcama kararı bu değere dayanmaz; SQL kendi atomik denetimini yapar.
 */
export async function getStudentAccountContext(
  supabase: SupabaseClient,
  userId: string,
): Promise<StudentAccountContext> {
  return (await getSessionUserContext(userId, { client: supabase })).account;
}
