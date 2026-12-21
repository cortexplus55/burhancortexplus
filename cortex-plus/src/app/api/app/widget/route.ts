import { nextGeneralReview } from "@/lib/mobile/next-general-review";
import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/guards";
import { loadWidgetPayload } from "@/lib/mobile/widget-load";

/**
 * Ana ekran widget'ının verisi (L-6, 11 Aralık 2026). Oturumlu, yalnız okur; her sorgu öğrencinin kendi kimliğiyle
 * süzülür. Uygulama cevabı yerel tarafa yazar (`CortexDevice.setWidgetData`); widget ağa çıkmaz.
 */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "app-widget", limit: 30 });
  if (!guard.ok) return guard.response;
  const { supabase, userId } = guard.ctx;
  const payload = await loadWidgetPayload(supabase, userId);
  if (!payload.prepId) {
    const due = await nextGeneralReview(guard.ctx.service, userId);
    if (due) payload.reviewDueOn = due;
  }
  return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
}
