import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { nextPrepStep, type PrepCardNode } from "@/lib/learning/prep-cards";
import type { ClassEve } from "@/lib/notifications/local-reminders";
import { matchSchedulePrep, type ScheduleEntry, type SchedulePrep } from "@/lib/schedule/weekly-schedule";

/*
  Ders programı → akşam hatırlatmaları (11 Aralık 2026, L-5). Her ders adı bitmemiş yolu olan hazırlıklarla eşlenir
  (`matchSchedulePrep`); eşleşen hazırlığın sıradaki adımı (yol sırasıyla ilk geçilmemiş adım) hatırlatmanın yoludur.
  Eşleşme yoksa o ders için hatırlatma yok. Tek ek sorgu: eşleşen hazırlıkların adımları (en çok 5 hazırlık).
*/

const MAX_MATCHED_PREPS = 5;

export async function loadClassEves(
  service: SupabaseClient,
  entries: readonly ScheduleEntry[],
  preps: readonly SchedulePrep[],
  unfinished: ReadonlySet<string>,
): Promise<ClassEve[]> {
  if (!entries.length) return [];
  const live = preps.filter((prep) => unfinished.has(prep.id));
  if (!live.length) return [];
  const bySubject = new Map<string, SchedulePrep | null>();
  for (const entry of entries) {
    if (!bySubject.has(entry.subject)) bySubject.set(entry.subject, matchSchedulePrep(entry.subject, live));
  }
  const matched = [...new Set([...bySubject.values()].filter((prep): prep is SchedulePrep => Boolean(prep)).map((prep) => prep.id))].slice(
    0,
    MAX_MATCHED_PREPS,
  );
  if (!matched.length) return [];

  const paths = new Map<string, string>();
  try {
    const { data } = await service
      .from("exam_prep_nodes")
      .select("id, exam_prep_id, status, kind, title, sort_order")
      .in("exam_prep_id", matched);
    const rows = (data ?? []) as { id: string; exam_prep_id: string; status: PrepCardNode["status"]; kind: string | null; title: string | null; sort_order: number | null }[];
    for (const prepId of matched) {
      const nodes: PrepCardNode[] = rows
        .filter((row) => row.exam_prep_id === prepId)
        .map((row) => ({ id: row.id, status: row.status, kind: row.kind, title: row.title, sortOrder: row.sort_order }));
      const next = nextPrepStep(prepId, nodes);
      if (next?.href) paths.set(prepId, next.href);
    }
  } catch {
    // Adımlar okunamazsa hatırlatma hazırlık sayfasına gider (orada "Devam et" sıradaki adımı açar).
  }

  const eves: ClassEve[] = [];
  for (const entry of entries) {
    const prep = bySubject.get(entry.subject);
    if (!prep || !matched.includes(prep.id)) continue;
    eves.push({
      day: entry.day,
      start: entry.start,
      subject: entry.subject,
      prepId: prep.id,
      prepTitle: prep.title,
      examDate: prep.exam_date,
      path: paths.get(prep.id) ?? `/deneme-sinavlari/${prep.id}`,
    });
  }
  return eves;
}
