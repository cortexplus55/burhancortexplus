import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { spendBreakerState } from "@/lib/billing/spend-breaker";
import { heavyAiProtectionActive } from "@/lib/founder-cockpit/breaker";
import {
  VOICE_GIFT_DEFAULT_CAP,
  VOICE_GIFT_FLAG,
  resolveVoiceGiftCap,
  type VoiceGiftStatus,
} from "@/lib/tutor/realtime/voice-gift-rules";

/*
  Canlı sesli öğretmenin "İlk 2 dakika hediye"si (11 Aralık 2026, T-3). Kural tek yerde, SQL'de
  (`20261211130000_voice_gift.sql`): doğrulanmış hesap başına bir kez, aynı posta kutusu (`normalize_email`) ikinci kez
  alamaz, Türkiye gününde küresel tavan. Bu dosya yalnız çağırır ve kapıları ekler:

  - Özellik anahtarı `voice_gift` kapalıysa hediye yok. Tavan anahtarın `metadata.daily_cap`'inden (varsayılan 200;
    kokpitten ayarlanır).
  - Harcama sigortası (`spend-breaker`) ya da kurucunun koruma modu açıkken hediye yok.
  - Göç uygulanmadıysa ya da okuma düşerse "unknown": hediye verilmez, kredili yol bugünkü gibi (kod göçsüz düşmez).

  Hak, bağlantı kurulunca (/connected) alınır: oturum açılıp bağlanamayan öğrencinin hakkı hiç düşmez. Bağlantıdan sonra
  ilk 5 sn'de teknik hatayla biten görüşmede hak geri verilir (`releaseVoiceGift`). Alınan hak `ai_usage_events`'e
  `REALTIME_VOICE_TRIAL` satırı olarak da yazılır (0 jeton, 0 $): kokpitin "hediyeyi kullanan" sayısı oradan okunur.
*/

type GiftSetting = { enabled: boolean; cap: number };

/** Anahtar ve tavan. Satır yoksa (göç uygulanmadı) hediye kapalı sayılır. */
export async function readVoiceGiftSetting(service: SupabaseClient): Promise<GiftSetting> {
  try {
    const { data, error } = await service
      .from("feature_flags")
      .select("enabled, metadata")
      .eq("key", VOICE_GIFT_FLAG)
      .maybeSingle();
    if (error || !data) return { enabled: false, cap: VOICE_GIFT_DEFAULT_CAP };
    const row = data as { enabled?: unknown; metadata?: unknown };
    return { enabled: row.enabled === true, cap: resolveVoiceGiftCap(row.metadata) };
  } catch {
    return { enabled: false, cap: VOICE_GIFT_DEFAULT_CAP };
  }
}

/** Sigorta ya da koruma modu açık mı. Okunamazsa kapalı sayılır (öbür kapılar SQL'de). */
async function protectionOn(service: SupabaseClient): Promise<boolean> {
  const [tripped, protection] = await Promise.all([
    spendBreakerState(service)
      .then((state) => state.tripped)
      .catch(() => false),
    heavyAiProtectionActive(service).catch(() => false),
  ]);
  return tripped || protection;
}

const SQL_STATUSES: ReadonlySet<string> = new Set(["eligible", "used", "alias_used", "unverified", "cap", "no_user", "claimed"]);

function sqlStatus(value: unknown): VoiceGiftStatus {
  const text = typeof value === "string" ? value : "";
  if (!SQL_STATUSES.has(text)) return "unknown";
  return text === "no_user" ? "unverified" : (text as VoiceGiftStatus);
}

/** Öğrencinin hediye durumu (yalnız okur). */
export async function voiceGiftStatus(service: SupabaseClient, userId: string): Promise<VoiceGiftStatus> {
  const setting = await readVoiceGiftSetting(service);
  if (!setting.enabled) return "off";
  if (await protectionOn(service)) return "protected";
  try {
    const { data, error } = await service.rpc("voice_gift_status", { p_user: userId, p_cap: setting.cap });
    if (error) return "unknown";
    return sqlStatus(data);
  } catch {
    return "unknown";
  }
}

/**
 * Hakkı alır (bağlantı anında, oturum kilidi altında). Aynı oturumla ikinci çağrı yeniden "claimed" döner (SQL satırı
 * bir kez yazılır). "claimed" dışındaki her sonuçta hediye yoktur.
 */
export async function claimVoiceGift(
  service: SupabaseClient,
  input: { userId: string; sessionId: string },
): Promise<VoiceGiftStatus> {
  const setting = await readVoiceGiftSetting(service);
  if (!setting.enabled) return "off";
  if (await protectionOn(service)) return "protected";
  let status: VoiceGiftStatus;
  try {
    const { data, error } = await service.rpc("claim_voice_gift", {
      p_user: input.userId,
      p_cap: setting.cap,
      p_session: input.sessionId,
    });
    status = error ? "unknown" : sqlStatus(data);
  } catch {
    status = "unknown";
  }
  if (status === "claimed") {
    // Kokpitin kanıtı; yazılamazsa hak yine geçerli (asıl kayıt voice_gift_claims).
    await service
      .from("ai_usage_events")
      .insert({
        user_id: input.userId,
        action_code: "REALTIME_VOICE_TRIAL",
        model: "voice-gift",
        tokens_in: 0,
        tokens_out: 0,
        cost_usd_estimate: 0,
      })
      .then(
        () => undefined,
        () => undefined,
      );
  }
  return status;
}

/** Hakkı geri verir (bağlantıdan sonraki ilk saniyelerde teknik kopma). Yalnız aynı oturumun aldığı hak. */
export async function releaseVoiceGift(
  service: SupabaseClient,
  input: { userId: string; sessionId: string },
): Promise<boolean> {
  try {
    const { data, error } = await service.rpc("release_voice_gift", { p_user: input.userId, p_session: input.sessionId });
    const released = !error && data === true;
    if (released) {
      // Kanıt satırı da gider (kokpit geri verilen hakkı "kullanan" saymasın). Öğrencinin başka hediyesi yok.
      await service
        .from("ai_usage_events")
        .delete()
        .eq("user_id", input.userId)
        .eq("action_code", "REALTIME_VOICE_TRIAL")
        .eq("model", "voice-gift")
        .then(
          () => undefined,
          () => undefined,
        );
    }
    return released;
  } catch {
    return false;
  }
}
