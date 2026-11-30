import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/guards";
import { MOOD_OPTIONS, parseMood } from "@/lib/learning/session-signals";
import { dailyMoodFromStored, parseDailyMood, storedFromDailyMood } from "@/lib/companion/daily-mood";
import { loadTodayMood, saveTodayMood } from "@/lib/companion/today-mood";

export const dynamic = "force-dynamic";

/**
 * Bugünkü ruh hali. 30 Kasım 2026'dan beri ana ekranın günlük baloncuğu buraya yazar (dört seçenek: stressed, tired,
 * normal, great; "Şimdi değil" = skip). Kayıt göçsüz eski değerlere eşlenir (`storedFromDailyMood`); "Şimdi değil"
 * standart tempo (nötr) olarak yazılır ki baloncuk aynı gün başka cihazda da yeniden çıkmasın. Eski altı değer de
 * kabul edilir (açık kalmış eski sekme). Günde en çok 20 değişiklik.
 */
/** Profil panelindeki "Bugünkü ruh hali" satırı: bugünün kaydı (dört seçenekten biri) ya da null. Yalnız okur. */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "student-mood-read", limit: 60 });
  if (!guard.ok) return guard.response;
  const mood = await loadTodayMood(guard.ctx.supabase, guard.ctx.userId).catch(() => null);
  return NextResponse.json(
    { mood: mood ? dailyMoodFromStored(mood) : null },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "student-mood", limit: 20 });
  if (!guard.ok) return guard.response;
  const body = (await request.json().catch(() => null)) as { mood?: unknown } | null;
  const daily = body?.mood === "skip" ? "normal" : parseDailyMood(body?.mood);
  const legacy = !daily && MOOD_OPTIONS.some((option) => option.id === body?.mood) ? parseMood(body?.mood) : null;
  if (!daily && !legacy) {
    return NextResponse.json({ ok: false, error: "Ruh hali okunamadı." }, { status: 400 });
  }
  const stored = daily ? storedFromDailyMood(daily) : legacy!;
  const ok = await saveTodayMood(guard.ctx.service, guard.ctx.userId, stored);
  return NextResponse.json({ ok });
}
