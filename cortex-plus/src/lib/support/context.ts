export const HELP = {
  lesson: ["Ders", "Ses gelmiyorsa medya sesini ve çıkış aygıtını kontrol et. Yanıtını yazarak da sürdürebilirsin."],
  exam: ["Deneme ve hazırlık", "İşaretlediğin soruları soru haritasında kontrol et. Kayıt uyarısı varsa sayfayı kapatmadan bağlantını denetle."],
  upload: ["Belge yükleme", "Okunamayan sayfaların netliğini kontrol et. Varsa parolayı kaldırıp belgeyi yeniden seç."],
  podcast: ["Podcast", "Ses çıkışını kontrol edip oynatıcıyı duraklat ve yeniden başlat."],
  account: ["Hesap", "Giriş yaptığın hesabı kontrol et. Parola veya doğrulama kodunu kimseyle paylaşma."],
  billing: ["Ödeme ve krediler", "İşlem bekliyorsa yeniden satın almadan önce ödeme geçmişini kontrol et."],
  general: ["Uygulama", "Bağlantını kontrol et. Kaydedilmemiş yanıtın varsa ekranı açık tut."],
} as const;
export type Area = keyof typeof HELP;
export function helpArea(path: string): Area {
  switch (path.split(/[?#]/)[0].split("/")[1]) {
    case "ogretmen": case "ders": case "soru-coz": return "lesson";
    case "sinav-hazirligi": case "deneme-sinavlari": return "exam";
    case "yukle": case "dokumanlar": return "upload";
    case "sinav-radyosu": case "podcast": return "podcast";
    case "profil": case "ayarlar": case "hesap-guvenligi": return "account";
    case "krediler": case "fiyatlandirma": case "odeme": return "billing";
    default: return "general";
  }
}
export type Diagnostic = { size: "telefon" | "tablet" | "bilgisayar"; online: boolean };
export const MARKER = "\n\n[CP-Destek] ";
export type Evidence = { diagnostic?: Diagnostic; layout?: string };
export function withEvidence(message: string, evidence: Evidence) {
  if (!evidence.diagnostic && !evidence.layout) return message;
  return message + MARKER + JSON.stringify(evidence);
}
export function supportGroups(rows: { subject: string }[]) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = row.subject.trim().toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  return [...totals.entries()].filter(([, count]) => count >= 2).sort((a,b) => b[1] - a[1]);
}
