import { NextResponse } from "next/server";
import { isVersion } from "@/lib/platform/app-version";
import { buildMobileConfig } from "@/lib/platform/mobile-config";
import { loadAuthProviders } from "@/lib/auth/provider-settings";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { createServiceClient } from "@/lib/supabase/server";

/** U1 (17 Aralık 2026): kısa ilk açılışın genel bayrağı. */
const FIRST_RUN_SHORT_FLAG = "ui.v2.ilkdeneyim";

/** Bayrak okunamazsa (anahtar yok, veritabanı düştü) bugünkü 12 adım; uç asla düşmez. */
async function firstRunShortOn(): Promise<boolean> {
  try {
    return await isFeatureEnabled(createServiceClient(), FIRST_RUN_SHORT_FLAG, null);
  } catch {
    return false;
  }
}
import { nativePlatformFromUserAgent } from "@/lib/platform/native-ua";

export const dynamic = "force-dynamic";

/**
 * Mobil uygulamanın sürüm, bakım ve satın alma ayarı (4 Aralık 2026). Oturum istemez, yalnız okur:
 * `?platform=ios|android&version=1.0` (platform verilmezse tarayıcı kimliğinden). Kural `mobile-config.ts`te.
 * `/api/app/version` eski çağıranlar için aynen duruyor.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const param = url.searchParams.get("platform");
  const platform =
    param === "ios" || param === "android" ? param : nativePlatformFromUserAgent(request.headers.get("user-agent"));
  if (!platform) return NextResponse.json({ error: "invalid_platform" }, { status: 400 });
  const versionParam = url.searchParams.get("version");
  const version = isVersion(versionParam) ? versionParam.trim() : null;
  // Giriş sağlayıcıları Supabase'in ayar ucundan (5 dk önbellek; okunamazsa son bilinen, hiç bilinmiyorsa null).
  // U1: kısa ilk açılış (genel bayrak; misafirin oturumu yok). Okunamazsa bugünkü 12 adım.
  const [providers, firstRunShort] = await Promise.all([
    loadAuthProviders(),
    firstRunShortOn(),
  ]);
  return NextResponse.json(buildMobileConfig(platform, version, process.env, providers, { firstRunShort }), {
    headers: { "Cache-Control": "no-store" },
  });
}
