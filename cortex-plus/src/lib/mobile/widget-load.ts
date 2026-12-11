import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { istanbulDay } from "@/lib/istanbul-day";
import { nextPrepStep, type PrepCardNode } from "@/lib/learning/prep-cards";
import { NOT_STUDIO_EXAM_FILTER } from "@/lib/learning/studio-exam";
import { liveStreak } from "@/lib/streak/record-activity";
import { STREAK_FREEZE_SOURCE } from "@/lib/streak/streak-freeze";
import { tidyTitleSpacing } from "@/lib/text/title-spacing";
import {
  pickWidgetPrep,
  WIDGET_PAYLOAD_VERSION,
  weekDotsFor,
  weekStartOf,
  type WidgetPayload,
  type WidgetPrepCandidate,
} from "@/lib/mobile/widget";

type NodeRow = {
  id: string;
  status: string | null;
  kind: string | null;
  title: string | null;
  sort_order: number | null;
  session_meta: unknown;
};

/**
 * Widget'ın verisi (L-6, 11 Aralık 2026). Öğrencinin kendi oturumuyla (satır güvenliği) ve her sorguda kendi
 * kimliğiyle; yalnız okur. Seri `liveStreak` ile okunur: dondurma hakkını harcayan yazım (`getUserStreakState`)
 * burada çağrılmaz. Bir okuma düşerse o parça boş kalır (widget yine çizilir).
 */
export async function loadWidgetPayload(
  supabase: SupabaseClient,
  userId: string,
  now = new Date(),
): Promise<WidgetPayload> {
  const today = istanbulDay(now);
  const weekStart = weekStartOf(today);

  const [lastStudied, preps, streak, activity] = await Promise.all([
    supabase
      .from("exam_prep_node_attempts")
      .select("exam_prep_id")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(
        (result) => (result.error || !result.data?.exam_prep_id ? null : String(result.data.exam_prep_id)),
        () => null,
      ),
    supabase
      .from("exam_preps")
      .select("id, title, exam_type, exam_date, created_at")
      .eq("user_id", userId)
      .neq("exam_type", "hedef")
      .or(NOT_STUDIO_EXAM_FILTER)
      .order("created_at", { ascending: false })
      .limit(30)
      .then(
        (result) => (result.error ? [] : ((result.data ?? []) as WidgetPrepCandidate[])),
        () => [] as WidgetPrepCandidate[],
      ),
    supabase
      .from("user_streaks")
      .select("current_streak, last_activity_date")
      .eq("user_id", userId)
      .maybeSingle()
      .then(
        (result) =>
          result.error
            ? null
            : ((result.data ?? null) as { current_streak?: number | null; last_activity_date?: string | null } | null),
        () => null,
      ),
    supabase
      .from("user_activity_days")
      .select("activity_date, source")
      .eq("user_id", userId)
      .gte("activity_date", weekStart)
      .lte("activity_date", today)
      .then(
        (result) => (result.error ? [] : ((result.data ?? []) as { activity_date: string; source: string | null }[])),
        () => [] as { activity_date: string; source: string | null }[],
      ),
  ]);

  const prep = pickWidgetPrep(preps, lastStudied, today);
  let nextStepTitle: string | null = null;
  let nextStepMeta: string | null = null;
  if (prep) {
    const nodes = await supabase
      .from("exam_prep_nodes")
      .select("id, status, kind, title, sort_order, session_meta")
      .eq("exam_prep_id", prep.id)
      .then(
        (result) => (result.error ? [] : ((result.data ?? []) as NodeRow[])),
        () => [] as NodeRow[],
      );
    const next = nextPrepStep(
      prep.id,
      nodes.map((row) => ({
        status: (row.status as PrepCardNode["status"]) ?? "locked",
        id: String(row.id),
        kind: row.kind,
        title: row.title,
        sortOrder: row.sort_order,
        sessionMeta: (row.session_meta as PrepCardNode["sessionMeta"]) ?? null,
      })),
    );
    if (next) {
      nextStepTitle = next.heading;
      nextStepMeta = `${next.kindLabel} · ${next.minutes} dk`;
    }
  }

  // Kalkanın doldurduğu gün çalışılmış gün değildir; nokta yalnız gerçek çalışmada dolar.
  const studied = activity.filter((row) => row.source !== STREAK_FREEZE_SOURCE).map((row) => row.activity_date);
  const lastActive = streak?.last_activity_date ? String(streak.last_activity_date).slice(0, 10) : null;

  return {
    v: WIDGET_PAYLOAD_VERSION,
    prepId: prep?.id ?? null,
    prepTitle: prep ? tidyTitleSpacing(String(prep.title ?? prep.exam_type ?? "")).trim() || null : null,
    examDate: prep?.exam_date ? String(prep.exam_date).slice(0, 10) : null,
    streak: liveStreak(streak, now),
    lastActiveDay: lastActive,
    nextStepTitle,
    nextStepMeta,
    weekDots: weekDotsFor(studied, today),
    weekStart,
  };
}
