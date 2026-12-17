/*
  Telif bildirimi (G7, 17 Aralık 2026). Hak sahibi, "Sınıfla Paylaş" bağlantısıyla yayılan bir içeriğin kendi eserini
  izinsiz kullandığını bildirir. Yeni tablo yok: bildirim destek listesine (`support_requests`) önekiyle düşer, yönetim
  `/admin/destek`'te görür ve bağlantıdaki paylaşımı kapatır. Saf modül: metin, doğrulama ve bağlantıdan kod çıkarma.
*/
import { normalizeShareCode } from "@/lib/learning/class-share";

export const COPYRIGHT_SUBJECT_PREFIX = "[Telif bildirimi]";

export const COPYRIGHT_COPY = {
  title: "Telif bildirimi",
  lead: "Cortex Plus'ta paylaşılan bir içeriğin size ait bir eseri izinsiz kullandığını düşünüyorsanız bu formla bildirin. Bildirimi inceler, haklı bulursak paylaşımı kapatır ve size e-postayla döneriz.",
  statement: "Bu eserin hak sahibi ya da hak sahibi adına yetkili olduğumu ve bildirimdeki bilgilerin doğru olduğunu beyan ederim.",
  sent: "Bildiriminiz alındı. İnceleyip e-postanıza döneceğiz.",
  privacy: "Bildirimdeki adınız ve e-postanız yalnız bu bildirimi incelemek ve size dönmek için kullanılır.",
} as const;

export type CopyrightReportInput = {
  name: string;
  email: string;
  contentUrl: string;
  work: string;
  details: string;
  statement: boolean;
};

export function copyrightReportProblem(input: Partial<CopyrightReportInput>): string | null {
  if (!input.name || input.name.trim().length < 3) return "Adınızı ve soyadınızı yazın.";
  if (!input.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) return "Geçerli bir e-posta adresi yazın.";
  if (!input.contentUrl || input.contentUrl.trim().length < 8) return "Bildirdiğiniz içeriğin bağlantısını yazın.";
  if (!input.work || input.work.trim().length < 3) return "Size ait eserin adını yazın.";
  if (!input.statement) return "Beyanı onaylayın.";
  return null;
}

/** Bağlantıdaki paylaşım kodu (`/davet/<kod>`); yoksa null. */
export function shareCodeFromUrl(value: string | null | undefined): string | null {
  const match = String(value ?? "").match(/\/davet\/([A-Za-z0-9]{4,16})\b/);
  return match ? normalizeShareCode(match[1]) : null;
}

export function copyrightReportRecord(input: CopyrightReportInput): { subject: string; message: string } {
  const clip = (text: string, max: number) => text.trim().slice(0, max);
  return {
    subject: `${COPYRIGHT_SUBJECT_PREFIX} ${clip(input.work, 120)}`,
    message: [
      `Bildiren: ${clip(input.name, 120)} <${clip(input.email, 160)}>`,
      `İçerik: ${clip(input.contentUrl, 400)}`,
      `Eser: ${clip(input.work, 200)}`,
      input.details.trim() ? `Açıklama: ${clip(input.details, 2000)}` : null,
      "Beyan: hak sahibi ya da yetkili olduğunu ve bilgilerin doğru olduğunu beyan etti.",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
