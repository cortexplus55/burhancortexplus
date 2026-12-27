import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isFeatureEnabled, SPACED_REVIEW_FLAG } from "@/lib/admin/feature-flags";
import { confidenceSource, differentPoolReview } from "@/lib/learning/uncertain-review";
import { reviewDueOn, sm2FromStep, withSm2 } from "@/lib/learning/review-items";
import { istanbulDay } from "@/lib/istanbul-day";

const schema = z.object({ prepId:z.string().uuid(), attemptId:z.string().uuid(), sectionIndex:z.number().int().min(0).max(999) }).strict();

/** Öğrencinin tereddüt işareti. Puan, yıldız, kredi veya yanlış sayısına yazmaz. */
export async function POST(request: Request) {
  const guard = await withUser(request, {scope:"lesson-uncertain",limit:30});
  if (!guard.ok) return guard.response;
  const {service, userId} = guard.ctx;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400,"invalid_input");
  if (!(await isFeatureEnabled(service, SPACED_REVIEW_FLAG))) return errorResponse(409,"review_disabled");
  const {prepId, attemptId, sectionIndex} = parsed.data;
  const [{data:prep}, {data:attempt}] = await Promise.all([
    service.from("exam_preps").select("id, exam_date, learning_preferences")
      .eq("id",prepId).eq("user_id",userId).maybeSingle(),
    service.from("exam_prep_node_attempts").select("node_id, payload, answers")
      .eq("id",attemptId).eq("exam_prep_id",prepId).eq("user_id",userId).eq("status","completed").maybeSingle(),
  ]);
  if (!prep || !attempt) return errorResponse(404,"not_found");
  const source = confidenceSource(attempt.payload, attempt.answers, sectionIndex);
  if (!source) return errorResponse(400,"invalid_input");
  const due = reviewDueOn({today:istanbulDay(),step:0,examDate:prep.exam_date});
  if (!due) return errorResponse(409,"exam_over");
  const {data:node} = await service.from("exam_prep_nodes").select("session_meta")
    .eq("id",attempt.node_id).eq("exam_prep_id",prepId).eq("kind","lesson").maybeSingle();
  if (!node) return errorResponse(404,"not_found");
  const topic = typeof node.session_meta?.topicTitle === "string" ? node.session_meta.topicTitle : source.concept;
  const alternate = source.variant ?? await differentPoolReview(service,userId,prep.learning_preferences,topic,source.prompt).catch(() => null) ?? source.recall;
  if (!alternate) return errorResponse(409,"different_example_unavailable");
  const ref = `uncertain:${attemptId}:${sectionIndex}`;
  const {error} = await service.from("exam_prep_review_items").upsert({
    user_id:userId, exam_prep_id:prepId, node_id:attempt.node_id, attempt_id:attemptId,
    topic_label:topic, source_kind:"lesson_check", reason:"exam_point", source_ref:ref,
    prompt_key:ref, item:withSm2(alternate,sm2FromStep(0)), interval_step:0, due_on:due,
  }, {onConflict:"exam_prep_id,prompt_key",ignoreDuplicates:true});
  if (error) return errorResponse(500,"save_failed");
  return NextResponse.json({ok:true});
}
