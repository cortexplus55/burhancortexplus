import { NextResponse, after } from "next/server";
import { errorResponse, withUser } from "@/lib/api/guards";
import { moderate } from "@/lib/ai/moderation";
import { recordAbuse } from "@/lib/abuse/record";
import { draftScope } from "@/lib/student/draft-scope";
import { titleConversation } from "@/lib/ai/conversation-title";
import { runSolve, type SolveEvent } from "@/lib/solve/solve-run";
import { saveSolveToChat } from "@/lib/solve/solve-chat-save";
import { solutionMarkdown, solveUserLine } from "@/lib/solve/solution-markdown";
import type { Solution } from "@/lib/solve/question-solver";
import { signReviewToken, solutionReviewItem } from "@/lib/solve/solve-review";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { TEACHER_V2_FLAG } from "@/lib/ai/teacher-v2";
import { loadSolveImage, pickSolveImage } from "@/lib/solve/solve-form-image";
import { SOLVE_BATCH_ID_RE, SOLVE_QUESTION_RE } from "@/lib/solve/solve-batch";
import {
  CHECK_UNAVAILABLE_MESSAGE,
  checkIntentRefused,
  parseSolveIntent,
  studentWorkMode,
} from "@/lib/solve/student-work";

/*
  Soru çözücü (23 Ekim 2026): fotoğraf ya da yazılı soru → olay akışı (satır başına bir JSON). İlk çözüm ~8-12 sn'de
  gelir, denetim arkadan "verified" / "revised" olayıyla. Ayrıntı: `src/lib/solve/solve-run.ts`.
  Vercel gövde sınırı 4,5 MB: istemci fotoğrafı göndermeden önce küçültür (`@/lib/upload/compress-image`, `solve-client.ts`).
*/
export const maxDuration = 120;
export const dynamic = "force-dynamic";

const MIN_TEXT = 8;
const UNCERTAIN_NOTE = "Emin değiliz: iki ayrı çözüm farklı sonuç verdi; cevabı kitabınla karşılaştır.";

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "solve", limit: 8, trackSharing: true });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const form = await request.formData().catch(() => null);
  if (!form) return errorResponse(400, "invalid_input");
  const text = String(form.get("text") ?? "").trim().slice(0, 4000);
  const operationId = String(form.get("operationId") ?? "").slice(0, 80) || crypto.randomUUID();
  // Sohbetten gelen soru: çözüm sohbete yazılır, sonraki mesajlar onu bağlam olarak okur.
  // Hazırlıktan açılan çözücü: şıklı soru tekrar listesine eklenebilir.
  const reviewable = form.get("review") === "1";
  // Fotoğraf: bilgisayardan dosya ya da telefondan (QR) gelen belge (30 Kasım 2026); sahibini denetleyip sunucu okur.
  const picked = pickSolveImage(form);
  if (!picked.ok) return NextResponse.json({ error: picked.refusal.error, code: picked.refusal.code }, { status: picked.refusal.status });
  const { uploaded, documentId } = picked;
  const savePhoto = form.get("savePhoto") === "1" && Boolean(uploaded);
  if ((savePhoto || form.has("account")) && form.get("account") !== draftScope(userId)) return errorResponse(409, "account_changed");
  const toChat = form.get("chat") === "1" || savePhoto;
  const rawConversation = savePhoto ? "" : String(form.get("conversationId") ?? "");
  const conversationId = /^[0-9a-f-]{36}$/i.test(rawConversation) ? rawConversation : undefined;

  // Çok sorulu sayfanın onaylı sorusu (3 Aralık 2026, Merkezi Kredi): kredisi onayda düştü, çözücü yeniden kesmez.
  const batchId = String(form.get("batchId") ?? "");
  const question = String(form.get("question") ?? "");
  const prepaid = SOLVE_BATCH_ID_RE.test(batchId) && SOLVE_QUESTION_RE.test(question) ? { batchId, question } : undefined;
  if (!uploaded && !documentId && text.length < MIN_TEXT) return errorResponse(400, "invalid_input");

  // El yazısı çözüm kontrolü (21 Kasım 2026): `teacher.v2` açıkken fotoğrafta öğrencinin satırları görülürse kontrol
  // kendiliğinden açılır; açık "check" isteği yalnız bayrak açıkken kabul edilir. Bayrak kapalıyken çözücü bugünkü gibi.
  const intent = parseSolveIntent(form.get("intent"));
  const checkEnabled = await isFeatureEnabled(service, TEACHER_V2_FLAG, userId).catch(() => false);
  if (checkIntentRefused(intent, checkEnabled)) {
    return NextResponse.json({ error: CHECK_UNAVAILABLE_MESSAGE, code: "check_unavailable" }, { status: 409 });
  }
  const loaded = await loadSolveImage(service, userId, picked);
  if (!loaded.ok) return NextResponse.json({ error: loaded.refusal.error, code: loaded.refusal.code }, { status: loaded.refusal.status });
  const imageDataUrl = loaded.imageDataUrl;
  const hasFile = Boolean(imageDataUrl);
  const work = studentWorkMode({ intent, enabled: checkEnabled, image: hasFile });

  const verdict = await moderate({ text, imageUrls: imageDataUrl ? [imageDataUrl] : [] });
  if (verdict.action !== "allow") {
    void recordAbuse({
      signal: "moderation",
      severity: verdict.action === "flag" ? "low" : "high",
      scope: "solve",
      userId,
      request,
      metadata: { categories: verdict.categories, outcome: verdict.action },
    });
  }
  if (verdict.action === "block" || verdict.action === "support") {
    return NextResponse.json({ error: verdict.message, code: "moderated" }, { status: 422 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: SolveEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // İstemci kapandı; iş sürer, kredi sonucu yine yazılır.
        }
      };
      // Sohbete kayıt ilk çözümle yapılır, denetimi beklemez: öğrenci hemen sonraki soruyu yazabilir ve o soru bu
      // sohbete düşer. Denetim çözümü düzeltirse kaydedilen metin de düzeltilir.
      const pending: Promise<unknown>[] = [];
      let saving: Promise<{ messageId: string } | null> | null = null;
      const saveFirst = (solution: Solution, note: string | undefined) => {
        const userMessage = savePhoto && text.includes(solution.question.trim()) && !solution.studentCheck
          ? "📷 Fotoğraftaki soru · " + text
          : solveUserLine(solution, text || undefined, hasFile) || text;
        const content = solutionMarkdown(solution, note);
        saving = saveSolveToChat(service, { userId, conversationId, userMessage, content })
          .catch(() => null)
          .then((saved) => {
            if (!saved) return null;
            emit({ type: "saved", conversationId: saved.conversationId, messageId: saved.messageId });
            if (saved.created && !savePhoto) {
              after(() => titleConversation(service, { userId, conversationId: saved.conversationId, message: userMessage, answer: content }));
            }
            return { messageId: saved.messageId };
          });
        pending.push(saving);
      };
      const saveRevision = (solution: Solution, note: string) => {
        if (!saving) return;
        pending.push(
          saving.then(async (saved) => {
            if (!saved) return;
            await service.from("messages").update({ content: solutionMarkdown(solution, note) })
              .eq("id", saved.messageId).eq("user_id", userId);
          }).catch(() => undefined),
        );
      };
      try {
        await runSolve({ service, userId, imageDataUrl, text: text || undefined, idempotencyKey: `solve:${userId}:${operationId}`, work, prepaid }, (event) => {
          emit(event);
          if (reviewable && (event.type === "solution" || event.type === "revised")) {
            const item = event.type === "solution" && event.status === "uncertain" ? null : solutionReviewItem(event.solution);
            const token = item ? signReviewToken({ userId, ref: operationId, item }) : null;
            if (token) emit({ type: "reviewable", token });
          }
          if (!toChat) return;
          if (event.type === "solution") saveFirst(event.solution, event.status === "uncertain" ? UNCERTAIN_NOTE : undefined);
          else if (event.type === "revised") saveRevision(event.solution, event.note);
        });
        await Promise.all(pending);
      } finally {
        try {
          controller.close();
        } catch {
          // zaten kapalı
        }
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
