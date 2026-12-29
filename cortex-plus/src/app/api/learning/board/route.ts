import { after, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { runWithTeacherModel } from "@/lib/learning/teacher-engine-run";
import { loadPrepChatGrounding } from "@/lib/learning/prep-chat-grounding";
import { figureHintLines } from "@/lib/learning/figure-pages";
import { characterPromptLine, teacherCharacter, teacherCharacterFromMetadata } from "@/lib/teacher/characters";
import { authorBoard, type BoardResult } from "@/lib/board/generate";
import { boardAudience } from "@/lib/board/audience";
import { BOARD_ACTION_CODE } from "@/lib/board/copy";
import { createBoardToken } from "@/lib/board/token";
import { creditTariff } from "@/lib/credits/tariff";
import { BOARD_AUDIO_MAX_LINES_V2 } from "@/lib/credits/config";
import { draftScope } from "@/lib/student/draft-scope";
import { boardDelivery, type BoardContent } from "@/lib/board/delivery";
import { saveBoardLesson } from "@/lib/board/store";
import { boardAnchorsBlock, boardAnchorsHaveContent, loadBoardAnchors, PREP_BOARD_ANCHORS_FLAG, recordBoardAnchor } from "@/lib/board/board-anchors";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { blockedInputResponse, screenStudentInput } from "@/lib/ai/student-input-guard";

/**
 * "Tahtada anlat" (11 Aralık 2026): öğretmen soruyu tahtada çizerek anlatır. Model SVG değil, doğrulanmış bir adım
 * listesi yazar (`script.ts`); yerleşim doğrulayıcısı (`layout.ts`) taşan ve çakışanı düzeltir; bozuk senaryo bir kez
 * yeniden yazılır, yine bozuksa düz anlatıma (Canlı Defter) düşülür (`generate.ts`).
 *
 * Kredi: kendi eylem kodu (`BOARD_LESSON_GENERATE` → `board_lesson`, 5 Kredi; Merkezi Kredi). Kredi motor kabuğunda
 * bir kez ayrılır; tahta da düz anlatım da çıkmazsa iade edilir. Ses tahtanın kredisine dahildir: imzalı belirteç
 * yalnız BU tahtanın satırlarını seslendirir (`/api/learning/board/audio`).
 *
 * Hazırlıktan açıldıysa (`prepId`, yalnız sahibinin) öğrencinin notu, notun kuralları ve belgedeki şema sayfaları
 * yazara gider; notta olmayan bilgi tahtada "Genel bilgi" etiketiyle ayrılır.
 */

export const maxDuration = 300;

const bodySchema = z.union([z.object({
  recoverOnly: z.literal(true),
  account: z.string().length(32),
  requestId: z.string().uuid(),
  tag: z.string().uuid(),
  prepId: z.string().uuid().optional(),
}).strict(), z.object({
  recoverOnly: z.literal(false).optional(),
  account: z.string().length(32).optional(),
  question: z.string().trim().min(2).max(400),
  prepId: z.string().uuid().optional(),
  /** Çözüm kartından açıldıysa çözücünün çözümü (düz metin). */
  solution: z.string().max(4000).optional(),
  approvedCredits: z.number().int().positive().optional(),
  /** Aynı isteğin iki kez gönderilmesinde tek ücret. */
  requestId: z.string().uuid().optional(),
})]);

/** Yazara giden not parçalarının toplam bütçesi (karakter). */
const NOTES_BUDGET = 6000;
/** Belgedeki şema sayfalarından en çok bu kadarı yazara sunulur. */
const FIGURES_MAX = 3;

type PrepContext = {
  title: string | null;
  audience: ReturnType<typeof boardAudience>;
  notes: string | null;
  rules: string[];
  figures: { documentId: string; page: number; hint: string }[];
};

async function loadPrepContext(
  service: Parameters<typeof loadPrepChatGrounding>[0],
  userId: string,
  prepId: string,
  question: string,
): Promise<PrepContext | "missing"> {
  const { data: prep, error } = await service
    .from("exam_preps")
    .select("id, title, exam_type")
    .eq("id", prepId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !prep) return "missing";
  const audience = boardAudience({ examType: prep.exam_type as string | null, title: prep.title as string | null });
  const grounding = await loadPrepChatGrounding(service, userId, prepId, question).catch(() => null);
  if (!grounding) return { title: (prep.title as string | null) ?? null, audience, notes: null, rules: [], figures: [] };

  let budget = NOTES_BUDGET;
  const notes: string[] = [];
  const figures: PrepContext["figures"] = [];
  for (const passage of grounding.passages) {
    const content = passage.content.trim();
    if (content && budget > 200) {
      const piece = content.slice(0, Math.min(budget, 2400));
      notes.push(`[${passage.documentName}${passage.pageNumber ? ` · s.${passage.pageNumber}` : ""}]\n${piece}`);
      budget -= piece.length;
    }
    const hints = passage.pageNumber ? figureHintLines(passage.content) : null;
    if (hints && figures.length < FIGURES_MAX && !figures.some((f) => f.documentId === passage.documentId && f.page === passage.pageNumber)) {
      figures.push({ documentId: passage.documentId, page: passage.pageNumber!, hint: hints.slice(0, 3).join("; ").slice(0, 200) });
    }
  }
  return {
    title: (prep.title as string | null) ?? null,
    audience,
    notes: notes.length ? notes.join("\n\n") : grounding.excerpts?.slice(0, NOTES_BUDGET) || null,
    rules: (grounding.sourceRules ?? []).slice(0, 6),
    figures,
  };
}

/**
 * Şema sayfaları yalnız öğrencinin kendi, silinmemiş belgelerinden (sunucuda, kredi ayrılmadan önce). Hazırlığın
 * kaynak listesi sahibine göre süzülse de şema adımı yalnız bu denetimden geçen belgeyi gösterir; geçmeyen sayfa
 * yazara hiç sunulmaz, modelin yazdığı başka belge kimliği de düşer (`allowedFigures`). Okuma düşerse hiçbir şema yok.
 */
async function ownedFigures(
  service: Parameters<typeof loadPrepChatGrounding>[0],
  userId: string,
  figures: PrepContext["figures"],
): Promise<PrepContext["figures"]> {
  const ids = [...new Set(figures.map((figure) => figure.documentId))];
  if (!ids.length) return [];
  const { data, error } = await service.from("documents").select("id").in("id", ids).eq("user_id", userId).is("deleted_at", null);
  if (error || !Array.isArray(data)) return [];
  const owned = new Set(data.map((row) => String((row as { id: unknown }).id)));
  return figures.filter((figure) => owned.has(figure.documentId));
}

function resultTitle(result: BoardResult): string {
  return result.mode === "board" ? result.model.title : result.title;
}

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "board", limit: 6, dailyLimit: 80, expensive: true });
  if (!guard.ok) return guard.response;
  const { userId, service, userMetadata } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  if (parsed.data.account && parsed.data.account !== draftScope(userId)) return errorResponse(409, "account_changed");
  const { prepId, requestId } = parsed.data;
  const key = `board:${userId}:${requestId ?? crypto.randomUUID()}`;
  // Kapanıştan dönüş salt okuma. Kayıt bulunmasa veya iade edilmiş olsa
  // bile bu yol model çağırmaz ve yeni bir kredi ayırmaz.
  if (parsed.data.recoverOnly) {
    const previous = await boardDelivery(service, {
      userId, key, prepId, requestId: parsed.data.requestId, tag: parsed.data.tag,
    }).read();
    if (previous.state === "ready") {
      return respond(previous.boardId, previous.result, teacherCharacter(previous.character).name, true, previous.question);
    }
    if (previous.state === "refunded") return errorResponse(409, "board_refunded", { refunded: true });
    if (previous.state === "new") return errorResponse(404, "board_not_found");
    return errorResponse(409, "operation_in_progress");
  }
  const { question, solution } = parsed.data;

  // G3 (bayrak moderation_v2): kriz ya da zararlı istekte tahta yazılmaz, kredi düşmez.
  const screen = await screenStudentInput(service, { userId, text: question, scope: "board", request });
  if (screen.blocked) return blockedInputResponse(screen);

  // Kredi ayrılmadan önce: hazırlık başkasınınsa ya da yoksa ücret yok.
  const prep = prepId ? await loadPrepContext(service, userId, prepId, question) : null;
  if (prep === "missing") return errorResponse(404, "prep_not_found");
  if (prep) prep.figures = await ownedFigures(service, userId, prep.figures);

  // A8 (bayrak prep_board_anchors): hazırlıktan açılan tahta aynı dersin devamı. Kapalıyken okunmaz, istem aynen.
  const anchors =
    prep && prepId && (await isFeatureEnabled(service, PREP_BOARD_ANCHORS_FLAG, userId).catch(() => false))
      ? await loadBoardAnchors(service, { prepId, question })
      : null;

  const characterId = teacherCharacterFromMetadata(userMetadata);
  const character = teacherCharacter(characterId);
  const allowedFigures = new Set((prep?.figures ?? []).map((figure) => `${figure.documentId}:${figure.page}`));

  // İstek kimliği göndermeyen eski istemciler için eski tek gönderim yolu.
  const delivery = requestId ? boardDelivery(service, { userId, key, question, solution, prepId, requestId }) : null;
  async function respond(
    boardId: string,
    result: BoardContent,
    name: string,
    saved: boolean,
    restoredQuestion?: string,
  ) {
    if (result.mode === "notebook") {
      return NextResponse.json({
        boardId,
        mode: "notebook",
        question: restoredQuestion,
        title: result.title,
        text: result.text,
        teacherName: name,
        saved,
      });
    }
    return NextResponse.json({
      boardId,
      mode: "board",
      question: restoredQuestion,
      model: result.model,
      token: createBoardToken(
        userId,
        boardId,
        result.model.speech,
        Date.now(),
        (await creditTariff(service, userId)) === "v2" ? BOARD_AUDIO_MAX_LINES_V2 : undefined,
      ),
      teacherName: name,
      saved,
    });
  }
  if (delivery) {
    const previous = await delivery.read();
    if (previous.state === "ready") return respond(previous.boardId, previous.result, teacherCharacter(previous.character).name, true);
    if (previous.state === "conflict") return errorResponse(409, "operation_completed");
    if (previous.state === "pending") return errorResponse(409, "operation_in_progress");
  }

  // İstemci istek kimliği göndermese de kaydı kesinleştirmeden önce doğrula.
  // Eski akışta, bu iki işlem arasındaki kapanışta ücret kalıyor, ders kayboluyordu.
  const legacyId = delivery ? null : crypto.randomUUID();
  let legacySaved = false;
  const outcome = await runWithTeacherModel(service, {
    userId,
    actionCode: BOARD_ACTION_CODE,
    idempotencyKey: key,
    ...(parsed.data.approvedCredits !== undefined ? { approvedCredits: parsed.data.approvedCredits } : {}),
    hardDeadlineMs: 225_000,
    beforeCommit: async (result: BoardResult, reservation: string) => {
      if (delivery) return delivery.save(result, reservation, characterId);
      if (!legacyId) throw new Error("board_id_missing");
      legacySaved = await saveBoardLesson(service, {
        id: legacyId, userId, prepId: prepId ?? null, question,
        title: resultTitle(result), mode: result.mode,
        model: result.mode === "board" ? result.model : { title: result.title, text: result.text },
        teacherCharacter: characterId,
      });
      if (!legacySaved) throw new Error("board_not_saved");
    },
    label: "teacher_board",
    topic: question,
    prepTitle: prep?.title ?? null,
    reasoningEffort: "low",
    work: (ask) =>
      authorBoard(ask, {
        question,
        prepTitle: prep?.title ?? null,
        audience: prep?.audience ?? null,
        notes: prep?.notes ?? null,
        rules: prep?.rules ?? [],
        figures: prep?.figures ?? [],
        solution: solution?.trim() || null,
        characterLine: characterPromptLine(characterId) || null,
        ...(boardAnchorsHaveContent(anchors) ? { continuity: boardAnchorsBlock(anchors) } : {}),
        allowedFigures,
      }),
  });
  if (!outcome.ok && outcome.status === 402) return errorResponse(402, outcome.error, outcome.credit ?? {});
  if (delivery) {
    const current = await delivery.read();
    if (current.state === "ready") {
      if (outcome.ok) markFirstTitle(current.result);
      return respond(current.boardId, current.result, teacherCharacter(current.character).name, true);
    }
    if (current.state === "conflict") return errorResponse(409, "operation_completed");
    if (current.state === "refunded") return errorResponse(503, "generation_failed", { refunded: true });
    if (current.state === "pending" || outcome.ok) return errorResponse(409, "operation_in_progress");
  }
  if (!outcome.ok) return errorResponse(outcome.status, outcome.error, outcome.credit ?? {});

  if (!legacyId || !legacySaved) return errorResponse(409, "operation_in_progress");
  const result = outcome.result;
  markFirstTitle(result);
  return respond(legacyId, result, character.name, true);

  function markFirstTitle(result: BoardContent) {
    // İlk başlık öğretim hafızasına (bayrak açıksa; ilk tahtada paket boş olsa da yazılır ki sonraki tahta bilsin).
    if (prepId && anchors && result.mode === "board") {
      const title = result.model.title;
      const unitKey = anchors.unitKey;
      after(() => recordBoardAnchor(service, { prepId, userId, unitKey, title }));
    }
  }
}
