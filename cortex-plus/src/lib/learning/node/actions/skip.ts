/**
 * `action: "skip"` (3 Aralık 2026, Merkezi Kredi): yolun etkin adımı 0 Kredi ile atlanır. Kredi ayrılmaz, model
 * çağrılmaz, kanıt yazılmaz; adım kalıcı olarak `skipped` (skipped_at) olur ve sıradaki adım hemen açılır. Atlanan adım
 * tamamlanmış sayılmaz (Tamamlama paydası değişmez) ve öğrenci onu sonradan `Aç ({X} Kredi)` ile açabilir. Karar ve
 * kilit SQL'de (`skip_exam_prep_node`): yalnız etkin adım atlanır; aynı adımı ikinci kez atlamak hiçbir şeyi değiştirmez.
 */
import "server-only";
import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/guards";
import { revalidatePrepProgress } from "@/lib/learning/progress-revalidate";
import type { NodeContext } from "@/lib/learning/node/context";

export async function skipAction(context: NodeContext): Promise<NextResponse> {
  const { userId, service, prepId, nodeId } = context;
  const { data, error } = await service.rpc("skip_exam_prep_node", {
    p_user_id: userId,
    p_prep_id: prepId,
    p_node_id: nodeId,
  });
  if (error) {
    const message = String(error.message ?? "");
    if (message.includes("node_not_active")) return errorResponse(409, "skip_not_allowed");
    if (message.includes("prep_not_found") || message.includes("node_not_found")) return errorResponse(404, "not_found");
    console.error("path_skip_failed", { nodeId, code: error.code ?? null, message: message.slice(0, 160) });
    return errorResponse(503, "skip_failed");
  }
  const row = (data && typeof data === "object" ? data : {}) as { nextId?: unknown };
  // İlerleme önbelleği: yol bir adım ilerledi; atlanan adım tamamlama sayılmaz ama yol ekranı yenilenmeli.
  revalidatePrepProgress(prepId);
  return NextResponse.json({
    ok: true,
    skipped: true,
    nextId: typeof row.nextId === "string" ? row.nextId : null,
    creditsCharged: 0,
  });
}
