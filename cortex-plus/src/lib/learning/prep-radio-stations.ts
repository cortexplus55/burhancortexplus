import "server-only";
import type { createServiceClient } from "@/lib/supabase/server";
import { NOT_STUDIO_EXAM_FILTER } from "@/lib/learning/studio-exam";
import { loadPrepRadio } from "@/lib/learning/prep-radio-server";
import type { RadioItem } from "@/lib/learning/prep-radio";

/**
 * Sınav Radyosu sayfası (`/sinav-radyosu`, 30 Kasım 2026): öğrencinin sesi hazır bölümü olan hazırlıkları, en son
 * çalışılan önce. Radyo önce yalnız hazırlık sayfasının "Araçlar" penceresindeydi; canlı testte kimse bulamadı.
 *
 * Her okuma öğrencinin kimliğiyle süzülür (hazırlık, bölüm, çalışma kaydı); konular yalnız bu hazırlıklarınki.
 * Çalma listesi hazırlık sayfasıyla aynı işlevden (`loadPrepRadio`): yalnız sesi tamamen önbellekte olan bölümler,
 * konu sırasıyla. Hiçbir şey üretilmez, kredi düşmez. Okuma düşerse boş liste (sayfa boş durumu gösterir).
 */

type Service = ReturnType<typeof createServiceClient>;

/** Taranan en yeni hazırlık sayısı. */
export const RADIO_STATION_PREP_LIMIT = 40;
/** Çalma listesi okunan en çok hazırlık (her biri bir bölüm sorgusu ve bir önbellek okuması). */
export const RADIO_STATION_MAX = 12;

export type RadioStation = {
  prepId: string;
  title: string;
  items: RadioItem[];
  /** En son çalışma (yol adımı kaydı); hiç çalışılmadıysa null. */
  lastStudiedAt: string | null;
};

type PrepRow = { id: string; title: string | null; exam_type: string | null; created_at: string | null };

function time(value: string | null | undefined): number {
  const at = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(at) ? at : 0;
}

export async function loadRadioStations(service: Service, userId: string): Promise<RadioStation[]> {
  try {
    const { data: prepData, error: prepError } = await service
      .from("exam_preps")
      .select("id, title, exam_type, created_at")
      .eq("user_id", userId)
      .or(NOT_STUDIO_EXAM_FILTER)
      .order("created_at", { ascending: false })
      .limit(RADIO_STATION_PREP_LIMIT);
    if (prepError || !prepData?.length) return [];
    const preps = prepData as PrepRow[];
    const prepIds = preps.map((prep) => prep.id);

    // Kayıtlı bölümü olan hazırlıklar (bölümün sesi sonra `loadPrepRadio`da denetlenir).
    const { data: podcastData } = await service
      .from("exam_prep_podcasts")
      .select("exam_prep_id")
      .eq("user_id", userId)
      .in("exam_prep_id", prepIds)
      .limit(1000);
    const withPodcast = new Set((podcastData ?? []).map((row) => String((row as { exam_prep_id: string }).exam_prep_id)));
    const candidates = preps.filter((prep) => withPodcast.has(prep.id));
    if (!candidates.length) return [];
    const candidateIds = candidates.map((prep) => prep.id);

    const [attemptRead, topicRead, nodeRead] = await Promise.all([
      service
        .from("exam_prep_node_attempts")
        .select("exam_prep_id, updated_at")
        .eq("user_id", userId)
        .in("exam_prep_id", candidateIds)
        .order("updated_at", { ascending: false })
        .limit(500),
      service
        .from("exam_prep_topics")
        .select("exam_prep_id, label, sort_order")
        .in("exam_prep_id", candidateIds)
        .order("sort_order", { ascending: true }),
      service
        .from("exam_prep_nodes")
        .select("exam_prep_id, sort_order, topic_title:session_meta->>topicTitle")
        .in("exam_prep_id", candidateIds)
        .order("sort_order", { ascending: true }),
    ]);

    const lastStudied = new Map<string, string>();
    for (const row of (attemptRead.data ?? []) as { exam_prep_id: string; updated_at: string | null }[]) {
      const id = String(row.exam_prep_id);
      if (row.updated_at && time(row.updated_at) > time(lastStudied.get(id))) lastStudied.set(id, row.updated_at);
    }
    // Hazırlık sayfasıyla aynı sıra: önce hazırlığın konuları, sonra yol adımlarının konu adları.
    const labels = new Map<string, string[]>();
    const push = (id: string, label: unknown) => {
      const text = typeof label === "string" ? label.trim() : "";
      if (!text) return;
      const list = labels.get(id) ?? [];
      list.push(text);
      labels.set(id, list);
    };
    for (const row of (topicRead.data ?? []) as { exam_prep_id: string; label: unknown }[]) push(String(row.exam_prep_id), row.label);
    for (const row of (nodeRead.data ?? []) as { exam_prep_id: string; topic_title: unknown }[]) push(String(row.exam_prep_id), row.topic_title);

    const ordered = [...candidates]
      .sort((a, b) => {
        const studied = time(lastStudied.get(b.id)) - time(lastStudied.get(a.id));
        return studied !== 0 ? studied : time(b.created_at) - time(a.created_at);
      })
      .slice(0, RADIO_STATION_MAX);

    const stations = await Promise.all(
      ordered.map(async (prep): Promise<RadioStation> => ({
        prepId: prep.id,
        title: (prep.title ?? "").trim() || (prep.exam_type ?? "").trim() || "Sınav hazırlığı",
        items: await loadPrepRadio(service, { prepId: prep.id, userId, topicLabels: labels.get(prep.id) ?? [] }),
        lastStudiedAt: lastStudied.get(prep.id) ?? null,
      })),
    );
    return stations.filter((station) => station.items.length > 0);
  } catch (caught) {
    console.warn("radio_stations_failed", { code: caught instanceof Error ? caught.message : "throw" });
    return [];
  }
}
