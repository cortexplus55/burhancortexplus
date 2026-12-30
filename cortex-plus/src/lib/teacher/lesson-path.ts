import type { ChatAction } from "@/lib/ai/chat-material-link";

/*
  "Bu PDF'i ders yoluna dönüştür" / "8. Sınıf Fen - DNA ve Genetik Kod ders yolu oluştur" (30 Kasım 2026, ürün sahibinin
  kararı: onay kartı → hazır kurulum). Sohbet düz metin plan yazıp bırakmaz: cevabın altında tek düğme kurulum
  sihirbazını dosya ekli (`?documentId=`, dosya yeniden yüklenmez, konular çıkarılır) ya da konu yazılı (`?istem=`,
  sohbetle kurulum) açar; öğrenci sınav tarihini onaylar ve yeni yoluna girer. Saf ve modelsiz.
*/

const fold = (text: string) => text.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();

const PATH_RE = /(?:ders|çalışma)\s+yol(?:u|una|unu|uma)?|yol(?:a|una)\s+(?:dönüştür|çevir)|hazırlık\s+(?:kur|oluştur)/u;
const MAKE_RE = /oluştur|dönüştür|çevir|hazırla|kur\b|kurar|yap|çıkar|istiyorum/u;

export const GENERAL_PDF_PROMPT = "Bu PDF’yi sınavsız öğrenmek istiyorum. İlk konuyu anlat, bir örnek göster. Sonra benim seçimimi bekle.";

export function noExamRequested(message: string) {
  return /s[ıi]navs[ıi]z|s[ıi]nav (?:istemiyorum|olmadan|yok)|s[ıi]nav[ıi]m yok|tarihsiz|tarih (?:sorma|istemiyorum|olmadan)|testsiz|test istemiyorum|no (?:test|quiz|exam)/u.test(fold(message));
}

export function lessonPathRequested(message: string): boolean {
  const text = fold(message);
  return !noExamRequested(text) && PATH_RE.test(text) && MAKE_RE.test(text);
}

export const PATH_FROM_FILE_LABEL = "🧭 Bu Dosyadan Ders Yolu Oluştur ve Aç";
export const PATH_FROM_TOPIC_LABEL = "🧭 Bu Konudan Ders Yolu Oluştur ve Aç";

/** Kurulumun ilk mesajı en çok 300 karakter (sihirbazın `istem` sınırı). */
const PROMPT_MAX = 300;

export function lessonPathAction(input: { documentId?: string | null; fileName?: string | null; message: string }): ChatAction {
  if (input.documentId) {
    return {
      kind: "path",
      label: PATH_FROM_FILE_LABEL,
      context: input.fileName?.trim() ? input.fileName.trim().slice(0, 80) : "Yüklediğin dosya",
      href: `/deneme-sinavlari/olustur?documentId=${encodeURIComponent(input.documentId)}`,
    };
  }
  const prompt = input.message.replace(/\s+/g, " ").trim().slice(0, PROMPT_MAX);
  return {
    kind: "path",
    label: PATH_FROM_TOPIC_LABEL,
    context: "Kurulum bu konuyla açılır",
    href: `/deneme-sinavlari/olustur?istem=${encodeURIComponent(prompt)}`,
  };
}

export function lessonPathTurnLine(fromFile: boolean): string {
  const source = fromFile ? "yüklediği dosyadan" : "yazdığı konudan";
  return (
    `DERS YOLU — BU TUR (kesin): Öğrenci ${source} gerçek bir ders yolu istiyor. Sohbete düz metin plan, gün gün ` +
    "program ya da konu listesi YAZMA. Cevabın altında tek bir düğme var: basınca kurulum " +
    (fromFile ? "dosya ekli açılır (dosya yeniden yüklenmez), konular dosyadan çıkarılır" : "bu konuyla açılır") +
    ", öğrenci yalnız sınav tarihini onaylar ve yeni çalışma yoluna girer. 2-3 kısa cümleyle ne olacağını söyle" +
    (fromFile ? " (istersen dosyadaki ana konulardan en çok üçünü kaynaktan an)" : "") +
    " ve öğrenciyi düğmeye yönlendir."
  );
}

/** İstemcide dosya eklenince doğrudan gösterilen kart (model çağrısı yok). */
export function lessonPathCardText(fileName: string | null): string {
  const name = fileName?.trim() ? `«${fileName.trim()}»` : "Bu dosya";
  return (
    `${name} için gerçek bir ders yolu kuralım. Aşağıdaki düğmeye basınca kurulum dosya ekli açılır; konular dosyadan ` +
    "çıkarılır, sen yalnız sınav tarihini onaylarsın ve yoluna girersin."
  );
}
