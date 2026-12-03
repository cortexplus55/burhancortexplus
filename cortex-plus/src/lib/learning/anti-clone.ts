/**
 * "Yeni Sorularla Üret" (3 Aralık 2026, Burhan'ın kilitli kuralı D, Anti-Clone): öğrenci bitirdiği testi, kartı,
 * doğru/yanlışı, yazılı denemeyi, dersi ya da podcast'i sıfırdan yeniden istediğinde o konunun bütün eski setlerinin
 * soru kökleri ve kavram özetleri (`previousQuestions`) üretim istemine gider. Yazar ve denetçi aynı kural metnini
 * (`ANTI_CLONE_RULE`, birebir) okur; kod da yalnız rakamı, özel adı ya da şık sırası değişmiş soruyu (`templateClone`)
 * eler. Ders, konu ya da terim adı taşımaz; yalnız metin.
 */
import { itemStems, normalizeItemText } from "@/lib/learning/item-dedup";

/** Burhan'ın birebir kural metni. Değiştirilmez; yazar ve denetçi aynen okur. */
export const ANTI_CLONE_RULE =
  "Önceki soruların yalnızca rakamlarını, kişi/nesne isimlerini veya şık sırasını değiştirerek aynı soru kalıbını " +
  "ASLA tekrar üretme; mutlaka konunun farklı alt başlıklarını, farklı yorum/analiz açılarını, farklı çeldirici " +
  "tuzaklarını ve özgün senaryoları test eden yepyeni sorular üret.";

/** Kodun yapı sorunu (yazar düzeltir ya da yerine yenisini yazar): önceki setin kalıp kopyası. */
export const ANTI_CLONE_ISSUE =
  "Önceki setteki bir öğenin kalıp kopyası (yalnız rakam, ad ya da sıra değişmiş): konunun başka bir alt başlığını " +
  "ya da başka bir açısını yoklayan yepyeni bir öğe yaz.";

/** İsteme giden en çok öğe sayısı (yeniden en eskiye; bu adımın setleri önce). */
export const PREVIOUS_QUESTIONS_MAX = 60;
/** Tek öğenin istemdeki en çok uzunluğu. */
export const PREVIOUS_QUESTION_CHARS = 220;
/** Listenin istemdeki toplam en çok uzunluğu (jeton bütçesi). */
export const PREVIOUS_QUESTIONS_TOTAL_CHARS = 7_000;

/** Tekrarsız, kısaltılmış, sınırlı liste (sıra korunur). Boş satır ve aynı metin (büyük/küçük harf duyarsız) düşer. */
export function limitPreviousQuestions(items: readonly string[] | null | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const raw of items ?? []) {
    const flat = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
    if (!flat) continue;
    const text = flat.length > PREVIOUS_QUESTION_CHARS ? `${flat.slice(0, PREVIOUS_QUESTION_CHARS - 1)}…` : flat;
    const key = normalizeItemText(text);
    if (!key || seen.has(key)) continue;
    if (total + text.length > PREVIOUS_QUESTIONS_TOTAL_CHARS) break;
    seen.add(key);
    out.push(text);
    total += text.length;
    if (out.length >= PREVIOUS_QUESTIONS_MAX) break;
  }
  return out;
}

const WRITER_TITLE =
  "ÖNCEKİ SETLER (öğrenci bu konuyu bitirdi ve yepyeni bir set istedi; bunlar bu konuda daha önce üretilen sorular ve " +
  "kavramlar, yeni sette hiçbiri tekrar etmez):";
const VERIFIER_TITLE = "ÖNCEKİ SETLER (yazarın gördüğü liste; yeni set bunlardan hiçbirinin kalıbını tekrar etmez):";

/**
 * İstem bloğu. Yazar: liste + "YENİ SET KURALI" (aynen). Denetçi: aynı liste + "Yazarın yeni set kuralı (aynen)" ve
 * kurala uymayan öğenin 'high' sorun olduğu. Hafif doğrulayıcı ("editor", kökü değiştiremez): aynı liste + kural (aynen)
 * ve önceki setin çeldirici tuzaklarını tekrar eden şıkları değiştirmesi. Liste boşsa boş metin: istem değişmez.
 */
export function previousQuestionsBlock(
  items: readonly string[] | null | undefined,
  role: "writer" | "verifier" | "editor",
  options: { verifierCode?: string } = {},
): string {
  const list = limitPreviousQuestions(items);
  if (!list.length) return "";
  const lines = list.map((text) => `- ${text}`).join("\n");
  if (role === "writer") return `${WRITER_TITLE}\n${lines}\nYENİ SET KURALI (zorunlu): ${ANTI_CLONE_RULE}`;
  if (role === "editor") {
    return (
      `${VERIFIER_TITLE}\n${lines}\nYazarın yeni set kuralı (aynen): ${ANTI_CLONE_RULE} Bir sorunun şıkları ÖNCEKİ ` +
      "SETLER'deki bir sorunun çeldirici tuzaklarını tekrar ediyorsa çeldiricileri aynı türden, farklı tuzaklarla " +
      "değiştir (kökü yine değiştirme; kalıp kopyası soruyu kod ayrıca eler)."
    );
  }
  const code = options.verifierCode ? ` "code" alanına '${options.verifierCode}' yaz.` : "";
  return (
    `${VERIFIER_TITLE}\n${lines}\nYazarın yeni set kuralı (aynen): ${ANTI_CLONE_RULE} ÖNCEKİ SETLER'deki bir öğeyi yalnız ` +
    `rakamını, kişi/nesne adını ya da şık sırasını değiştirerek tekrar eden öğe 'high' sorundur; problem alanına ` +
    `hangi önceki öğenin kalıbını taşıdığını yaz.${code}`
  );
}

/** Kalıp kökleri: sayılar, kısa ayırıcılar ve büyük harfle başlayan özel adlar düşer (yalnız kalıp kalsın). */
function frameStems(text: string): Set<string> {
  const proper = new Set<string>();
  for (const token of text.split(/[^\p{L}\p{N}]+/u)) {
    if (token.length >= 4 && /^\p{Lu}/u.test(token) && !/^[\p{Lu}\p{N}]+$/u.test(token)) {
      proper.add(token.toLocaleLowerCase("tr-TR").slice(0, 5));
    }
  }
  const out = new Set<string>();
  for (const stem of itemStems(text)) {
    if (stem.startsWith("#") || stem.startsWith("^")) continue;
    if (proper.has(stem)) continue;
    out.add(stem);
  }
  return out;
}

/**
 * Önceki bir sorunun kalıp kopyası mı: yalnız rakamı, özel adı (kişi), birkaç nesne adı ya da şık sırası değişmiş.
 * Ölçü: sayılar ve özel adlar düştükten sonra en az 5 ortak kök, iki yanda da en çok 2 farklı kök (nesne adları) ve
 * Jaccard ≥ 0,6. Kısa kökte (5'ten az ortak kök) karar verilmez: farklı kavramı soran kısa soru kopya sayılmaz.
 */
export function templateClone(left: string, right: string): boolean {
  if (!left.trim() || !right.trim()) return false;
  if (normalizeItemText(left) === normalizeItemText(right)) return true;
  const a = frameStems(left);
  const b = frameStems(right);
  let shared = 0;
  for (const stem of a) if (b.has(stem)) shared += 1;
  if (shared < 5) return false;
  if (a.size - shared > 2 || b.size - shared > 2) return false;
  return shared / (a.size + b.size - shared) >= 0.6;
}

/** Önceki setlerin kalıbını taşıyan öğeyi düşürür (sıra korunur). `previous` boşsa liste aynen döner. */
export function dropTemplateClones<T>(
  items: readonly T[],
  key: (item: T) => string,
  previous: readonly string[] | null | undefined,
): T[] {
  const list = (previous ?? []).filter((text) => typeof text === "string" && text.trim());
  if (!list.length) return [...items];
  return items.filter((item) => !list.some((other) => templateClone(key(item), other)));
}
