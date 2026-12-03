import { NextResponse } from "next/server";
import { errorResponse, withUser } from "@/lib/api/guards";
import { moderate } from "@/lib/ai/moderation";
import { recordAbuse } from "@/lib/abuse/record";
import { PHOTO_ABUSE_CODE, PHOTO_ABUSE_MESSAGE, photoAbuseBlocked } from "@/lib/billing/photo-abuse-guard";
import { loadSolveImage, pickSolveImage } from "@/lib/solve/solve-form-image";
import { detectQuestions } from "@/lib/solve/question-detect";
import { questionSolveCredits } from "@/lib/solve/multi-question";

/*
  Fotoğraftaki soruların kredisiz sayımı (3 Aralık 2026, Merkezi Kredi). Çözücüden ÖNCE çağrılır: birden çok soru
  varsa öğrenci soru sayısını ve toplam krediyi görüp onaylar ("2 soru bulundu · Toplam 4 Kredi"); tek soruysa fotoğraf
  doğrudan çözülür. Öğrenciden 0 Kredi; gider kullanım kaydına (`SOLVE_DETECT`). Model çağrısı düşerse ya da fotoğraf
  okunamazsa `state` "unknown"/"unreadable" döner ve istemci fotoğrafı doğrudan çözücüye verir (okunmayan fotoğrafın
  kredisini çözücü iade eder, okunamayan fotoğraf sayacını da çözücü tutar). Dakikada 12, günde 150.

  Cevap: { state: "ready" | "unknown" | "unreadable", numbers: string[], count, perQuestionCredits, totalCredits }
*/
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "solve-detect", limit: 12, dailyLimit: 150 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const form = await request.formData().catch(() => null);
  if (!form) return errorResponse(400, "invalid_input");
  const picked = pickSolveImage(form);
  if (!picked.ok) return NextResponse.json({ error: picked.refusal.error, code: picked.refusal.code }, { status: picked.refusal.status });
  if (!picked.uploaded && !picked.documentId) return errorResponse(400, "invalid_input");

  // Okunamayan fotoğraf döngüsündeki hesap sayımda da durur (çözücüyle aynı kapı; kredi çağrısı yok).
  if (await photoAbuseBlocked(service, userId)) {
    return NextResponse.json({ error: PHOTO_ABUSE_MESSAGE, code: PHOTO_ABUSE_CODE }, { status: 402 });
  }
  const loaded = await loadSolveImage(service, userId, picked);
  if (!loaded.ok) return NextResponse.json({ error: loaded.refusal.error, code: loaded.refusal.code }, { status: loaded.refusal.status });
  const imageDataUrl = loaded.imageDataUrl!;
  const note = String(form.get("text") ?? "").trim().slice(0, 400);

  const verdict = await moderate({ text: note, imageUrls: [imageDataUrl] });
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

  const detection = await detectQuestions({ service, userId, imageDataUrl, note: note || undefined });
  const numbers = detection?.readable ? detection.numbers : [];
  const state = !detection ? "unknown" : detection.readable ? "ready" : "unreadable";
  const perQuestionCredits = questionSolveCredits(1);
  return NextResponse.json(
    {
      state,
      numbers,
      count: numbers.length,
      perQuestionCredits,
      totalCredits: questionSolveCredits(Math.max(1, numbers.length)),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
