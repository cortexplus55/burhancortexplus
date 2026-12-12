import { NextResponse } from "next/server";
import { founderApiGuard, NO_STORE } from "@/lib/founder-cockpit/api-guard";

/**
 * Hazırlığın Ders Omurgası ve Öğretim Hafızası (Hazırlık Motoru Aşama 3, gölge mod): yalnız kurucu (PIN kapısı dahil)
 * okur; değilse 404. Yalnız okur.
 */
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await founderApiGuard();
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid_id" }, { status: 400, headers: NO_STORE });
  const [spine, memory] = await Promise.all([
    guard.service.from("prep_lesson_spine").select("status, version, spine, error, updated_at").eq("prep_id", id).maybeSingle(),
    guard.service.from("prep_teaching_memory").select("memory, updated_at").eq("prep_id", id).maybeSingle(),
  ]);
  if (spine.error || memory.error) return NextResponse.json({ error: "read_failed" }, { status: 503, headers: NO_STORE });
  return NextResponse.json({ prepId: id, spine: spine.data ?? null, memory: memory.data ?? null }, { headers: NO_STORE });
}
