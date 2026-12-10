/** Telefon bildirimi sınama kartının saf metinleri (L-1): sunucu ve kart aynı işlevi okur. */

export type PushTestPlatform = {
  platform: "ios" | "android";
  configured: boolean;
  devices: number;
  delivered: number;
  failed: number;
  removed: number;
  /** Sağlayıcının cevabı ("400 BadDeviceToken", "404 NOT_FOUND …"); başarıda boş. */
  reasons: string[];
};

/** Kartta tek satır: "iOS · 1 cihaz · 1 ulaştı" ya da "Android · 2 cihaz · 2 başarısız (404 NOT_FOUND)". */
export function pushTestLine(row: PushTestPlatform): string {
  const name = row.platform === "ios" ? "iOS" : "Android";
  if (!row.configured) return `${name} · kimlik bilgisi tanımlı değil`;
  if (!row.devices) return `${name} · bu hesapta kayıtlı cihaz yok`;
  const parts = [`${name} · ${row.devices} cihaz`];
  if (row.delivered) parts.push(`${row.delivered} ulaştı`);
  if (row.failed) parts.push(`${row.failed} başarısız`);
  if (row.removed) parts.push(`${row.removed} geçersiz anahtar silindi`);
  const reasons = row.reasons.length ? ` (${row.reasons.join("; ")})` : "";
  return `${parts.join(" · ")}${reasons}`;
}

export const PUSH_TEST_REASON_MESSAGE: Record<"not_configured" | "no_devices" | "no_table" | "error", string> = {
  not_configured: "APNs ve FCM kimlik bilgileri tanımlı değil; Vercel ortam değişkenlerine bak.",
  no_devices: "Bu hesapta kayıtlı telefon yok. Uygulamada giriş yapıp bildirim iznini verince anahtar kaydedilir.",
  no_table: "Cihaz anahtarı tablosu bulunamadı.",
  error: "Cihaz anahtarları okunamadı.",
};
