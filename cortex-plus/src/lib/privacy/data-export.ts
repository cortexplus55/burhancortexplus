import "server-only";
import { localDatabase } from "@/lib/learning/local-practice/gate";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
  Verilerimi indir (G7, 17 Aralık 2026; KVKK m.11 bilgi talep etme hakkı). Öğrencinin kendi kişisel verisi tek JSON
  dosyasında: profil, kredi cüzdanı ve hareketleri, ödemeler, hazırlıklar ve konuları, dersler, etkinlik kayıtları,
  Hazırlık Motoru tabloları, sohbetler, yanlışlar defteri, onaylar ve tercihler. Yüklenen dosyaların kendisi değil,
  kayıtları (adı, sayfa sayısı, tarihi). Dahili alanlar (özet, IP, belirteç, cihaz izi, depolama yolu) çıkarılır.
  Tablo canlıda yoksa ya da okunamazsa o bölüm "okunamadı" yazar; dosya yine iner.
*/

const ROW_LIMIT = 2_000;

/** Sütun adında bunlar geçen alanlar dosyaya yazılmaz. */
const INTERNAL_FIELD = /(hash|token|secret|password|ip_|_ip\b|^ip$|storage_path|device|signature|payload_raw)/i;

type Source = { table: string; key: "user_id" | "id" | "prep" | "conversation" };

/** Bölüm adı → tablo. Sıra dosyadaki sıradır. */
export const DATA_EXPORT_SOURCES: Record<string, Source> = {
  profil: { table: "profiles", key: "id" },
  krediCuzdani: { table: "credit_wallets", key: "user_id" },
  krediHareketleri: { table: "credit_ledger", key: "user_id" },
  abonelikler: { table: "subscriptions", key: "user_id" },
  odemeler: { table: "payments", key: "user_id" },
  hazirliklar: { table: "exam_preps", key: "user_id" },
  hazirlikKonulari: { table: "exam_prep_topics", key: "prep" },
  dersler: { table: "exam_prep_lessons", key: "user_id" },
  etkinlikKayitlari: { table: "exam_prep_node_attempts", key: "user_id" },
  dersUygulamalari: { table: "lesson_practice_turns", key: "user_id" },
  dersOmurgasi: { table: "prep_lesson_spine", key: "user_id" },
  ogretimHafizasi: { table: "prep_teaching_memory", key: "user_id" },
  belgeler: { table: "documents", key: "user_id" },
  sohbetler: { table: "conversations", key: "user_id" },
  sohbetMesajlari: { table: "messages", key: "user_id" },
  yanlislarDefteri: { table: "mistake_entries", key: "user_id" },
  tekrarDestesi: { table: "general_review_cards", key: "user_id" },
  yildizlar: { table: "star_events", key: "user_id" },
  ogretmenNotlari: { table: "tutor_memory_notes", key: "user_id" },
  bildirimler: { table: "in_app_notifications", key: "user_id" },
  onaylar: { table: "consent_records", key: "user_id" },
};

export function stripInternalFields(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) if (!INTERNAL_FIELD.test(key)) out[key] = value;
  return out;
}

export type DataExport = {
  olusturulma: string;
  aciklama: string;
  bolumler: Record<string, Record<string, unknown>[] | { okunamadi: true }>;
};

export async function buildDataExport(service: SupabaseClient, userId: string, now: Date = new Date()): Promise<DataExport> {
  const { data: preps } = await service.from("exam_preps").select("id").eq("user_id", userId).limit(500);
  const prepIds = ((preps ?? []) as { id: string }[]).map((row) => row.id);
  const bolumler: DataExport["bolumler"] = {};
  for (const [name, source] of Object.entries(DATA_EXPORT_SOURCES)) {
    try {
      const practice = source.table === "lesson_practice_turns";
      if (practice && !localDatabase()) continue;
      const table = service.from(source.table);
      let query = (practice
        ? table.select("exam_prep_id,topic_id,concept_id,phase,answer_kind,correct,occurred_at,due_at")
        : table.select("*")).limit(ROW_LIMIT);
      if (source.key === "prep") {
        if (!prepIds.length) {
          bolumler[name] = [];
          continue;
        }
        query = query.in("exam_prep_id", prepIds);
      } else {
        query = query.eq(source.key, userId);
      }
      const { data, error } = await query;
      bolumler[name] = error ? { okunamadi: true } : ((data ?? []) as Record<string, unknown>[]).map(stripInternalFields);
    } catch {
      bolumler[name] = { okunamadi: true };
    }
  }
  return {
    olusturulma: now.toISOString(),
    aciklama:
      "Cortex Plus hesabındaki kişisel verilerin. Yüklediğin dosyaların kendisi değil kayıtları yer alır; dahili güvenlik alanları çıkarılmıştır. Her bölümde en çok 2.000 satır.",
    bolumler,
  };
}
