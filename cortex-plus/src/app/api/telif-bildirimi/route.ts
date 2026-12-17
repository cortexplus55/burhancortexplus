import { NextResponse } from "next/server";
import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { copyrightReportProblem, copyrightReportRecord } from "@/lib/legal/copyright-report";
import { PRIVACY_V2_FLAG } from "@/lib/legal/privacy-flag";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  name: z.string().max(200),
  email: z.string().trim().toLowerCase().max(254),
  contentUrl: z.string().max(600),
  work: z.string().max(300),
  details: z.string().max(4000).default(""),
  statement: z.boolean(),
});

/**
 * Telif bildirimi (G7, 17 Aralık 2026). Oturum gerekmez (hak sahibi öğrenci değildir). IP başına saatte 5. Bildirim
 * destek listesine yazılır (`support_requests`, kullanıcısız); bayrak `privacy_v2` kapalıyken uç yoktur (404).
 */
export async function POST(request: Request) {
  const service = createServiceClient();
  if (!(await isFeatureEnabled(service, PRIVACY_V2_FLAG, null))) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const limited = await guestLimit(request, { scope: "copyright-report", limit: 5, windowSeconds: 3_600 });
  if (limited) return limited;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "Formu eksiksiz doldurun." }, { status: 400 });
  const problem = copyrightReportProblem(parsed.data);
  if (problem) return NextResponse.json({ ok: false, error: problem }, { status: 400 });
  const record = copyrightReportRecord(parsed.data);
  const { error } = await service.from("support_requests").insert({ user_id: null, subject: record.subject, message: record.message });
  if (error) {
    console.error("copyright_report_failed", { code: error.code ?? null });
    return NextResponse.json({ ok: false, error: "Bildirim şu an alınamadı. Biraz sonra yeniden deneyin." }, { status: 503 });
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
