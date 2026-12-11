import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { saveBoardNote } from "@/lib/board/store";

/**
 * "Tahta notu" (11 Aralık 2026): tahta bitince son hâli ve maddeleri hazırlığa kaydedilir; öğrenci "Sınav Sabahı
 * Kağıdı'na ekle" derse kâğıt bu maddeleri okur (`cram: true`). Model ve kredi yok. Tablo yoksa (göçten önce) 503.
 */

const bodySchema = z.object({
  boardId: z.string().uuid(),
  prepId: z.string().uuid(),
  cram: z.boolean().optional(),
});

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "board-note", limit: 20 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const result = await saveBoardNote(service, { userId, ...parsed.data });
  if (result === "missing") return errorResponse(404, "board_not_found");
  if (result === "unavailable") return errorResponse(503, "board_note_unavailable");
  return NextResponse.json({ saved: true, cram: Boolean(parsed.data.cram) });
}
