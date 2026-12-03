import { NextResponse } from "next/server";
import { appleAppSiteAssociation, appleTeamId } from "@/lib/platform/universal-links";

export const dynamic = "force-dynamic";

/**
 * iOS Universal Links dosyası (4 Aralık 2026). `/.well-known/apple-app-site-association` adresinden servis edilir
 * (yönlendirme `next.config.ts`). Apple dosyayı uygulama kurulurken kendi CDN'inden çeker; yönlendirmesiz, uzantısız,
 * `application/json` olmalı. Team ID (`APPLE_TEAM_ID`) tanımlı değilse 404: yanlış kimlikli bir dosya doğrulamayı
 * günlerce önbellekte bozuk tutardı. Kurulum: `docs/delivery/MOBIL-MAGAZA-TESLIMAT.md`.
 */
export function GET() {
  const teamId = appleTeamId();
  if (!teamId) {
    return NextResponse.json({ error: "not_configured" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(appleAppSiteAssociation(teamId), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
  });
}
