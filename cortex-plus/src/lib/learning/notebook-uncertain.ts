import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFeatureEnabled, SPACED_REVIEW_FLAG } from "@/lib/admin/feature-flags";
import { istanbulDay } from "@/lib/istanbul-day";
import { isUsableExamQuestion } from "./mock-exam/single-key";

export type UncertainGroup = { label: string; prepId: string; count: number; due: boolean; firstDay: string };

/** Kararsız doğrular yanlış sayılmaz. Yalnız etkin tekrarın tarihi ve konusu tarayıcıya gider. */
export async function loadUncertainGroups(service: SupabaseClient, userId: string): Promise<UncertainGroup[]> {
  if (!(await isFeatureEnabled(service, SPACED_REVIEW_FLAG))) return [];
  const groups = new Map<string, UncertainGroup>();
  const today = istanbulDay();
  // Kimlik imleci, aynı güne yüzlerce tekrar düşse de sonraki konuları atlamaz.
  let cursor: string | undefined;
  const page = 80;
  for (;;) {
    const query = service.from("exam_prep_review_items")
      .select("id, topic_label, exam_prep_id, source_ref, due_on")
      .eq("user_id", userId).eq("status", "active").eq("reason", "exam_point")
      .like("source_ref", "uncertain:%").order("id").limit(page);
    const { data, error } = await (cursor ? query.gt("id", cursor) : query);
    if (error) return [];
    if (!data?.length) break;
    await collectGroups(service, userId, data, groups, today);
    const next = data.at(-1)?.id;
    if (data.length < page || !next || next === cursor) break;
    cursor = next;
  }
  return [...groups.values()].sort((a,b) => a.firstDay.localeCompare(b.firstDay));
}

async function collectGroups(service: SupabaseClient, userId: string, data: {
  topic_label: string | null; exam_prep_id: string; source_ref: string; due_on: string;
}[], groups: Map<string, UncertainGroup>, today: string) {
  // İlk kontrolün ardından anahtar iptal edilmiş veya öğrenci itiraz etmiş olabilir.
  const mockId = (ref: string) => ref.startsWith("uncertain:mock:") ? ref.split(":")[3] : undefined;
  const ids = data.map(row => mockId(row.source_ref)).filter((id): id is string => Boolean(id));
  const usable = new Set<string>();
  if (ids.length) {
    const [questions, reports] = await Promise.all([
      service.from("practice_exam_questions")
        .select("id, question_type, options, correct_answer, correct_answers, practice_exams!inner(user_id)")
        .eq("practice_exams.user_id", userId).in("id", ids),
      service.from("question_reports").select("question_ref")
        .eq("user_id", userId).eq("source", "mock").eq("verdict", "pending").in("question_ref", ids),
    ]);
    if (!questions.error && !reports.error && questions.data && reports.data) {
      const pending = new Set(reports.data.map(row => row.question_ref));
      for (const question of questions.data) {
        if (!pending.has(question.id) && isUsableExamQuestion(question)) usable.add(question.id);
      }
    }
  }

  for (const row of data) {
    const label = row.topic_label?.trim();
    const prepId = row.exam_prep_id;
    if (!label || !prepId || !row.source_ref.startsWith("uncertain:")) continue;
    if (row.source_ref.startsWith("uncertain:mock:") && !usable.has(mockId(row.source_ref) ?? "")) continue;
    const key = `${prepId}:${label.toLocaleLowerCase("tr-TR")}`;
    const group = groups.get(key);
    if (group) {
      group.count += 1;
      if (row.due_on < group.firstDay) {
        group.firstDay = row.due_on;
        group.due = row.due_on <= today;
      }
    } else groups.set(key, { label, prepId, count: 1, due: row.due_on <= today, firstDay: row.due_on });
  }
}
