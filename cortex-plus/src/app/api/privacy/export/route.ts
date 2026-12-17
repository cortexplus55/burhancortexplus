import { NextResponse } from "next/server";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { PRIVACY_V2_FLAG } from "@/lib/legal/privacy-flag";
import { buildDataExport } from "@/lib/privacy/data-export";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Verilerimi indir (G7, 17 Aralık 2026). `?yokla=1` yalnız var mı diye bakar (Ayarlar düğmesi bayrak kapalıyken
 * görünmesin). Saatte 3, günde 6 indirme. Bayrak `privacy_v2` kapalıyken 404.
 */
export async function GET(request: Request) {
  const probe = new URL(request.url).searchParams.get("yokla") === "1";
  const guard = await withUser(request, probe ? { scope: "data-export-probe", limit: 30 } : { scope: "data-export", limit: 3, windowSeconds: 3_600, dailyLimit: 6 });
  if (!guard.ok) return guard.response;
  if (!(await isFeatureEnabled(guard.ctx.service, PRIVACY_V2_FLAG, guard.ctx.userId))) return errorResponse(404, "not_found");
  if (probe) return NextResponse.json({ available: true }, { headers: { "Cache-Control": "private, no-store" } });
  const payload = await buildDataExport(guard.ctx.service, guard.ctx.userId);
  const day = payload.olusturulma.slice(0, 10);
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="cortex-plus-verilerim-${day}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
