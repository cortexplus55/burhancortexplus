import type { SupabaseClient } from "@supabase/supabase-js";
import { hashConsentIp } from "@/lib/legal/record-consent";
import { SAFETY_CONSENT_COPY, type SafetyConsentState } from "@/lib/legal/safety-consent-copy";

export { SAFETY_CONSENT_COPY, type SafetyConsentState };

/*
  Güvenlik kaydı için açık rıza (17 Aralık 2026, Burhan'ın isteği: "onay alınması gereken her şeyin onayı alınsın").

  Öğrencinin mesajları içerik denetiminden geçer; kendine zarar verme ya da hayati tehlike işareti görülürse yardım hattı
  bilgisi gösterilir (anlık; mesajın kendisi bu amaçla ayrıca saklanmaz). Önceden bu işaretin görüldüğü bilgisi kişiye
  bağlı olarak `abuse_events`'e yazılıyor ve 180 gün tutuluyordu. Bu bilgi sağlık verisi sayılabildiği için (KVKK m.6)
  kayıt artık YALNIZ ayrı ve isteğe bağlı açık rızayla yazılır ve 24 saat sonra kullanılmaz, en geç 2 gün içinde silinir.
  Açık rıza yoksa ya da okunamazsa kayıt yazılmaz (bilinmiyor = kişinin verisini korumak). Yardım hattı herkese aynen
  gösterilir. Rıza hizmetin koşulu değildir; Ayarlar'dan istendiği an verilir ya da geri alınır, geri alınınca var olan
  kayıtlar hemen silinir.

  Göç gerekmez: `consent_records.consent_type` serbest metin. Kanıt: sürüm, zaman, IP özeti, verilen karar ve metin.
*/

export const SAFETY_CONSENT_TYPE = "acik_riza_guvenlik";
export const SAFETY_CONSENT_VERSION = "2026-12-17";
export const SAFETY_RECORD_HOURS = 24;
/** Ayrı kapsamla tutulan destek kaydı (`chat-safety-context.ts` ile aynı değer; döngü olmasın diye burada da). */
const SUPPORT_SCOPE = "chat-support";


/** Bu kötüye kullanım kaydı bir kendine zarar verme işaretini mi taşıyor (yalnız açık rızayla yazılır). */
export function isSafetySignal(params: { signal: string; scope?: string | null; metadata?: Record<string, unknown> | null }): boolean {
  if (params.signal !== "moderation") return false;
  return params.scope === SUPPORT_SCOPE || params.metadata?.outcome === "support";
}

/** En son karar. Kayıt yoksa "unknown"; okunamazsa null. */
export async function loadSafetyConsent(service: SupabaseClient, userId: string): Promise<SafetyConsentState | null> {
  try {
    const { data, error } = await service
      .from("consent_records")
      .select("evidence, accepted_at")
      .eq("user_id", userId)
      .eq("consent_type", SAFETY_CONSENT_TYPE)
      .order("accepted_at", { ascending: false })
      .limit(1);
    if (error) return null;
    const row = (data ?? [])[0] as { evidence?: { granted?: unknown } | null } | undefined;
    if (!row) return "unknown";
    return row.evidence?.granted === true ? "granted" : "refused";
  } catch {
    return null;
  }
}

/** Kararı kaydeder. Geri alınınca var olan işaret kayıtları silinir. */
export async function recordSafetyConsent(
  service: SupabaseClient,
  input: { userId: string; granted: boolean; ip: string | null; at?: string },
): Promise<boolean> {
  try {
    const { error } = await service.from("consent_records").insert({
      user_id: input.userId,
      consent_type: SAFETY_CONSENT_TYPE,
      version: SAFETY_CONSENT_VERSION,
      accepted_at: input.at ?? new Date().toISOString(),
      ip_hash: hashConsentIp(input.ip, input.userId),
      evidence: { granted: input.granted, text: SAFETY_CONSENT_COPY.text },
    });
    if (error) return false;
    if (!input.granted) await forgetSafetySignals(service, input.userId);
    return true;
  } catch {
    return false;
  }
}

const SAFETY_FILTER = `scope.eq.${SUPPORT_SCOPE},metadata->>outcome.eq.support`;

/** Öğrencinin bütün işaret kayıtları (açık rıza geri alınınca). */
export async function forgetSafetySignals(service: SupabaseClient, userId: string): Promise<void> {
  try {
    await service.from("abuse_events").delete().eq("user_id", userId).eq("signal", "moderation").or(SAFETY_FILTER);
  } catch {
    /* bir sonraki günlük turda süresi dolanlar zaten silinir */
  }
}

/**
 * Günlük bakım (yeni cron yok): 24 saati geçen işaret kayıtları ve 2 yılı geçen, hesapla bağı kalmamış cihaz özetleri
 * silinir. Bayraktan bağımsız: kişisel verinin en aza indirilmesi bir özellik değildir. Tablo yoksa susar.
 */
export const DEVICE_HASH_RETENTION_DAYS = 730;
export async function sweepSensitiveRecords(
  service: SupabaseClient,
  now: Date = new Date(),
): Promise<{ safety: number | "error"; devices: number | "error" }> {
  const safetyCutoff = new Date(now.getTime() - SAFETY_RECORD_HOURS * 3_600_000).toISOString();
  const deviceCutoff = new Date(now.getTime() - DEVICE_HASH_RETENTION_DAYS * 86_400_000).toISOString();
  let safety: number | "error" = "error";
  let devices: number | "error" = "error";
  try {
    const { count, error } = await service
      .from("abuse_events")
      .delete({ count: "exact" })
      .eq("signal", "moderation")
      .or(SAFETY_FILTER)
      .lt("created_at", safetyCutoff);
    safety = error ? "error" : (count ?? 0);
  } catch {
    safety = "error";
  }
  try {
    const { count, error } = await service
      .from("device_rewards")
      .delete({ count: "exact" })
      .is("user_id", null)
      .lt("created_at", deviceCutoff);
    devices = error ? "error" : (count ?? 0);
  } catch {
    devices = "error";
  }
  return { safety, devices };
}
