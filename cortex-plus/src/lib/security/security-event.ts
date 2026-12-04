import "server-only";
import { NextResponse } from "next/server";
import { hashIp, recordAbuse, requestIp, type AbuseSeverity } from "@/lib/abuse/record";

/**
 * Şüpheli hareket kaydı (güvenlik denetimi, 4 Aralık 2026).
 *
 * Yetkisiz yönetim erişimi, geçersiz ödeme/mağaza bildirimi imzası, anahtarsız zamanlanmış iş çağrısı ve başka
 * siteden gelen yazma isteği iki yere yazılır:
 *   1. Yapısal sunucu günlüğü (`security_event`): Vercel günlüğünde aranabilir.
 *   2. `abuse_events` (yönetim → Kötüye kullanım): aynı kimlik ve kapsam saatte bir kez (`recordAbuse`).
 *
 * Hiçbir koşulda şifre, anahtar, belirteç, çerez, istek gövdesi ya da ham IP yazılmaz: IP tek yönlü özetlenir,
 * yalnız yolun adı ve olayın türü kalır. Kayıt düşerse çağıran istek düşmez.
 */

export type SecurityEventKind = "invalid_signature" | "admin_denied" | "cron_denied" | "cross_origin_blocked";

const SEVERITY: Record<SecurityEventKind, AbuseSeverity> = {
  invalid_signature: "high",
  admin_denied: "medium",
  cron_denied: "medium",
  cross_origin_blocked: "medium",
};

/** Günlüğe yazılabilecek güvenli üst veri: kısa metin, sayı ya da mantıksal değer. */
type SafeMeta = Record<string, string | number | boolean | null>;

/** Yolun yalnız adı (sorgu dizesi, belirteç taşıyabileceği için yazılmaz). */
export function safePath(request: Request | undefined): string | null {
  if (!request) return null;
  try {
    return new URL(request.url).pathname.slice(0, 120);
  } catch {
    return null;
  }
}

/** Üst verideki uzun ya da sır gibi görünen değerleri kırpar (kod değişse de sızıntı olmasın). */
export function sanitizeMeta(meta: SafeMeta = {}): SafeMeta {
  const out: SafeMeta = {};
  for (const [key, value] of Object.entries(meta)) {
    if (/secret|token|key|password|pass|hash|cookie|authorization|signature/i.test(key)) continue;
    out[key] = typeof value === "string" ? value.slice(0, 80) : value;
  }
  return out;
}

export function logSecurityEvent(
  kind: SecurityEventKind,
  input: { request?: Request; scope: string; userId?: string | null; metadata?: SafeMeta } = { scope: "-" },
): void {
  const metadata = sanitizeMeta(input.metadata);
  try {
    console.warn(
      "security_event",
      JSON.stringify({
        kind,
        scope: input.scope,
        path: safePath(input.request),
        user: input.userId ?? null,
        ip: hashIp(input.request ? requestIp(input.request) : null),
        ...metadata,
      }),
    );
  } catch {
    /* günlük yazılamadı: isteği etkilemez */
  }
  void recordAbuse({
    signal: kind,
    severity: SEVERITY[kind],
    scope: input.scope,
    userId: input.userId ?? null,
    request: input.request,
    metadata: { ...metadata, path: safePath(input.request) },
  });
}

/** Anahtarsız ya da yanlış anahtarlı zamanlanmış iş çağrısı: kayıt + 401. */
export function cronDenied(request: Request, scope: string, body: Record<string, unknown> = { error: "unauthorized" }) {
  logSecurityEvent("cron_denied", { request, scope });
  return NextResponse.json(body, { status: 401 });
}
