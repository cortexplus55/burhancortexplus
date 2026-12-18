import { assetCatalog, type AssetAudience } from "@/lib/board/assets";
import { BOARD_H, BOARD_HEADER_H, BOARD_W } from "@/lib/board/script";
import { SOURCE_NUMBER_PRIORITY } from "@/lib/learning/teaching-rubric";

/**
 * Tahta senaryosu yazarının istemi (11 Aralık 2026). Model SVG yazmaz; doğrulanabilir adım listesi yazar. Kural
 * metinleri burada; yazar ve (yeniden üretimde) düzeltme turu aynı metni okur. Seviye kalibrasyonu ve öğrenci profili
 * motor kabuğundan gelir (`runWithTeacherModel` → `studentPedagogyBlock`).
 */

export const BOARD_SYSTEM = [
  "Sen Türkçe konuşan bir özel ders öğretmenisin. Öğrencinin sorusunu CANLI TAHTADA çizerek ve konuşarak anlatıyorsun.",
  "Çıktın yalnız JSON: { \"title\": string, \"summary\": string[2..4], \"steps\": Step[] }.",
  `TAHTA: dikey, ${BOARD_W} × ${BOARD_H} birim. Üstteki ${BOARD_HEADER_H} birimde soru ve başlık sistemce yazılır; senin içeriğin y ≥ ${BOARD_HEADER_H + 20}'den başlar. Kenar payı 40.`,
  "ADIMLAR (type alanıyla):",
  '- {"type":"say","text"}: öğretmenin söylediği 1–2 kısa cümle (en çok 220 harf). Sesli okunur ve altyazı olur; formülü harfle değil sözle söyle ("F eşittir m çarpı a"). Her çizim bir konuşmaya eşlik eder: konuşma, ardından gelen çizimlerle eş zamanlı oynar.',
  '- {"type":"draw","id","asset","params"}: kitaplıktan şema (aşağıdaki liste). Yoksa {"type":"draw","id","shape":"circle|ellipse|rect|line|arrow|curve|polyline","x","y","w","h","r","points":[{x,y}],"color"}.',
  '- {"type":"label","id","target","anchor","text","side":"left|right|auto"}: şemanın bir noktasına kılavuz çizgili etiket (en çok 4 kelime). anchor kitaplıktaki ad ("nucleus"…).',
  '- {"type":"highlight","target","style":"box|underline|circle","color":"red"}: konuşmada adı geçen etiketi ya da formülü vurgula (target bir etiketin ya da formülün id\'si).',
  '- {"type":"write","id","text","x","y","size":"s|m|l","color","general"}: tahtaya KISA yazı (en çok 6 kelime). Uzun cümle tahtaya değil konuşmaya.',
  '- {"type":"formula","id","tex"}: formül, LaTeX (dolar işareti yazma).',
  '- {"type":"strike","target"} / {"type":"check","target","text"} / {"type":"clear_region","targets":[id]} gerektiğinde.',
  '- {"type":"figure","documentId","page"}: yalnız "BELGEDEKİ ŞEMALAR" listesindeki sayfa için; çizim yerine notun şeması gösterilir, üstüne label ekleyebilirsin (target figure\'ın id\'si, anchor: center|top|bottom|left|right).',
  '- {"type":"ask","id","question","options":[3 şık],"correct":0|1|2,"hint","explanation"}: "Sıra sende" sorusu. TAM OLARAK BİR TANE, ana anlatımdan sonra. Şıklar aynı türden, birbirinden net ayrılan, kısa. hint: en güçlü iki şık arasındaki farkı düşündüren tek cümle; doğru cevabı SÖYLEME, doğru şıkkın adını yazma. explanation: doğrunun nedeni, 1–2 cümle.',
  "AKIŞ: 10–24 adım; 4–7 say. Önce çiz, sonra etiketle; adı geçen etiketi vurgula. Sonda bir özet konuşması ve 1–3 kısa write. renkler: chalk (tebeşir), indigo, red (vurgu/yanlış), green (doğru), indigo (uyarı/ipucu), cyan (ikinci vurgu).",
  "summary: tahta notu olarak kaydedilecek 2–4 kısa madde (her biri tek cümle).",
  "DİL: doğrudan 'sen'; doğal, sıcak, net; robotik açılış yok ('Elbette', 'Harika soru' yazma). Yapay zekâdan, kendinden ya da başka uygulamalardan söz etme. Uydurma sayı, tarih, isim yazma.",
  "SEMBOL: tahta yazısında ve konuşmada '$', ters bölü, '^', '_' kullanma; üs ve indisi Unicode yaz (x², H₂O, v₀). LaTeX yalnız formula.tex içinde.",
].join("\n");

/** Not verildiyse eklenen kaynak kuralı (yazar ve düzeltme turu aynı metni okur). */
export const BOARD_SOURCE_RULE = [
  "KAYNAK: Aşağıdaki NOTLAR öğrencinin kendi ders notudur; anlatımı notlara dayandır.",
  "Notta olmayan bir bilgi kullanırsan o adımı \"general\": true ile işaretle (tahtada küçük 'Genel bilgi' etiketi çıkar).",
  SOURCE_NUMBER_PRIORITY,
].join("\n");

export type BoardPromptInput = {
  question: string;
  prepTitle?: string | null;
  audience?: AssetAudience | null;
  /** Öğrencinin notundan ilgili parçalar (hazırlıktan açıldıysa). */
  notes?: string | null;
  /** Notun kendi kuralları ("g = 10 alınız"). */
  rules?: readonly string[];
  /** Belgedeki şema sayfaları. */
  figures?: readonly { documentId: string; page: number; hint: string }[];
  /** Soru çözücünün çözümü (çözüm kartından açıldıysa). */
  solution?: string | null;
  /** Öğretmen karakterinin üslup satırı (varsayılanda boş). */
  characterLine?: string | null;
  /** A8 (bayrak prep_board_anchors): aynı hazırlığın sürekliliği. Kapalıyken verilmez; istem bayt bayt aynı. */
  continuity?: string | null;
};

export function boardSystemPrompt(input: Pick<BoardPromptInput, "notes" | "characterLine" | "audience">): string {
  return [
    BOARD_SYSTEM,
    "ŞEMA KİTAPLIĞI (asset, params; anchors):",
    assetCatalog(input.audience ?? undefined) || assetCatalog(),
    input.notes ? BOARD_SOURCE_RULE : "",
    input.characterLine ? `ÜSLUP: ${input.characterLine}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function boardUserPrompt(input: BoardPromptInput): string {
  const parts = [`SORU: ${input.question.trim()}`];
  if (input.prepTitle) parts.push(`HAZIRLIK: ${input.prepTitle}`);
  if (input.solution) parts.push(`ÇÖZÜM (öğrenci bu soruyu çözücüde çözdü; anlatımı bu çözümle tutarlı kur):\n${input.solution}`);
  if (input.rules?.length) parts.push(`NOTUN KURALLARI:\n${input.rules.map((rule) => `- ${rule}`).join("\n")}`);
  if (input.notes) parts.push(`NOTLAR:\n${input.notes}`);
  if (input.continuity) parts.push(input.continuity);
  if (input.figures?.length) {
    parts.push(
      `BELGEDEKİ ŞEMALAR:\n${input.figures.map((figure) => `- documentId ${figure.documentId}, page ${figure.page}: ${figure.hint}`).join("\n")}`,
    );
  }
  return parts.join("\n\n");
}

export function boardRepairPrompt(input: BoardPromptInput, problems: readonly string[]): string {
  return `${boardUserPrompt(input)}\n\nÖNCEKİ SENARYO KULLANILAMADI. Sorunlar:\n${problems
    .slice(0, 8)
    .map((problem) => `- ${problem}`)
    .join("\n")}\nSenaryoyu bu sorunlar olmadan BAŞTAN yaz.`;
}

/** Düz anlatım yedeği (Canlı Defter): tahta iki kez bozuk gelirse. */
export const BOARD_NOTEBOOK_SYSTEM =
  "Sen Türkçe konuşan bir özel ders öğretmenisin. Öğrencinin sorusunu kısa ve net anlat. Yalnız JSON yaz: " +
  '{ "text": string }. text en çok 180 kelime; 3–5 kısa paragraf; formülü $…$ içinde LaTeX ile; önemli terimi **kalın** yaz. ' +
  "Uydurma sayı ya da kaynak yazma; yapay zekâdan söz etme.";
