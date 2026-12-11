import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import {
  LEARNING_PREFERENCES_KEY,
  WEEKLY_SCHEDULE_MAX,
  learningPreferencesWithSchedule,
  normalizeSchedule,
  scheduleFromMetadata,
} from "@/lib/schedule/weekly-schedule";

/*
  Haftalık ders programı (11 Aralık 2026, L-5). Göçsüz: hesabın oturum bilgisinde
  (`user_metadata.learning_preferences.weeklySchedule`, sıkıştırılmış; öteki tercih anahtarları korunur). GET okur,
  PUT onay ekranındaki tabloyu kaydeder (boş liste programı siler). Yazım öğrencinin kendi oturumuyla; kullanıcı bilgisi
  tarayıcıdan da yazılabildiği için her okumada yeniden doğrulanır (`scheduleFromMetadata`).
*/
export const dynamic = "force-dynamic";

const entrySchema = z.object({
  day: z.number().int(),
  start: z.string().max(5),
  end: z.string().max(5),
  subject: z.string().max(120),
});
const bodySchema = z.object({ entries: z.array(entrySchema).max(WEEKLY_SCHEDULE_MAX * 2) });

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "schedule", limit: 60 });
  if (!guard.ok) return guard.response;
  return NextResponse.json({ entries: scheduleFromMetadata(guard.ctx.userMetadata) }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const guard = await withUser(request, { scope: "schedule-write", limit: 20, dailyLimit: 120 });
  if (!guard.ok) return guard.response;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const entries = normalizeSchedule(parsed.data.entries);
  if (parsed.data.entries.length > 0 && entries.length === 0) {
    return NextResponse.json({ error: "Geçerli bir ders satırı yok: gün, saat ve ders adını kontrol et.", code: "invalid_schedule" }, { status: 400 });
  }
  const { error } = await guard.ctx.supabase.auth.updateUser({
    data: { [LEARNING_PREFERENCES_KEY]: learningPreferencesWithSchedule(guard.ctx.userMetadata, entries) },
  });
  if (error) {
    console.warn("weekly_schedule_save_failed", { message: error.message.slice(0, 160) });
    return errorResponse(503, "unavailable");
  }
  return NextResponse.json({ ok: true, entries });
}
