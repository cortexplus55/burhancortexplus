import { calloutOf, quoteBlockText } from "@/lib/markdown-core";

/*
  P5 (17 Aralık 2026, denetim planı): öğretmenin yüzü ve tek kartlı cevap. Hepsi `teacher_face` bayrağının arkasında
  (varsayılan kapalı, kişi bazlı pilot); kapalıyken sohbet bugünkü gibi.

  Bayrak açıkken:
  - sohbetin başında seçili öğretmenin yüzü ve adı, öğretmen yanıtlarında küçük yüz (görsel yoksa harfli yuvarlak);
  - bir yanıtta en çok BİR zengin kart (benzetme, formül/kural, nottan örnek, öğretim kutuları, "Akılda kalsın");
    gerisi "Daha fazla göster" zayıf hapının arkasında. Hesap adımlarındaki `$$` formüller içeriktir, kart sayılmaz;
    öğrencinin yanıtladığı yoklama kartı da sayılmaz (sorudur);
  - teacher.v2 açıksa v3 görünümü hazırlık sohbetinde de;
  - Bilge'nin üslup satırı yazılı öğretmenin istemine girer (bayrak kapalıyken Bilge'nin istemi bugünkü gibi boş).
*/
export const TEACHER_FACE_FLAG = "teacher_face";

/** Bir yanıtta görünen en çok zengin kart (bayrak açıkken). */
export const RICH_CARD_LIMIT = 1;

export const MORE_CARDS_LABEL = "Daha fazla göster";
export const FEWER_CARDS_LABEL = "Daha az göster";

/**
 * Yanıt gövdesindeki öğretim kutularından (alıntı satırıyla başlayan etiketli bloklar) yalnız ilk `budget` tanesi
 * yerinde kalır; öbürleri sırayla `more`a taşınır. Kod bloğunun içindeki ">" satırı kutu sayılmaz; etiketsiz alıntı
 * sade alıntıdır, kart sayılmaz. Metne dokunulmaz, yalnız kutular yer değiştirir.
 */
export function limitRichCards(body: string, budget: number): { body: string; more: string[]; cards: number } {
  const lines = body.split("\n");
  const kept: string[] = [];
  const more: string[] = [];
  let cards = 0;
  let fenced = false;
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced || !/^\s*>/.test(line)) {
      kept.push(line);
      index += 1;
      continue;
    }
    let end = index;
    while (end < lines.length && /^\s*>/.test(lines[end] ?? "")) end += 1;
    const run = lines.slice(index, end);
    const inner = quoteBlockText(run.join("\n"));
    const isCard = inner !== null && calloutOf(inner) !== null;
    if (isCard) {
      cards += 1;
      if (cards > Math.max(0, budget)) more.push(run.join("\n"));
      else kept.push(...run);
    } else {
      kept.push(...run);
    }
    index = end;
  }
  const text = more.length ? kept.join("\n").replace(/\n{3,}/g, "\n\n").trim() : body;
  return { body: text, more, cards };
}

/** Kartın nerede çizildiği: yerinde, "Daha fazla göster"in arkasında ya da hiç. */
export type CardSlot = "main" | "more" | "none";

/**
 * Yanıttaki kartlara sırayla yer verir: ilk `limit` tanesi yerinde, gerisi arkada. `remaining` gövdedeki kutulara
 * kalan yer, `consume` gövdede yerinde kalan kutu sayısını düşer.
 */
export function cardSlots(limit: number) {
  let used = 0;
  return {
    take(present: boolean): CardSlot {
      if (!present) return "none";
      if (used < limit) {
        used += 1;
        return "main";
      }
      return "more";
    },
    remaining: () => Math.max(0, limit - used),
    consume(count: number) {
      used += Math.max(0, count);
    },
  };
}
