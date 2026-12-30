import { actionCreditCost, creditLabel } from "@/lib/credits/config";

/**
 * "Tahtada anlat" ekranının metinleri tek yerde (11 Aralık 2026). Yeni öğrenci metninde "yapay zekâ", "AI" ve rakip
 * adı yazılmaz; paket kilidi dili yok (Merkezi Kredi, 3 Aralık 2026). Kredisi `config.ts`'ten, kendi eylem koduyla:
 * "Hangi özellik kaç kredi?" tablosunda ayrı satır ("Tahtada anlat").
 */

/** Tahta dersinin kendi kredi eylem kodu (`board_lesson`; ayna satırı göç 20261211180000). */
export const BOARD_ACTION_CODE = "BOARD_LESSON_GENERATE" as const;

export function boardCredits(): number {
  return actionCreditCost(BOARD_ACTION_CODE) ?? 5;
}

export const BOARD_COPY = {
  title: "Tahtada anlat",
  chip: "Tahtada anlat",
  close: "Kapat",
  replay: "Baştan oynat",
  play: "Oynat",
  pause: "Duraklat",
  soundOn: "Sesi aç",
  soundOff: "Sesi kapat",
  soundMissing: "Bu örnekte ses yok",
  captionsOn: "Altyazıyı aç",
  captionsOff: "Altyazıyı kapat",
  speed: (speed: number) => `Hız ${speed.toLocaleString("tr-TR")}×`,
  more: "Diğer seçenekler",
  showAll: "Hepsini göster",
  png: "PNG olarak indir",
  share: "Hikâye kartı olarak paylaş",
  cram: "Sınav Sabahı Kağıdı'na ekle",
  cramAdded: "Sınav Sabahı Kağıdı'na eklendi",
  noteSaved: "Tahta notu hazırlığına kaydedildi",
  noteFailed: "Tahta notu şu an kaydedilemedi",
  askKicker: "Sıra sende",
  askInput: "Yukarıdan bir cevap seç",
  talking: "Öğretmen anlatıyor…",
  transcript: "Anlatımın metni",
  transcriptShow: "Anlatımın metnini göster",
  transcriptHide: "Anlatımın metnini gizle",
  transcriptEmpty: "Öğretmen konuştukça burada yazar.",
  askWrong: "Yanlış",
  endLine: "Şimdi beni kendi ders notlarınla dene",
  followPlaceholder: "Takip sorunu yaz",
  followSend: () => `Tahtada anlat · ${creditLabel(boardCredits())}`,
  generalBadge: "Genel bilgi",
  preparing: "Öğretmenin tahtayı hazırlıyor",
  demoKicker: "Örnek tahta · 0 Kredi",
  demoLink: "Tahta demosunu izle · 0 Kredi",
  refunded: "Kredin iade edildi.",
  failed: "Tahta bu sefer hazırlanamadı.",
  unconfirmed: "Kredi durumu doğrulanamadı. Tekrar denersen aynı işlem kontrol edilir.",
  retry: "Tekrar dene",
  checkPrevious: "Önceki işlemi kontrol et · Ücretsiz",
  openPrevious: "Son tahtayı aç · Ücretsiz",
  checking: "Önceki işlemin kontrol ediliyor",
  pending: "Tahtanın hazır olduğu henüz doğrulanmadı. Tekrar kontrol etmek kredi harcamaz.",
  missing: "İşlem henüz bulunamadı. Tekrar kontrol edebilir veya yeni bir tahta başlatabilirsin.",
  storageError: "İşlemi güvenle kaydedemedik. Tahta başlatılmadı. Cihazın depolama iznini kontrol et.",
  composerPlaceholder: "Ne anlatayım? Örnek: Hücre nasıl çalışır?",
  composeTitle: "Neyi tahtada anlatayım?",
  shortfall: "Bu tahta için kredin yetmiyor. Örnek tahtayı ücretsiz izleyebilirsin.",
  start: () => `Tahtada anlat · ${creditLabel(boardCredits())}`,
  fallbackKicker: "Düz anlatım",
  fallbackNote: "Tahta çizimi bu konuda hazırlanamadı; anlatımı Canlı Defter'de yazıyorum.",
  sharePngName: "cortex-plus-tahta.png",
} as const;

const boardId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Serbest dönüş URL'si alma. Hazırlığın sahipliği sayfada, düğüm erişimi ders açılırken denetlenir. */
export function boardExitHref(ownedPrep: string | null, node?: unknown): string {
  if (!ownedPrep || !boardId.test(ownedPrep)) return "/ogretmen";
  const path = "/deneme-sinavlari/" + ownedPrep;
  return typeof node === "string" && boardId.test(node) ? path + "/dugum/" + node : path;
}

/** Tahta sayfasının adresi (soru ve hazırlık bağlamıyla). */
export function boardHref(input: { question?: string | null; prepId?: string | null; source?: "cozum" | "pdf" | null; fromPath?: string | null } = {}): string {
  const params = new URLSearchParams();
  const question = input.question?.trim();
  if (question) params.set("soru", question.slice(0, 400));
  if (input.prepId) params.set("hazirlik", input.prepId);
  const node = input.fromPath?.split("/").at(-1);
  if (input.prepId && node && boardId.test(node) && boardExitHref(input.prepId, node) === input.fromPath) {
    params.set("dugum", node);
  }
  if (input.source) params.set("kaynak", input.source);
  const query = params.toString();
  return query ? `/tahta?${query}` : "/tahta";
}

/** Çözüm kartından tahtaya taşınan bağlam (sekme belleği; adres kısa kalsın). */
export const BOARD_SOLUTION_KEY = "cp:tahta:cozum";
