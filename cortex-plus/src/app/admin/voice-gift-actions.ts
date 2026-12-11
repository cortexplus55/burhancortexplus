"use server";

import { revalidatePath } from "next/cache";
import { auditLog } from "@/lib/audit";
import { checkFounderActor } from "@/lib/auth/admin-actor";
import { createServiceClient } from "@/lib/supabase/server";
import { VOICE_GIFT_CAP_MAX, VOICE_GIFT_CAP_MIN, VOICE_GIFT_FLAG } from "@/lib/tutor/realtime/voice-gift-rules";

/*
  Canlı sesli öğretmenin "İlk 2 dakika hediye"sinin günlük tavanı (11 Aralık 2026, T-3): yalnız kurucu (PIN kapısıyla).
  Anahtarın açık/kapalı durumu Özellik Anahtarları'ndan; burada yalnız tavan. Kayıt denetime yazılır.
*/

type Fail = { ok: false; error: string };

export async function saveVoiceGiftCap(raw: unknown): Promise<{ ok: true; message: string } | Fail> {
  const actor = await checkFounderActor();
  if (!actor.ok) return actor;
  const cap = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(",", "."));
  if (!Number.isInteger(cap) || cap < VOICE_GIFT_CAP_MIN || cap > VOICE_GIFT_CAP_MAX) {
    return { ok: false, error: `Tavan ${VOICE_GIFT_CAP_MIN}–${VOICE_GIFT_CAP_MAX} arasında bir tam sayı olmalı.` };
  }
  const service = createServiceClient();
  const { data: row, error: readError } = await service
    .from("feature_flags")
    .select("metadata")
    .eq("key", VOICE_GIFT_FLAG)
    .maybeSingle();
  if (readError || !row) return { ok: false, error: "Hediye anahtarı okunamadı. Veritabanı değişikliği uygulanmamış olabilir." };
  const previous = (row.metadata ?? {}) as Record<string, unknown>;
  const { error } = await service
    .from("feature_flags")
    .update({ metadata: { ...previous, daily_cap: cap }, updated_at: new Date().toISOString() })
    .eq("key", VOICE_GIFT_FLAG);
  if (error) return { ok: false, error: "Tavan kaydedilemedi." };
  await auditLog(service, {
    actorId: actor.userId,
    action: "voice.gift_cap.saved",
    entityType: "feature_flag",
    entityId: VOICE_GIFT_FLAG,
    metadata: { dailyCap: cap, previous: previous.daily_cap ?? null },
  });
  revalidatePath("/admin");
  return { ok: true, message: `Günlük hediye tavanı kaydedildi: ${cap} görüşme. Hemen geçerli.` };
}
