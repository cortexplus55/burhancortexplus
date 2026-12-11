import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isAdminUser } from "@/lib/auth/roles";
import { savePromptAnswer, testimonialPromptState } from "@/lib/feedback/testimonials-server";
import { TESTIMONIAL_LIMITS, cleanTestimonialText, testimonialBodyProblem } from "@/lib/feedback/testimonials";

export const dynamic = "force-dynamic";

/**
 * "Bir cümleyle anlat" kartı (11 Aralık 2026, L-4). GET: kart bu öğrenciye şimdi açılsın mı (en az 5 biten etkinlik,
 * hesap 7 günden eski, daha önce açılmamış, bu hafta haftalık anket çıkmamış) ve ad sorulabilir mi (18 yaşından büyük
 * beyanı). POST: yorum (izin ayrı ve varsayılan kapalı) ya da "Şimdi değil"; ikisi de kartı kalıcı kapatır. Ekip görmez.
 */
const bodySchema = z.union([
  z.object({ dismiss: z.literal(true) }),
  z.object({
    body: z.string().max(4000),
    displayName: z.string().max(400).nullish(),
    consent: z.boolean().optional(),
  }),
]);

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "testimonial-read", limit: 30 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const [state, staff] = await Promise.all([
    testimonialPromptState(service, userId),
    isAdminUser(service, userId).catch(() => false),
  ]);
  return NextResponse.json(
    { show: state.show && !staff, nameAllowed: state.show && !staff ? state.nameAllowed : false },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "testimonial-write", limit: 5, dailyLimit: 10 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const state = await testimonialPromptState(service, userId);
  if (!state.show) return errorResponse(409, "not_available");

  if ("dismiss" in parsed.data) {
    const outcome = await savePromptAnswer(service, { userId, dismiss: true });
    return outcome.ok ? NextResponse.json({ ok: true }) : errorResponse(outcome.status, outcome.code);
  }
  const body = cleanTestimonialText(parsed.data.body, TESTIMONIAL_LIMITS.body);
  const problem = testimonialBodyProblem(body);
  if (problem) return NextResponse.json({ error: problem, code: "too_short" }, { status: 400 });
  const outcome = await savePromptAnswer(service, {
    userId,
    body,
    displayName: state.nameAllowed ? parsed.data.displayName ?? null : null,
    consent: parsed.data.consent === true,
  });
  if (!outcome.ok) return errorResponse(outcome.status, outcome.code);
  // Yeni yorum onaysız: ana sayfada hiçbir şey değişmez; yine de önbellek bayat kalmasın.
  revalidatePath("/");
  return NextResponse.json({ ok: true });
}
