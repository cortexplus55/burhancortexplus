import { APP_PACKAGE_ID } from "@/lib/platform/app-version";

/**
 * Evrensel bağlantılar (iOS Universal Links, Android App Links; 4 Aralık 2026). Saf; `/.well-known/` uçları ve
 * sınavlar okur.
 *
 * Uygulama yüklüyse `cortexplus.app` bağlantısı (davet `?ref=`, sınıf paylaşımı `/davet/<kod>`, kampüs afişi QR'ı,
 * e-posta doğrulaması) doğrudan uygulamada açılır. Web'de kalması gerekenler dışarıda: ödeme sayfaları (uygulamada web
 * ödemesi yok), veli ödeme bağlantısı (veliye gider), tanıtım sayfaları (web fiyatını anlatır), yönetim, API ve
 * OAuth dönüşü.
 *
 * Android tarafı (`AndroidManifest.xml`) dışarıda bırakma yazamaz; orada yalnız aşağıdaki öneklerin listesi var
 * (`ANDROID_APP_LINK_PREFIXES`), ikisi bekçiyle eşit tutulur.
 */

/** Apple Team ID (10 karakter, Apple Developer → Membership). Yoksa iOS dosyası 404 döner. */
export function appleTeamId(env: Record<string, string | undefined> = process.env): string | null {
  const id = env.APPLE_TEAM_ID?.trim().toUpperCase();
  return id && /^[A-Z0-9]{10}$/.test(id) ? id : null;
}

/** Uygulamada değil web'de açılacak yollar (iOS'ta `exclude`). */
export const WEB_ONLY_LINK_PATTERNS = [
  "/odeme/*",
  "/veli-odeme/*",
  "/pay",
  "/pay/*",
  "/fiyatlandirma",
  "/ozellikler",
  "/sinav-hazirligi",
  "/*-hazirlik",
  "/ders/*",
  "/rehber/*",
  "/admin",
  "/admin/*",
  "/api/*",
  "/auth/callback",
  "/e2e/*",
] as const;

/** Uygulamada açılacak yollar (Android `pathPrefix` ve iOS dahil listesi; "/" tam kök, davet `?ref=` dahil). */
export const ANDROID_APP_LINK_PREFIXES = [
  "/kayit",
  "/giris",
  "/davet/",
  "/hazirlik-davet/",
  "/duello/",
  "/deneme-sinavlari",
  "/ogretmen",
  "/soru-coz",
  "/araclar",
  "/dokumanlar",
  "/ilerleme",
  "/ornek",
  "/auth/confirm",
  "/sifre-yenile",
] as const;

export type AppleAppSiteAssociation = {
  applinks: { details: { appIDs: string[]; components: Record<string, unknown>[] }[] };
  webcredentials: { apps: string[] };
};

export function appleAppSiteAssociation(teamId: string): AppleAppSiteAssociation {
  const appId = `${teamId}.${APP_PACKAGE_ID}`;
  return {
    applinks: {
      details: [
        {
          appIDs: [appId],
          components: [
            ...WEB_ONLY_LINK_PATTERNS.map((pattern) => ({ "/": pattern, exclude: true, comment: "web'de kalır" })),
            { "/": "/", comment: "ana sayfa ve davet (?ref=)" },
            ...ANDROID_APP_LINK_PREFIXES.map((prefix) => ({ "/": `${prefix}*` })),
          ],
        },
      ],
    },
    // Kayıtlı şifrenin uygulamada da önerilmesi (iOS Parola otomatik doldurma).
    webcredentials: { apps: [appId] },
  };
}
