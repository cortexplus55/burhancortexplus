import { NextResponse } from "next/server";
import { evidenceSchema } from "@/lib/support/evidence";
import { withEvidence } from "@/lib/support/context";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { auditLog } from "@/lib/audit";
import { SUPPORT_CATEGORY_IDS, categorizedSubject } from "@/lib/support/categories";

const bodySchema = evidenceSchema.extend({
  subject: z.string().min(3).max(150),
  message: z.string().min(10).max(4000),
  // 7 Kasım 2026: konu türü (ödeme ve iade, KVKK başvurusu …); eski istemci göndermez.
  category: z.enum(SUPPORT_CATEGORY_IDS).optional(),
});

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "support", limit: 5 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const { error } = await service.from("support_requests").insert({
    user_id: userId,
    subject: categorizedSubject(parsed.data.category, parsed.data.subject),
    message: withEvidence(parsed.data.message, { diagnostic: parsed.data.diagnostic, layout: parsed.data.layout }),
  });

  if (error) return errorResponse(500, "generation_failed");

  await auditLog(service, {
    actorId: userId,
    action: "support.created",
    entityType: "support_request",
  });

  return NextResponse.json({ ok: true });
}
