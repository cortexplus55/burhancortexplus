/**
 * Doğru/yanlış seti kalitesi (28 Ekim 2026) — ders bağımsız, yalnız ölçü.
 *
 * Canlı setlerde aynı bilgi iki kez soruluyordu: "X, Y'dir" (doğru) ile hemen ardından "X, Y değildir"
 * (yanlış), ya da yanlış önermenin doğru hâli setteki başka bir doğru önermenin kendisiydi. Öğrenci
 * ikinci önermeyi düşünmeden cevaplıyor, set 8 yerine 6 bilgi yokluyordu. Kod önermeyi yeniden yazmaz;
 * yalnız aynı alt bilgiyi ya da aynı yanılgıyı yoklayan ikinci önermeyi kabul etmez, motor eksik kadar
 * yenisini ister.
 */

export type TrueFalseLike = {
  text: string;
  correct: boolean;
  explanation: string;
  correctedStatement?: string;
  misconceptionTag?: string;
};

/** İki önerme bu kadar ortak içerik sözcüğü taşıyorsa aynı alt bilgiyi yokluyordur. */
export const TF_SAME_FACT_OVERLAP = 0.75;

/** Olumsuzluk ve bağlaç sözcükleri: "Y'dir" ile "Y değildir" aynı bilgidir. */
const NEUTRAL = new Set([
  "degil", "degildir", "yok", "yoktur", "var", "vardir", "ve", "ile", "veya", "ya", "da", "de", "ki", "bir",
  "bu", "su", "o", "her", "icin", "gibi", "en", "daha", "cok", "az", "olarak", "olan", "olur", "olmaz",
  "eder", "etmez", "ise", "dir", "dir.", "tir", "dur", "tur", "mi", "mu",
]);

function fold(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[*_`=]/g, "")
    .replace(/[^a-z0-9%.,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Önermenin içerik anahtarları. Türkçe ekler kök karşılaştırmasını bozmasın diye sözcüğün ilk
 * altı harfi alınır ("bağlanır" / "bağlanmaz" → "baglan"); sayılar olduğu gibi kalır.
 */
export function factKeys(text: string): Set<string> {
  const keys = new Set<string>();
  for (const raw of fold(text).split(" ")) {
    const word = raw.replace(/[.,]+$/g, "");
    if (!word || NEUTRAL.has(word)) continue;
    if (/^\d/.test(word)) {
      keys.add(word);
      continue;
    }
    if (word.length < 3) continue;
    keys.add(word.slice(0, 6));
  }
  return keys;
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const key of a) if (b.has(key)) shared += 1;
  return shared / Math.min(a.size, b.size);
}

function sameNumbers(a: string, b: string): boolean {
  const nums = (text: string) => (fold(text).match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join("|");
  return nums(a) === nums(b);
}

function sameTag(a?: string, b?: string): boolean {
  const left = fold(a ?? "");
  const right = fold(b ?? "");
  // Kısa, genel etiket ("kavram karisikligi") ayırt etmez; yalnız en az üç sözcüklü etiket sayılır.
  return Boolean(left) && left === right && left.split(" ").length >= 3;
}

/*
  Aynı terimin iki tanımı (30 Ekim 2026, canlı tur): bir önerme "X, A'nın düşmesidir" (D), öbürü "X, B'nin
  düşmesidir" (Y). İkisi de "X nedir?" sorusunu yokluyor: birini doğru bilen öbürünü düşünmeden yanlış der. Eski
  ölçü bütün cümlenin anahtarlarına bakıyordu; ortak anahtar oranı eşiğin altında kaldı —
  üç yol da tutmadı. Bir önermenin yanlış hâlinin doğrusu öbürüyse çift: aynı öznenin tanımı. Ders bağımsız ölçü:
  iki önerme aynı özneyle açılıyor (virgülden önceki sözcükler, virgül yoksa ilk sözcük) ve ikisinin de yüklemi bir
  tanım (eylem adı + ek-fiil: "-mesidir", "-masıdır", "-medir", "-ışıdır"; ya da "bir … -dir": "bir endekstir").
*/

/** Önermenin başında özne olamayan genel niteleyiciler ("Normal nabız …", "İlk belge …"). */
const NOT_SUBJECT = new Set([
  "normal", "genel", "temel", "ilk", "son", "yeni", "eski", "yuksek", "dusuk", "buyuk", "kucuk", "ana", "toplam",
  "ortalama", "butun", "her", "tum", "bazi", "cok", "bu", "su", "o", "bir", "iki", "uc",
]);

/** Tanım yüklemi: eylem adı + ek-fiil ("düşmesidir", "bölünmedir", "artışıdır") ya da "bir <ad>dır" kalıbı. */
function definitionalPredicate(text: string): boolean {
  const words = fold(text).replace(/[.!]+$/u, "").split(" ").filter(Boolean);
  const last = words[words.length - 1] ?? "";
  if (/(?:mesi|masi|me|ma|isi|usu|is|us)(?:d|t)(?:i|u)r$/u.test(last)) return true;
  return words.length >= 3 && words[words.length - 2] === "bir" && /(?:d|t)(?:i|u)r$/u.test(last);
}

/** Tanımın öznesi: virgülden önceki sözcükler (en çok dört), virgül yoksa ilk sözcük; genel niteleyici özne değildir. */
function definedSubject(text: string): string | null {
  const raw = text.trim();
  const comma = raw.indexOf(",");
  const head = comma > 0 ? raw.slice(0, comma) : raw.split(/\s+/u)[0] ?? "";
  const words = fold(head).split(" ").filter(Boolean);
  if (!words.length || words.length > 4) return null;
  if (comma < 0 && NOT_SUBJECT.has(words[0]!)) return null;
  return words.join(" ");
}

/** İki önerme aynı öznenin tanımı mı ("X, …-mesidir" / "X …-mesidir"). */
export function sameDefinedSubject(a: string, b: string): boolean {
  if (!definitionalPredicate(a) || !definitionalPredicate(b)) return false;
  const left = definedSubject(a);
  const right = definedSubject(b);
  if (!left || !right) return false;
  if (left === right) return true;
  // Biri virgüllü çok sözcüklü özne, öbürü virgülsüz: öbürü aynı sözcüklerle başlamalı.
  const [longer, shorter] = left.length >= right.length ? [left, a] : [right, b];
  return fold(shorter).startsWith(`${longer} `) || fold(shorter).startsWith(`${longer},`);
}

/**
 * İki önerme aynı alt bilgiyi ya da aynı yanılgıyı mı yokluyor: birebir ya da olumsuzlukla ters
 * çevrilmiş aynı cümle, biri ötekinin doğru hâli, aynı öznenin iki tanımı, ya da aynı (ayırt edici) yanılgı etiketi.
 */
export function sameTrueFalseFact(a: TrueFalseLike, b: TrueFalseLike): boolean {
  const texts = [a.text, ...(a.correct ? [] : [a.correctedStatement ?? ""])].filter(Boolean);
  const others = [b.text, ...(b.correct ? [] : [b.correctedStatement ?? ""])].filter(Boolean);
  for (const left of texts) {
    for (const right of others) {
      if (sameDefinedSubject(left, right)) return true;
      if (!sameNumbers(left, right)) continue;
      if (overlap(factKeys(left), factKeys(right)) >= TF_SAME_FACT_OVERLAP) return true;
    }
  }
  return sameTag(a.misconceptionTag, b.misconceptionTag);
}

/** Setten çift/ters önermeleri atar; ilk geleni tutar. */
export function dedupeTrueFalse<T extends TrueFalseLike>(items: readonly T[]): T[] {
  const kept: T[] = [];
  for (const item of items) {
    if (kept.some((other) => sameTrueFalseFact(item, other))) continue;
    kept.push(item);
  }
  return kept;
}

export const TF_CORRECTION_PREFIX = "✏️ Doğrusu:";

/**
 * Modelin kendi "Doğrusu" girişi, her biçimiyle: kalemli/kalemsiz (U+270F, FE0F'li ya da değil), kalın ya da eğik
 * ("**Doğrusu:**"), "Doğrusu şu:", büyük harf. Yalnız cümle başında (metnin başı ya da noktadan sonra): cümlenin
 * ortasındaki "… önermenin doğrusu: …" sözüne dokunulmaz.
 */
const CORRECTION_LEAD =
  /(?<=^|[.!?…\n]\s{0,3})[*_\s]{0,4}(?:✏\uFE0F?[*_\s]{0,4})?doğrusu(?:\s+(?:şu|şudur|budur|şöyledir))?[*_\s]{0,3}[:：][*_\s]{0,3}/giu;

/** Arka arkaya gelen aynı cümle bir kez kalır (eski kayıtta iki kez yazılmış doğru hâl). */
function collapseRepeatedSentences(text: string): string {
  const parts = text.split(/(?<=[.!?…])\s+/u).filter((part) => part.trim());
  const kept: string[] = [];
  for (const part of parts) {
    const prev = kept[kept.length - 1];
    if (prev && fold(prev).replace(/[.,]+$/g, "") === fold(part).replace(/[.,]+$/g, "")) continue;
    kept.push(part.trim());
  }
  return kept.join(" ");
}

/**
 * Yanlış önermenin açıklaması "✏️ Doğrusu: …" ile başlar (biçim, yeni bilgi değil): doğru hâl yazarın
 * kendi `correctedStatement`'ıdır. Doğru önermeye dokunulmaz.
 *
 * 29 Kasım 2026 canlı denetim: öğrenci "✏️ Doğrusu: …" satırını iki kez gördü. Yazar istemi açıklamayı zaten bu
 * girişle başlatıyor; model kalemi FE0F'siz, kalın ("**Doğrusu:**") ya da "Doğrusu şu:" diye yazınca giriş tanınmıyor,
 * kod önüne bir tane daha koyuyordu. Şimdi modelin her "Doğrusu" girişi silinir, tek giriş kod tarafından yazılır;
 * işlem idempotent (kaydedilmiş açıklama ekranda yeniden geçince değişmez) ve eski çift kayıtları da tekler.
 */
export function trueFalseExplanation(item: TrueFalseLike): string {
  const explanation = (item.explanation ?? "").trim();
  if (item.correct) return explanation;
  const leads = [...explanation.matchAll(new RegExp(CORRECTION_LEAD.source, CORRECTION_LEAD.flags))];
  const body = collapseRepeatedSentences(
    explanation.replace(CORRECTION_LEAD, (_match, offset: number) => (offset ? " " : "")).replace(/\s+/g, " ").trim(),
  );
  // Açıklama zaten "Doğrusu" ile başlıyorsa doğru hâl yazarın kendi cümlesidir: ikinci kez eklenmez.
  if (leads[0]?.index === 0) return body ? `${TF_CORRECTION_PREFIX} ${body}` : TF_CORRECTION_PREFIX;
  const corrected = (item.correctedStatement ?? "").trim();
  if (!corrected) return leads.length ? (body ? `${TF_CORRECTION_PREFIX} ${body}` : TF_CORRECTION_PREFIX) : explanation;
  const sentence = /[.!…]$/u.test(corrected) ? corrected : `${corrected}.`;
  const target = fold(corrected).replace(/[.,]+$/g, "");
  if (fold(body).startsWith(target)) return `${TF_CORRECTION_PREFIX} ${body}`;
  // Doğru hâl açıklamanın ortasında da yazılmışsa orada silinir, başa bir kez konur.
  const rest = body
    .split(/(?<=[.!?…])\s+/u)
    .filter((part) => part.trim() && fold(part).replace(/[.,]+$/g, "") !== target)
    .join(" ")
    .trim();
  return rest ? `${TF_CORRECTION_PREFIX} ${sentence} ${rest}` : `${TF_CORRECTION_PREFIX} ${sentence}`;
}

/**
 * Ekrandaki doğru hâl girişi (1 Aralık 2026, Çalışma Stüdyosu denetimi). Yanlış cevaptan sonra açıklamanın üstünde
 * "Doğrusu: Yanlış" satırı durur; altında ikinci bir "Doğrusu:" kafa karıştırıyordu. Yalnız gösterim: kayıt ve üretim
 * "✏️ Doğrusu:" yazmaya devam eder.
 */
export const TF_CORRECTION_DISPLAY_PREFIX = "✏️ Doğru ifade:";

/** `trueFalseExplanation`'ın ekran biçimi: baştaki "✏️ Doğrusu:" girişi "✏️ Doğru ifade:" olur. */
export function trueFalseExplanationForDisplay(item: TrueFalseLike): string {
  const text = trueFalseExplanation(item);
  return text.startsWith(TF_CORRECTION_PREFIX) ? `${TF_CORRECTION_DISPLAY_PREFIX}${text.slice(TF_CORRECTION_PREFIX.length)}` : text;
}

/** Öğrenci yanlış cevaplayınca açıklamanın hemen üstündeki satır: önermenin gerçek değeri. */
export function trueFalseTruthLabel(truth: boolean): string {
  return `Doğrusu: ${truth ? "Doğru" : "Yanlış"}`;
}

/** Ek düşmüş sözcük kökleri (ilk 5 harf), kesme işaretinden sonrası atılır; sayılar ve tek harfler kalır. */
function orderStems(text: string): string[] {
  return fold(text.replace(/['’]\p{L}+/gu, ""))
    .split(" ")
    .map((word) => word.replace(/[.,%]+$/g, ""))
    .filter((word) => word && !NEUTRAL.has(word))
    .map((word) => (/^\d/.test(word) ? word : word.slice(0, 5)));
}

/**
 * Ucuz ters çevirme (29 Kasım 2026, canlı denetim): yanlış önerme doğru hâliyle AYNI sözcükleri taşıyor, yalnız iki
 * sözcüğün yeri değişmiş ("A, B'yi oluşturur" ↔ "B, A'yı oluşturur"). Öğrenciye kavram değil sıra yoklatır.
 */
export function wordOrderSwap(item: TrueFalseLike): boolean {
  if (item.correct || !item.correctedStatement) return false;
  const a = orderStems(item.text);
  const b = orderStems(item.correctedStatement);
  if (a.length < 3 || a.length !== b.length) return false;
  if (a.join(" ") === b.join(" ")) return false;
  return [...a].sort().join(" ") === [...b].sort().join(" ");
}

/**
 * Döngüsel açıklama (29 Kasım 2026): "Doğrusu" girişinden sonra kalan açıklama önermeyi ya da doğru hâlini yeniden
 * söylüyor, "neden?" sorusuna cevap vermiyor. Ölçü: açıklamanın her cümlesinin köklerinin %80'i önerme ile doğru
 * hâlde zaten var.
 */
/** Hüküm sözcükleri ("doğrudur", "yanlıştır", "bu yüzden", "önerme"): açıklamaya neden katmaz. */
const VERDICT_STEMS = new Set(["dogru", "yanli", "onerm", "cunku", "yuzde", "bunda", "zaten"]);

export function tautologicalExplanation(item: TrueFalseLike): boolean {
  const said = fold(`${item.text} ${item.correctedStatement ?? ""}`);
  const pool = new Set(said.split(" ").map((word) => word.replace(/[.,%]+$/g, "")).filter(Boolean).map((word) => word.slice(0, 5)));
  const rest = (item.explanation ?? "").replace(CORRECTION_LEAD, " ").trim();
  const corrected = fold(item.correctedStatement ?? "").replace(/[.,]+$/g, "");
  const sentences = rest
    .split(/(?<=[.!?…])\s+/u)
    .map((part) => part.trim())
    .filter((part) => part && (!corrected || fold(part).replace(/[.,]+$/g, "") !== corrected));
  if (!sentences.length) return true;
  return sentences.every((sentence) => {
    const stems = [
      ...new Set(
        fold(sentence)
          .split(" ")
          .map((word) => word.replace(/[.,%]+$/g, ""))
          .filter((word) => word.length > 1 && !NEUTRAL.has(word))
          .map((word) => word.slice(0, 5))
          .filter((stem) => !VERDICT_STEMS.has(stem)),
      ),
    ];
    if (stems.length < 2) return true;
    return stems.filter((stem) => pool.has(stem)).length / stems.length >= 0.8;
  });
}

/** Aynı cümle kalıbı (tablonun satırlarını aynı kalıpla önermeye çevirmek): bir sette en çok bu kadar önerme. */
export const TF_MAX_SAME_FRAME = 2;

/**
 * İki önerme aynı kalıpta mı: sayılar ve kısa birim/kısaltma sözcükleri (mg, dL, kPa …) atıldıktan sonra aynı
 * uzunlukta (±1) ve yalnız bir sözcükte (özne) ayrışıyor. "X'in kandaki normal değeri 10 mg/dL'dir" / "Y'nin kandaki
 * normal değeri 3,5 mEq/L'dir" aynı kalıp: tablonun satırları.
 */
export function sameStatementFrame(a: string, b: string): boolean {
  const frame = (text: string) => orderStems(text).filter((word) => !/^\d/.test(word) && word.length > 3);
  const left = frame(a);
  const right = frame(b);
  if (left.length < 3 || right.length < 3 || Math.abs(left.length - right.length) > 1) return false;
  const length = Math.max(left.length, right.length);
  let same = 0;
  for (let i = 0; i < Math.min(left.length, right.length); i += 1) if (left[i] === right[i]) same += 1;
  // Sondan hizala (Türkçe yüklem sonda): özne uzunluğu farkı başı kaydırmasın.
  let tail = 0;
  for (let i = 1; i <= Math.min(left.length, right.length); i += 1) if (left[left.length - i] === right[right.length - i]) tail += 1;
  const shared = Math.max(same, tail);
  return shared >= length - 1 && shared / length >= 0.6;
}
