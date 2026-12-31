import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import {
  TEACHER_CHARACTER_IDS,
  TEACHER_CHARACTER_METADATA_KEY,
  preferredTeacher,
  DEFAULT_TEACHER_CHARACTER,
} from "@/lib/teacher/characters";

/**
 * Öğretmen karakteri (10 Aralık 2026, PR-3): hesaptaki seçim. Göç yok: seçim oturum kaydının kullanıcı bilgisinde
 * (`user_metadata.teacher_character`; hesap düzeyinde başka tercih alanı yok, `learning_preferences` hazırlığa ait).
 * Sohbet, "Sesli oku", Eğitmene Sor ve Farklı anlat bunu kapının zaten okuduğu kullanıcıdan okur (ek istek yok).
 * Değer yalnız üslup ve ses seçer; güvenlik ya da ödeme kararına girmez.
 */

const bodySchema = z.object({ character: z.enum(TEACHER_CHARACTER_IDS) });

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "teacher-character", limit: 60 });
  if (!guard.ok) return guard.response;
  const preferred = preferredTeacher(guard.ctx.userMetadata);
  return NextResponse.json(
    preferred ? { character: preferred } : { character: DEFAULT_TEACHER_CHARACTER, automatic: true },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const guard = await withUser(request, { scope: "teacher-character", limit: 20 });
  if (!guard.ok) return guard.response;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { error } = await guard.ctx.supabase.auth.updateUser({
    data: { [TEACHER_CHARACTER_METADATA_KEY]: parsed.data.character },
  });
  if (error) {
    console.warn("teacher_character_save_failed", { message: error.message });
    return errorResponse(503, "unavailable");
  }
  return NextResponse.json({ ok: true, character: parsed.data.character });
}
