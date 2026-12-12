import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { openaiClient } from "@/lib/ai/openai-client";
import { contentModel } from "@/lib/ai/model-router";
import { reasoningEffortFor } from "@/lib/ai/model-params";
import { recordUsage } from "@/lib/credits/service";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { loadPrepDocumentIds, loadTeacherAnalysis } from "@/lib/documents/teacher-analysis-run";
import { mergeTeacherAnalyses } from "@/lib/learning/teacher-brain";
import { loadSourceRules } from "@/lib/learning/source-rules";
import { parseTopicSourceRefs } from "@/lib/learning/topic-source-refs";
import { parseModelJson } from "@/lib/learning/teaching-standards";
import { reportPrepError } from "@/lib/observability/prep-error";
import type { PrepJobRow } from "@/lib/learning/prep-jobs";
import {
  buildSpine,
  ownershipFromDefinitions,
  PREP_SPINE_SHADOW_FLAG,
  shortExcerpt,
  SPINE_EXCERPTS_PER_UNIT,
  SPINE_SYSTEM,
  spineUserPrompt,
  type SpineInput,
  type SpineUnitInput,
} from "@/lib/learning/spine/spine";

/**
 * Ders Omurgası işi (`spine_build`, Hazırlık Motoru Aşama 3, gölge mod). Konu haritası ve öğretmen analizi bittikten
 * sonra kuyruktan koşar; TEK küçük model çağrısı (geçersiz çıktıda bir kez daha), sonra kaydeder. Plan bundan
 * etkilenmez: başarısız omurga "failed" yazılır ve dersler bugünkü gibi üretilir. Öğrenciden kredi düşmez.
 */

/** Öğretmen analizi henüz hazır değilse iş bu kadar denemeye kadar bekletilir (kuyruk 30 sn / 2 dk / 10 dk). */
const ANALYSIS_WAIT_ATTEMPTS = 3;

type TopicRow = { id: string; label: string | null; subtopics: unknown; source_refs: unknown };

function missingTable(error: unknown): boolean {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  const message = String((error as { message?: unknown } | null)?.message ?? "");
  return code === "42P01" || code === "PGRST205" || /does not exist|could not find the table/i.test(message);
}

async function writeSpine(service: SupabaseClient, row: Record<string, unknown>): Promise<boolean> {
  const { error } = await service.from("prep_lesson_spine").upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "prep_id" });
  if (error && !missingTable(error)) reportPrepError(error, { step: "spine_build", code: "spine_write_failed", prepId: String(row.prep_id) }, PREP_SPINE_SHADOW_FLAG);
  return !error;
}

async function unitInputs(service: SupabaseClient, rows: TopicRow[]): Promise<SpineUnitInput[]> {
  const units: SpineUnitInput[] = [];
  for (const row of rows) {
    const refs = parseTopicSourceRefs(row.source_refs);
    const first = refs.find((ref) => ref.pages.length);
    const pages = first?.pages ?? [];
    let excerpts: string[] = [];
    if (first && pages.length) {
      const { data } = await service
        .from("document_pages")
        .select("page_number, text_content")
        .eq("document_id", first.documentId)
        .in("page_number", pages.slice(0, SPINE_EXCERPTS_PER_UNIT))
        .order("page_number");
      excerpts = ((data ?? []) as Array<{ text_content: string | null }>)
        .map((page) => shortExcerpt(page.text_content ?? ""))
        .filter((text) => text.length >= 20)
        .slice(0, SPINE_EXCERPTS_PER_UNIT);
    }
    units.push({
      unitKey: row.id,
      title: (row.label ?? "").trim() || "Ünite",
      subtopics: Array.isArray(row.subtopics) ? row.subtopics.filter((s): s is string => typeof s === "string") : [],
      pageRange: pages.length ? [Math.min(...pages), Math.max(...pages)] : null,
      excerpts,
    });
  }
  return units;
}

async function askModel(service: SupabaseClient, userId: string, input: SpineInput, freeTerms: string[]): Promise<unknown> {
  const model = contentModel();
  const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: 60_000, maxRetries: 1 });
  const response = await openai.chat.completions.create({
    model,
    ...reasoningEffortFor(model, "low"),
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SPINE_SYSTEM },
      { role: "user", content: spineUserPrompt(input, freeTerms) },
    ],
  });
  void recordUsage(service, {
    userId,
    actionCode: "PREP_SPINE",
    model,
    tokensIn: response.usage?.prompt_tokens ?? 0,
    tokensOut: response.usage?.completion_tokens ?? 0,
  }).catch(() => undefined);
  return parseModelJson(response.choices[0]?.message?.content ?? "");
}

export async function runSpineBuildJob(service: SupabaseClient, job: PrepJobRow): Promise<void> {
  if (!(await isFeatureEnabled(service, PREP_SPINE_SHADOW_FLAG, job.user_id))) return;
  const existing = await service.from("prep_lesson_spine").select("status").eq("prep_id", job.prep_id).maybeSingle();
  if (existing.error) {
    if (missingTable(existing.error)) return;
    throw new Error("spine_read_failed");
  }
  if ((existing.data as { status?: string } | null)?.status === "ready") return;
  if (!env.OPENAI_API_KEY) return;

  const topics = await service
    .from("exam_prep_topics")
    .select("id, label, subtopics, source_refs")
    .eq("exam_prep_id", job.prep_id)
    .order("sort_order");
  if (topics.error) throw new Error("topics_read_failed");
  const rows = (topics.data ?? []) as TopicRow[];
  if (!rows.length) {
    await writeSpine(service, { prep_id: job.prep_id, user_id: job.user_id, status: "failed", error: "no_units" });
    return;
  }

  const documentIds = await loadPrepDocumentIds(service, job.prep_id).catch(() => [] as string[]);
  const analyses = (await Promise.all(documentIds.map((id) => loadTeacherAnalysis(service, id)))).filter(
    (analysis): analysis is NonNullable<typeof analysis> => analysis != null,
  );
  // Analiz henüz yazılmadıysa (kurulumun arka planı sürüyor) iş yeniden denenir; yetişmezse analizsiz kurulur.
  if (documentIds.length && !analyses.length && job.attempts < ANALYSIS_WAIT_ATTEMPTS) throw new Error("analysis_pending");
  const merged = mergeTeacherAnalyses(analyses);

  const units = await unitInputs(service, rows);
  const input: SpineInput = {
    prepId: job.prep_id,
    units,
    objectives: merged?.objectives.map((objective) => objective.statement) ?? [],
    keyDefinitions: merged?.examFocus.keyDefinitions ?? [],
    misconceptions: merged?.misconceptions.map((item) => ({ mistake: item.mistake, correction: item.correction })) ?? [],
    sourceRules: await loadSourceRules(service, documentIds).catch(() => [] as string[]),
  };
  const { free } = ownershipFromDefinitions(units, input.keyDefinitions);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let raw: unknown = null;
    try {
      raw = await askModel(service, job.user_id, input, free);
    } catch (error) {
      if (attempt === 1) {
        reportPrepError(error, { step: "spine_build", code: "spine_model_failed", prepId: job.prep_id }, PREP_SPINE_SHADOW_FLAG);
      }
      continue;
    }
    const spine = buildSpine(input, raw);
    if (spine) {
      await writeSpine(service, { prep_id: job.prep_id, user_id: job.user_id, status: "ready", spine, error: null, version: spine.version });
      return;
    }
  }
  await writeSpine(service, { prep_id: job.prep_id, user_id: job.user_id, status: "failed", error: "invalid_spine" });
}
