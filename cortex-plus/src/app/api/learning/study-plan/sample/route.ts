import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { readGuest } from "@/lib/platform/guest-lesson";
import { samplePlan } from "@/lib/platform/guest-plan-transfer";

// Ücretsiz sabit ön izleme. Var olan sınav hazırlıklarına ve kurulum taslağına hiç yazılmaz.
// Anahtar aynı dokunuşun ağ hatasından sonra tekrar gönderilmesini güvenli kılar.
const input = z.object({
  id: z.string().uuid(),
  owner: z.string().uuid(),
  draft: z.object({ goal: z.string().max(12), detail: z.string().max(20), sample: z.string().max(20) }).strict(),
}).strict();

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "save-first-study-plan", limit: 8 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const body = input.safeParse(await request.json().catch(() => null));
  if (!body.success || body.data.owner !== userId) return errorResponse(400, "invalid_input");
  const { id } = body.data;
  const draft = readGuest(JSON.stringify({...body.data.draft, at: 0}), 0);
  if (!draft) return errorResponse(400, "invalid_input");
  const plan = samplePlan(draft);
  const { error } = await service.from("study_plans").insert({ id, user_id: userId, title: plan.title, status: plan.status });
  if (error) {
    if (error.code !== "23505") return errorResponse(500, "save_failed");
    const { data } = await service.from("study_plans").select("id, study_plan_tasks(id)")
      .eq("id", id).eq("user_id", userId).eq("status", plan.status).maybeSingle();
    if (data?.study_plan_tasks?.length !== plan.tasks.length) return errorResponse(409, "save_failed");
  } else {
    const { error: failed } = await service.from("study_plan_tasks").insert(
      plan.tasks.map((title, sort_order) => ({ plan_id: id, title, sort_order })),
    );
    if (failed) {
      await service.from("study_plans").delete().eq("id", id).eq("user_id", userId).eq("status", plan.status);
      return errorResponse(500, "save_failed");
    }
  }
  return NextResponse.json({ planId: id });
}
