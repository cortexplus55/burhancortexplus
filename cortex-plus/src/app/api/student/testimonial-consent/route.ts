import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { setTestimonialConsent, testimonialConsentState } from "@/lib/feedback/testimonials-server";

export const dynamic = "force-dynamic";

/**
 * Ayarlar → Gizlilik ve yasal → "Yorum iznim" (11 Aralık 2026, L-4). GET: yorumu var mı, izni süren var mı. PATCH:
 * izni aç ya da kapat (bütün yorumlarında); kapatınca yorum ana sayfadan hemen kalkar (sayfa önbelleği tazelenir).
 */
const bodySchema = z.object({ consent: z.boolean() });

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "testimonial-consent-read", limit: 30 });
  if (!guard.ok) return guard.response;
  const state = await testimonialConsentState(guard.ctx.service, guard.ctx.userId);
  return NextResponse.json(state, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  const guard = await withUser(request, { scope: "testimonial-consent-write", limit: 10, dailyLimit: 40 });
  if (!guard.ok) return guard.response;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const outcome = await setTestimonialConsent(guard.ctx.service, guard.ctx.userId, parsed.data.consent);
  if (!outcome.ok) return errorResponse(outcome.status, outcome.code);
  revalidatePath("/");
  return NextResponse.json({ ok: true, consent: parsed.data.consent });
}
