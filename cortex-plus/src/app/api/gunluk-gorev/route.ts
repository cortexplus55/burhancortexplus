import { NextResponse } from "next/server";
import { errorResponse, withUser } from "@/lib/api/guards";
import { dailyQuestRef } from "@/lib/gamification/daily-quest";
import { loadDailyQuest } from "@/lib/gamification/load-daily-quest";
import { awardStars } from "@/lib/stars/award";

/**
 * Günlük görevler (5 Aralık 2026). GET salt okur (bugünkü üç görev ve durum). POST ödülü alır: üç görev de bittiyse
 * günde bir kez +20 yıldız (kaynak `daily_goal`, anahtar `quest:<gün>`; aynı anahtar ikinci kez yazılmaz). Kredi yok.
 */
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "daily-quest", limit: 30, dailyLimit: 600 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const quest = await loadDailyQuest(service, userId);
  if (!quest) return errorResponse(503, "unavailable");
  return NextResponse.json({ quest }, { headers });
}

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "daily-quest-claim", limit: 10, dailyLimit: 60 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const quest = await loadDailyQuest(service, userId);
  if (!quest) return errorResponse(503, "unavailable");
  if (quest.claimed) return NextResponse.json({ quest, stars: 0 }, { headers });
  if (!quest.allDone) {
    return NextResponse.json({ error: "Görevler henüz bitmedi.", code: "quest_incomplete", quest }, { status: 409, headers });
  }
  const stars = await awardStars(service, { userId, source: "daily_goal", ref: dailyQuestRef(quest.day), amount: quest.reward });
  if (stars > 0) return NextResponse.json({ quest: { ...quest, claimed: true }, stars }, { headers });
  // 0: ya başka sekme az önce aldı (kayıt var) ya da yazım düştü. Kayıttan karar verilir.
  const again = await loadDailyQuest(service, userId);
  if (again?.claimed) return NextResponse.json({ quest: again, stars: 0 }, { headers });
  return errorResponse(503, "unavailable");
}
