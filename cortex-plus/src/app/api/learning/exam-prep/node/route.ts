import { NextResponse, after } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { errorResponse, withUser } from "@/lib/api/guards";
import { handleNodeRequest } from "@/lib/learning/node/handler";
import { FIRST_LESSON_PREFETCH_HEADER, verifyFirstLessonPrefetchToken } from "@/lib/learning/first-lesson-prefetch";

/**
 * Üretim çağrısı 90 saniye, doğrulama ve geçici 5xx yeniden denemesi buna eklenir.
 * Tavan 300 saniye: bir zaman aşımı, kısa bekleme ve tek yeniden deneme
 * fonksiyon kesilmeden biter. Platform varsayılanı keserse öğrenci 502 görür
 * ve kredi iade edilir, ders kayda geçmez.
 *
 * 3 Aralık 2026 (Merkezi Kredi): sunucunun imzalı önceden yazım isteği kalktı; içerik öğrenci `Aç ({X} Kredi)` deyince
 * üretilir. TEK istisna (10 Aralık 2026, T-2): hesabın ilk hazırlığının ilk dersi kurulumdan sonra imzalı iç istekle
 * önden yazılır (`first-lesson-prefetch.ts`). İstek hemen kabul edilir, ders yanıttan sonra bu fonksiyonun kendi
 * süresiyle yazılır; çağıran beklemez.
 */
export const maxDuration = 300;

export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  const prefetchHeader = request.headers.get(FIRST_LESSON_PREFETCH_HEADER);
  if (prefetchHeader !== null) {
    const caller = verifyFirstLessonPrefetchToken(prefetchHeader);
    if (!caller) return errorResponse(401, "AUTH_REQUIRED");
    const body = await request.json().catch(() => null);
    const nodeId = body && typeof body === "object" ? (body as { nodeId?: unknown }).nodeId : null;
    // İmza tek düğüm içindir: gövde başka bir düğümü yazdıramaz.
    if (nodeId !== caller.nodeId) return errorResponse(403, "forbidden");
    after(async () => {
      const result = await handleNodeRequest({ userId: caller.userId, service: createServiceClient() }, body, {
        origin,
        prefetch: true,
      }).catch((error: unknown) => {
        console.error("first_lesson_prefetch_failed", { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
        return null;
      });
      if (result && result.status >= 400) console.error("first_lesson_prefetch_failed", { status: result.status });
    });
    return NextResponse.json({ ok: true, accepted: true }, { status: 202 });
  }

  // Server-Timing (3 Kasım 2026): sonraki istekler (progress, check, finish) de ölçülür; üretim yanıtının kendi başlığı korunur.
  const startedAt = performance.now();
  const guard = await withUser(request, { scope: "exam-prep-node", limit: 16 });
  if (!guard.ok) return guard.response;
  const authMs = performance.now() - startedAt;
  const body = await request.json();
  const response = await handleNodeRequest(guard.ctx, body, { origin });
  const action = body && typeof body === "object" && typeof (body as { action?: unknown }).action === "string" ? (body as { action: string }).action : "start";
  const entry = `auth;dur=${authMs.toFixed(1)}, node;desc="${action.replace(/[^a-z_-]/gi, "").slice(0, 24)}";dur=${(performance.now() - startedAt).toFixed(1)}`;
  const existing = response.headers.get("Server-Timing");
  response.headers.set("Server-Timing", existing ? `${existing}, ${entry}` : entry);
  return response;
}
