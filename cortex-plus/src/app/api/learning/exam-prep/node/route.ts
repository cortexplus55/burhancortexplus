import { withUser } from "@/lib/api/guards";
import { handleNodeRequest } from "@/lib/learning/node/handler";

/**
 * Üretim çağrısı 90 saniye, doğrulama ve geçici 5xx yeniden denemesi buna eklenir.
 * Tavan 300 saniye: bir zaman aşımı, kısa bekleme ve tek yeniden deneme
 * fonksiyon kesilmeden biter. Platform varsayılanı keserse öğrenci 502 görür
 * ve kredi iade edilir, ders kayda geçmez.
 *
 * 3 Aralık 2026 (Merkezi Kredi): sunucunun imzalı önceden yazım isteği kalktı; hiçbir adım önceden üretilmez, içerik
 * öğrenci `Aç ({X} Kredi)` deyince üretilir.
 */
export const maxDuration = 300;

export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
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
