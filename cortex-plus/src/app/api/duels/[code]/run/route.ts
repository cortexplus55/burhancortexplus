import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { duelLimit, errorResponse } from "@/lib/api/guards";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import {
  DUEL_QUESTIONS,
  cleanDisplayName,
  scoreDuel,
  type DuelQuestion,
} from "@/lib/learning/duel";
import { awardStars } from "@/lib/stars/award";
import { loadDuelBoard } from "@/lib/learning/duel-board";
import { GUEST_FALLBACK_NAME, isOffensiveName } from "@/lib/moderation/display-name-filter";
import { duelStars } from "@/lib/stars/rules";

const bodySchema = z.object({
  answers: z
    .array(
      z.object({
        choice: z.number().int().min(0).max(5).nullable(),
        ms: z.number().int().min(0).max(120_000),
      }),
    )
    .max(DUEL_QUESTIONS),
  name: z.string().max(60).optional(),
});

/**
 * Düello turu — hesapsız da oynanıyor (kıyas ürünü: "hesap gerekmiyor").
 * Doğru cevaplar yalnızca burada, sunucuda; puan burada hesaplanıyor.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  // Oturum varsa oyuncu o (sayaç da onun); yoksa misafir adı zorunlu.
  let sessionUserId: string | null = null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    sessionUserId = data.user?.id ?? null;
  } catch {
    sessionUserId = null;
  }
  const limited = await duelLimit(request, "duel-run", sessionUserId);
  if (limited) return limited;

  const { code } = await params;
  if (!/^[a-z0-9]{6,16}$/.test(code)) return errorResponse(404, "not_found");

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const service = createServiceClient();
  const { data: duel } = await service
    .from("prep_duels")
    .select("id, questions, creator_id")
    .eq("share_code", code)
    .maybeSingle();
  if (!duel) return errorResponse(404, "not_found");
  const questions = (Array.isArray(duel.questions) ? duel.questions : []) as DuelQuestion[];
  if (!questions.length) return errorResponse(404, "not_found");

  const playerId = sessionUserId;
  let displayName = cleanDisplayName(parsed.data.name);
  if (playerId) {
    const { data: profile } = await service
      .from("profiles")
      .select("full_name")
      .eq("id", playerId)
      .maybeSingle();
    const first = String(profile?.full_name ?? "").trim().split(/\s+/)[0];
    displayName = cleanDisplayName(first) ?? displayName ?? "Öğrenci";
  }
  if (!displayName) return errorResponse(400, "invalid_input");
  // Başkalarına görünen ad süzgeçten geçer (26 Kasım 2026, App Store 1.2): misafirin uygunsuz adı kayda hiç girmez.
  if (isOffensiveName(displayName)) displayName = playerId ? "Öğrenci" : GUEST_FALLBACK_NAME;

  const result = scoreDuel(questions, parsed.data.answers);
  // Turun kimliği burada üretilir: misafirin kendi satırı sıralamada "kendi" sayılsın (kendini bildiremesin).
  const ownRunId = randomUUID();
  const { error } = await service.from("prep_duel_runs").insert({
    id: ownRunId,
    duel_id: duel.id,
    player_id: playerId,
    display_name: displayName,
    answers: parsed.data.answers,
    correct: result.correct,
    score: result.score,
  });
  if (error) return errorResponse(500, "save_failed");

  // Yıldızlar (17 Ekim 2026): düello kıyas ürünündeki okul maçının yerinde. Hesaplı oyuncuya, düello başına bir kez:
  // `award_stars` (öğrenci, kaynak, ref) tekil — cevapları bilerek yeniden oynamak ikinci kez yıldız vermez.
  const stars = playerId
    ? await awardStars(service, { userId: playerId, source: "duel", ref: `duel:${duel.id}`, amount: duelStars(result.correct) })
    : 0;

  const [board, { count: better }] = await Promise.all([
    loadDuelBoard(service, { id: duel.id as string, creator_id: duel.creator_id as string }, playerId),
    service
      .from("prep_duel_runs")
      .select("id", { count: "exact", head: true })
      .eq("duel_id", duel.id)
      .or(`correct.gt.${result.correct},and(correct.eq.${result.correct},score.gt.${result.score})`),
  ]);

  // Doğru şıklar yalnız hesaplı oyuncuya (6 Kasım 2026): misafir hesap açmadan oynayıp cevap anahtarını
  // alıyor ve paylaşabiliyordu (sıralama tablosu bozulur). Misafire soru başına yalnız doğru/yanlış gider.
  const perQuestion = playerId
    ? { answers: result.perQuestion.map((item) => item.answer) }
    : { results: result.perQuestion.map(item => item.points > 0) };

  return NextResponse.json({
    correct: result.correct,
    score: result.score,
    total: questions.length,
    ...perQuestion,
    rank: (better ?? 0) + 1,
    stars,
    // Misafirin kendi turu da "kendi" sayılır (kendini bildiremesin).
    leaderboard: board.map((row) => (row.runId === ownRunId ? { ...row, own: true } : row)),
  });
}
