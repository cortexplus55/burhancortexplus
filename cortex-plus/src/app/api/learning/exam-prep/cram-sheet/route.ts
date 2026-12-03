import { NextResponse } from "next/server";
import { z } from "zod";
import { creditRefusalResponse, errorResponse, withUser } from "@/lib/api/guards";
import { unlockCramSheet } from "@/lib/learning/cram-sheet-unlock";
import { readWalletBalance } from "@/lib/learning/node/shared";

/**
 * Sınav Sabahı Kağıdı'nı açar (Merkezi Kredi, 3 Aralık 2026): hazırlık başına ilk açılışta 3 Kredi
 * (`CRAM_SHEET_GENERATE`), sonra 0. Paket kilidi yok. Kredi yetmezse 402 `INSUFFICIENT_CREDITS` (`required`,
 * `available`, `deficit`); istemcinin "Yetersiz Kredi" penceresi bunu okur. Hazırlık sahipliği sunucuda doğrulanır.
 */
const bodySchema = z.object({ prepId: z.string().uuid() });

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-cram-sheet", limit: 12 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const { data: prep } = await service
    .from("exam_preps")
    .select("id")
    .eq("id", parsed.data.prepId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!prep) return errorResponse(404, "not_found");

  const unlocked = await unlockCramSheet(service, userId, parsed.data.prepId);
  if (!unlocked.ok) return creditRefusalResponse(unlocked.refusal);
  return NextResponse.json({
    ok: true,
    charged: unlocked.charged,
    alreadyOpen: unlocked.alreadyOpen,
    ...(await readWalletBalance(service, userId)),
  });
}
