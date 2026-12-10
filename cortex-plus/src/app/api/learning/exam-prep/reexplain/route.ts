import { NextResponse } from "next/server";
import { resolvePrepTopicRow } from "@/lib/learning/prep-topic-lookup";
import { loadTopicSourceCorrection } from "@/lib/learning/node/lesson-store";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { generateJson, isPremiumUser } from "@/lib/ai/generate";
import { studentCalibration } from "@/lib/learning/student-pedagogy";
import { teacherPersona } from "@/lib/learning/teacher-brain";
import { SOURCE_NUMBER_PRIORITY } from "@/lib/learning/teaching-rubric";
import {
  REEXPLAIN_REPLY_MAX,
  REEXPLAIN_TEXT_MAX,
  REEXPLAIN_VARIANTS_MAX,
  introducedNumbers,
  reexplainStepKey,
  reexplainUserPrompt,
} from "@/lib/learning/step-reexplain";
import { studentOutputText } from "@/lib/learning/student-output-firewall";
import { characterShortLine, teacherCharacterFromMetadata } from "@/lib/teacher/characters";

const bodySchema = z.object({
  prepId: z.string().uuid(),
  nodeId: z.string().uuid(),
  heading: z.string().min(1).max(240),
  text: z.string().min(20).max(REEXPLAIN_TEXT_MAX * 2),
  previous: z.array(z.string().min(1).max(REEXPLAIN_REPLY_MAX)).max(4).optional(),
});

const replySchema = z.object({
  reply: z.string().min(20).max(REEXPLAIN_REPLY_MAX),
});

const CACHE_TABLE = "exam_prep_step_reexplains";
const PARAGRAPH = "\n\n";

/**
 * Eski "Ücretsiz deneme: X/10" rozetinin durumu. Merkezi Kredi (3 Aralık 2026): ücretsiz deneme sayacı kalktı, "Farklı
 * anlat" herkese 1 Kredi; rozet yok (`freeTrial: null`). Uç eski istemciler için duruyor.
 */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-reexplain-state", limit: 30 });
  if (!guard.ok) return guard.response;
  return NextResponse.json({ ok: true, freeTrial: null });
}

/**
 * Ders adımını farklı anlat (10 Kasım 2026). Adım öğrencinin kendi dersinden gelir; hazırlık ve adım sahipliği doğrulanır.
 *
 * Merkezi Kredi (3 Aralık 2026, Burhan'ın kararı): ücret 1 Kredi (`STEP_REEXPLAIN`, `config.ts`); paket ve ücretsiz
 * deneme sayacı yok, kredisi yeten herkes açar; yetmezse 402 `INSUFFICIENT_CREDITS`.
 * - Adım başına önbellek: aynı adımın aynı sıradaki anlatımı (`variant` = önceki anlatım sayısı) kayıttan döner;
 *   kredi, kullanım kaydı ve model çağrısı yok.
 * - İkinci denetçi çağrısı kalktı (`verificationMode: "schema"`): kurallar tek isteme gömülü; Faz 2 (madde 7.1)
 *   kilidi aynen sürer — DEĞİŞMEZ OLGULAR istemde, adımda olmayan sayı getiren taslak deterministik olarak reddedilir
 *   ve aynı rezervasyonla yeniden yazılır; tutmazsa hak iade edilir.
 */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-reexplain", limit: 12 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");

  const { data: prep } = await service
    .from("exam_preps")
    .select("id, title")
    .eq("id", parsed.data.prepId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!prep) return errorResponse(404, "not_found");

  const { data: node } = await service
    .from("exam_prep_nodes")
    .select("id, session_meta")
    .eq("id", parsed.data.nodeId)
    .eq("exam_prep_id", parsed.data.prepId)
    .maybeSingle();
  if (!node) return errorResponse(404, "not_found");
  const topicTitle = (node.session_meta as { topicTitle?: unknown } | null)?.topicTitle;
  const topicLabel = typeof topicTitle === "string" && topicTitle.trim() ? topicTitle.trim() : String(prep.title);

  const premium = await isPremiumUser(service, userId);
  const characterLine = characterShortLine(teacherCharacterFromMetadata(guard.ctx.userMetadata));
  const stepKey = reexplainStepKey(parsed.data.heading, parsed.data.text);
  const variant = Math.min(REEXPLAIN_VARIANTS_MAX - 1, (parsed.data.previous ?? []).length);

  const { data: cached, error: cacheError } = await service
    .from(CACHE_TABLE)
    .select("reply")
    .eq("user_id", userId)
    .eq("node_id", parsed.data.nodeId)
    .eq("step_key", stepKey)
    .eq("variant", variant)
    .maybeSingle();
  if (cacheError) console.error("reexplain_cache_read_failed", { message: cacheError.message });
  const cachedReply = (cached as { reply?: unknown } | null)?.reply;
  if (typeof cachedReply === "string" && cachedReply.trim()) {
    return NextResponse.json({
      ok: true,
      reply: studentOutputText(cachedReply),
      cached: true,
      freeTrial: null,
    });
  }

  // Kaynak düzeltmesi (19 Kasım 2026, Faz 1-A §2.1): konunun kayıtlı dersindeki uyarının doğrusu bu anlatımda da geçer.
  const metaTopicId = (node.session_meta as { topicId?: unknown } | null)?.topicId;
  const correctionTopic =
    typeof metaTopicId === "string" && metaTopicId
      ? await resolvePrepTopicRow<{ id: string }>(service, parsed.data.prepId, metaTopicId, "id").catch(() => null)
      : null;
  const sourceCorrection = correctionTopic ? await loadTopicSourceCorrection(service, correctionTopic.id) : null;

  // Seviye kalibrasyonu (20 Kasım 2026): aynı adım ortaokulda sade, uzmanlıkta teknik anlatılır; sayılar yine notun.
  const calibration = await studentCalibration(service, userId, "reexplain", {
    prepTitle: String(prep.title),
    subject: [String(prep.title), topicLabel].filter(Boolean).join(" "),
  });

  let lastIntroduced: string[] = [];
  const outcome = await generateJson({
    service,
    userId,
    actionCode: "STEP_REEXPLAIN",
    // Aynı adımın aynı sıradaki anlatımı aynı işlemdir: çift tıklama ikinci kez ücretlenmez.
    idempotencyKey: `reexplain:${parsed.data.nodeId}:${stepKey}:${variant}`,
    isPremium: premium,
    verificationMode: "schema",
    maxDraftAttempts: 2,
    schemaHint: 'JSON: {"reply":string}. Türkçe; 4-8 cümle, son satır "Kısaca:" ile başlar.',
    // Adımın sayıları notun sayılarıdır: yazar "düzeltmesin" (tek istem; ayrı denetçi yok).
    systemAddendum: [SOURCE_NUMBER_PRIORITY, calibration.block].join(PARAGRAPH),
    // Öğretmen karakteri (10 Aralık 2026): kısa üslup satırı; varsayılanda (Bilge) boş, istem aynı.
    userPrompt: `${teacherPersona()}\n${characterLine ? `${characterLine}\n` : ""}${reexplainUserPrompt({
      prepTitle: String(prep.title),
      topicLabel,
      heading: parsed.data.heading,
      text: parsed.data.text,
      previous: parsed.data.previous,
      sourceCorrection,
    })}`,
    // Faz 2 (madde 7.1): adımda olmayan sayı (yeni olgu) gelirse taslak reddedilir ve aynı rezervasyonla yeniden
    // yazılır; tutmazsa öğrenciye kayan bir anlatım gösterilmez (hak iade edilir).
    parse: (raw) => {
      const reply = replySchema.safeParse(raw).data ?? null;
      if (!reply) return null;
      lastIntroduced = introducedNumbers(reply.reply, parsed.data.text);
      return lastIntroduced.length ? null : reply;
    },
    describeParseFailure: () =>
      lastIntroduced.length
        ? [
            `Şu sayılar adımın ilk anlatımında yok: ${lastIntroduced.join(", ")}. Yeni sayı/olgu ekleme; yalnız ` +
              "DEĞİŞMEZ OLGULAR listesindeki sayıları aynen kullan.",
          ]
        : [],
  });
  if (!outcome.ok) {
    return NextResponse.json(
      { ok: false, error: outcome.error, code: outcome.error, ...(outcome.credit ?? {}), freeTrial: null },
      { status: outcome.status },
    );
  }

  const reply = studentOutputText(outcome.data.reply);
  const { error: saveError } = await service.from(CACHE_TABLE).upsert(
    {
      user_id: userId,
      exam_prep_id: parsed.data.prepId,
      node_id: parsed.data.nodeId,
      step_key: stepKey,
      variant,
      reply,
    },
    { onConflict: "user_id,node_id,step_key,variant", ignoreDuplicates: true },
  );
  if (saveError) console.error("reexplain_cache_write_failed", { message: saveError.message });

  return NextResponse.json({ ok: true, reply, cached: false, freeTrial: null });
}
