import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/guards";
import { consentStatusFrom } from "@/lib/legal/consent-evidence";
import { loadConsentRows } from "@/lib/legal/record-consent";
import { REQUIRED_CONSENT_KEY } from "@/lib/legal/versions";
import { loadSafetyConsent } from "@/lib/legal/safety-consent";

export const dynamic = "force-dynamic";

/**
 * Öğrencinin bugünkü metinlere onayı tam mı (7 Kasım 2026, uyum paketi). Onay kapısı girişten sonra bir kez sorar;
 * aynı sürümü onaylamış öğrenciye bir daha bir şey göstermez. Okunamazsa `ok: false`: kapı açılmaz, öğrenci bir
 * veritabanı hatası yüzünden kilitlenmez.
 */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "consent-status", limit: 60 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const [rows, safety] = await Promise.all([loadConsentRows(service, userId), loadSafetyConsent(service, userId)]);
  if (!rows) return NextResponse.json({ ok: false }, { headers: { "Cache-Control": "no-store" } });
  // Güvenlik kaydı için açık rıza (17 Aralık 2026): hiç sorulmamışsa kapı bir kez sorar; okunamazsa sormaz.
  return NextResponse.json(
    { ok: true, key: REQUIRED_CONSENT_KEY, ...consentStatusFrom(rows), safetyAsk: safety === "unknown" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
