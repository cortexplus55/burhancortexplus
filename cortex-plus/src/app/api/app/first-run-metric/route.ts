import { NextResponse } from "next/server";
import { guestLimit } from "@/lib/api/guards";
import { istanbulDay } from "@/lib/istanbul-day";
import { missingRelation } from "@/lib/learning/missing-column";
import { parseFirstRunMetric } from "@/lib/platform/first-run-metric-input";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * İlk açılış hunisi (10 Aralık 2026, L-1). Oturumsuz; yalnız günlük toplu sayaç (gün, platform, adım, sayı) artar.
 * Kullanıcı, cihaz, IP, çerez ve sürüm SAKLANMAZ: gövdeden yalnız adım ve platform veritabanına gider. Bilinmeyen adım
 * ya da platform 400. `FIRST_RUN_METRIC=off` sayacı kapatır (204, yazım yok). Hız sınırı yalnız taşkına karşı.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** U1: web sayımı genel bayrakla; okunamazsa yazılmaz. */
async function webCountingOn(): Promise<boolean> {
  try {
    return await isFeatureEnabled(createServiceClient(), "ui.v2.ilkdeneyim", null);
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const limited = await guestLimit(request, { scope: "first-run-metric", limit: 120, windowSeconds: 60 });
  if (limited) return limited;
  const body = await request.json().catch(() => null);
  const input = parseFirstRunMetric(body);
  if (!input) return NextResponse.json({ error: "invalid_input" }, { status: 400, headers: NO_STORE });
  if (process.env.FIRST_RUN_METRIC === "off") return new NextResponse(null, { status: 204, headers: NO_STORE });
  // U1: web sayımı yalnız genel `ui.v2.ilkdeneyim` bayrağı açıkken (tablonun "web" kabulü göç `20261217190000` ile).
  if (input.platform === "web" && !(await webCountingOn())) {
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  }

  try {
    const service = createServiceClient();
    const { error } = await service.rpc("bump_first_run_metric", {
      p_day: istanbulDay(),
      p_platform: input.platform,
      p_step: input.step,
    });
    if (error && !missingRelation(error) && error.code !== "PGRST202") {
      console.error("first_run_metric_failed", { code: error.code ?? null });
    }
  } catch (error) {
    console.error("first_run_metric_failed", { error: String(error).slice(0, 120) });
  }
  // Sayaç düşse de istemci ilerlemeye devam eder; cevap her durumda boş.
  return new NextResponse(null, { status: 204, headers: NO_STORE });
}
