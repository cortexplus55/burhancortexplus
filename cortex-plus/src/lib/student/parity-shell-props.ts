import { draftScope } from "@/lib/student/draft-scope";
import { randomUUID } from "node:crypto";
import {
  parityShellName,
  parityUserInitial,
} from "@/components/parity/app-utils";
import { getSessionUserContext } from "@/lib/auth/session-context";
import { getUserStreakState } from "@/lib/streak/record-activity";
import { loadPromoCampaign } from "@/lib/student/promo-campaign";
import { loadRecentConversations } from "@/lib/student/recent-conversations";
import { emailUnverifiedFromMetadata } from "@/lib/auth/email-unverified-flag";
import { uploadRoot } from "@/lib/learning/local-practice/uploads";
import { teacherCharacter, teacherCharacterFromMetadata } from "@/lib/teacher/characters";
import { uiV2 } from "@/lib/ui-v2/flags";
import { createServiceClient } from "@/lib/supabase/server";
import { creditTariff } from "@/lib/credits/tariff";
import { freePlanActive } from "@/lib/credits/free-plan";
import type { UsageUi } from "@/components/entitlements/entitlement-ui";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * K2: tarife (K1) ve ücretsiz planın kilidi (K4) bu hesapta geçerli mi. Yalnız `ui.v2.kullanim` açıkken okunur; okuma
 * düşerse bugünkü tarife ve kilitsiz.
 */
async function loadUsageUi(userId: string, account: { isPremium?: boolean; isAdmin?: boolean } | null | undefined): Promise<UsageUi> {
  const service = createServiceClient();
  const [tariff, dailyOn] = await Promise.all([
    creditTariff(service, userId).catch(() => "v1" as const),
    freePlanActive(service, userId).catch(() => false),
  ]);
  return { tariff, planLocks: dailyOn && !account?.isPremium && !account?.isAdmin };
}

export async function loadParityShellProps(
  supabase: SupabaseClient,
  userId: string,
  email?: string | null,
) {
  // Faz 2 (madde 2): profil, plan ve kredi özeti oturum bağlamından (istek içinde tek okuma, 45 sn önbellek); seri,
  // kampanya ve son sohbetler aynı turda. Eskiden profil ve sohbet listesi ayrı, sohbet listesi de en sonda sıralı
  // okunuyordu.
  const [context, streakState, promo, recentConversations, { data: sessionData }, planV2, usageV2, calm, titanyum] = await Promise.all([
    getSessionUserContext(userId, { client: supabase }),
    getUserStreakState(supabase, userId),
    loadPromoCampaign(supabase),
    loadRecentConversations(supabase, userId),
    // Oturum belirteci çerezden okunur (ağ isteği yok).
    supabase.auth.getSession().catch(() => ({ data: { session: null } })),
    // P8 (17 Aralık 2026): plan kimliği yeni adlarla (Go, Pro, Elite) ve üst çubuk; bayrak kapalıyken bugünkü gibi.
    uiV2("plan", userId),
    // K2 (17 Aralık 2026): kullanım ekranı, kilit rozetleri, sade yükseltme penceresi, kredi etiketleri.
    uiV2("kullanim", userId),
    // P12 (17 Aralık 2026): düşük güçlü telefon için sonsuz süs animasyonu ve bulanıklık yok.
    uiV2("sakin", userId),
    // Titanyum ana düğme (18 Aralık 2026): ekranın ana düğmesi fırçalanmış titanyum (web).
    uiV2("titanyum", userId),
  ]);
  const profile = context.profile;
  const account = context.account;

  // E-posta şeridi ilk çizimde gelsin (Paket J takip #3): oturum belirtecindeki bayrak (ağ isteği yok).
  // Kurucu görmez; Google ve doğrulanmış hesapta bayrak zaten yok.
  // 10 Kasım 2026: belirteç bayrağı doğrulamadan sonra bir saate kadar bayat kalır; yalnız ona bakan sayfalar
  // (bu yükleyiciyi kullanan hepsi) doğrulanmış öğrenciye şeridi yeniden çiziyordu. Bayrak belirteçte varsa
  // (az sayıda hesap) taze kullanıcıyla teyit edilir; okuma düşerse belirtecin dediği geçerli.
  let emailUnverified = !account?.isAdmin && emailUnverifiedFromMetadata(sessionData?.session?.user?.app_metadata);
  if (emailUnverified) {
    const fresh = await supabase.auth.getUser().catch(() => null);
    if (fresh?.data?.user) emailUnverified = emailUnverifiedFromMetadata(fresh.data.user.app_metadata);
  }

  const avatar = profile?.avatar_url as string | null | undefined;

  return {
    // Her sunucu çizimi kendi kimliğiyle (4 Aralık 2026): önbellekten yeniden gösterilirse kabuk arkada tazeler.
    renderId: randomUUID(),
    userInitial: parityUserInitial(profile?.full_name, email),
    userName: parityShellName(profile?.full_name, email),
    avatarEmoji: avatar && !avatar.startsWith("http") ? avatar : null,
    streak: streakState.streak,
    streakFreeze: {
      remaining: streakState.remaining,
      protected: streakState.protected,
      used: streakState.used,
    },
    account: { ...account, draftScope: draftScope(userId) },
    emailUnverified,
    promo,
    recentConversations,
    // Soru çubuğunun öğretmen adı (11 Aralık 2026): oturum belirtecindeki seçim (ağ isteği yok).
    generalUpload: !!uploadRoot(),
    teacherCharacterName: teacherCharacter(teacherCharacterFromMetadata(sessionData?.session?.user?.user_metadata)).name,
    planV2,
    usage: usageV2 ? await loadUsageUi(userId, account) : null,
    calm,
    titanyum,
  };
}
