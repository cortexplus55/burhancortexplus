import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser, errorResponse } from "@/lib/api/guards";
import { moderate } from "@/lib/ai/moderation";
import { createTeacherDeck } from "@/lib/tutor/create-deck";
import { deckIssue, readDeckCommand, readPdfDeckCommand, resolveDeckTopic } from "@/lib/tutor/deck-intent";
import { loadDeckPdf } from "@/lib/tutor/deck-pdf";
import { CONVERSATION_SOURCE_MIN_TEACHER_CHARS } from "@/lib/tutor/realtime/conversation-source";

export const maxDuration = 300;

const schema = z.object({
  operationId: z.string().uuid(),
  message: z.string().trim().min(1).max(480),
  documentId: z.string().uuid().optional(),
  prepId: z.string().uuid().optional(),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    text: z.string().max(1_000),
  }).strict()).max(8),
}).strict();

// Hem yazı hem ses buraya gelir. Eylem, tutar ve kullanıcı istemciden alınmaz.
// Geçmiş yalnız öğrencinin bu ekranda gördüğü bağlamdır, belge erişimi sağlamaz.
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "tutor-study-deck", limit: 8, trackSharing: true });
  if (!guard.ok) return guard.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { message, history, operationId, documentId, prepId } = parsed.data;
  const fromPdf = readPdfDeckCommand(message);
  if (!fromPdf && (documentId || prepId)) return errorResponse(400, "invalid_input");
  const command = fromPdf ?? readDeckCommand(message);
  if (!command) return errorResponse(422, "invalid_deck_command");
  const issue = deckIssue(command);
  if (issue) return errorResponse(422, "invalid_deck_count", { detail: issue });
  const { userId, service } = guard.ctx;
  if (fromPdf && !documentId) return errorResponse(422, "deck_document_unavailable", {
    detail: "Kartlar için önce tek bir PDF seç.",
  });
  const pdf = documentId ? await loadDeckPdf(service, userId, documentId, prepId).catch(() => null) : null;
  if (fromPdf && !pdf) return errorResponse(409, "deck_document_unavailable", {
    detail: "Seçtiğin PDF’ye erişemedim. Hazır bir PDF seçip tekrar dene.",
  });
  const pdfText = pdf?.pages.map(page => page.text).join("\n");
  if (pdf && (!pdfText || pdfText.length < CONVERSATION_SOURCE_MIN_TEACHER_CHARS)) {
    return errorResponse(422, "deck_document_unreadable", {
      detail: "Bu PDF’de kart hazırlamaya yetecek kadar okunabilir metin bulamadım.",
    });
  }
  const topic = pdf ? pdf.title : resolveDeckTopic(command, history);
  if (!topic) return errorResponse(422, "missing_deck_topic");
  // Açıkça yeni konu istendiğinde önceki ders yeni desteye karışmaz.
  const context = pdf || command.topic ? "" : history
    .slice(Math.max(0, history.map((row) => row.text.includes(topic)).lastIndexOf(true)))
    .filter((row) => !readDeckCommand(row.text) && !readPdfDeckCommand(row.text))
    .map((row) => row.text.trim()).join("\n").slice(0, 3000);
  const text = pdf ? [message, pdfText].join("\n") : [message, topic, context].join("\n");
  const verdict = await moderate({ requireScreening: true, text }).catch(() => null);
  if (!verdict) return errorResponse(503, "screening_unavailable");
  if (verdict.action === "block" || verdict.action === "support") {
    return errorResponse(422, "deck_blocked", { detail: verdict.message });
  }
  if (request.signal.aborted) return errorResponse(409, "cancelled");
  const outcome = await createTeacherDeck(service, {
    userId, operationId, topic, context, count: command.count, kind: command.kind, signal: request.signal,
    ...(pdf ? { pdf } : {}),
    ...(command.fromMistakes ? { fromMistakes: true as const } : {}),
  });
  if (!outcome.ok) return errorResponse(outcome.status, outcome.error, outcome.extra ?? {});
  return NextResponse.json(outcome.deck, {
    headers: { "X-Credits-Used": String(outcome.deck.credits), "Cache-Control": "private, no-store" },
  });
}
