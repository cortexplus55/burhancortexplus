import { CONTENT_STYLE } from "@/lib/ai/content-style";
import { danglingFrontIssue, danglingFrontReference } from "@/lib/learning/card-standalone";
import { KEY_CONSISTENCY_PREFIX, hasFalseArithmetic } from "@/lib/learning/answer-key-consistency";
import { SOURCE_CORRECTION_ISSUE, cardRepeatsSourceError, sourceCorrectionPromptBlock, type SourceCorrectionWarning } from "@/lib/learning/source-correction";
import { sourceText, type TeacherLessonMode } from "@/lib/learning/teacher-lesson";
import { singlePassItems, type Reviewed } from "@/lib/learning/teacher-item-loop";
import { examPointsBlock } from "@/lib/learning/exam-points";
import { avoidListBlock, dropNearDuplicatesKeepingCount } from "@/lib/learning/item-dedup";
import { ANTI_CLONE_ISSUE, dropTemplateClones, previousQuestionsBlock } from "@/lib/learning/anti-clone";
import { contentTokens, rootCoverage } from "@/lib/learning/lexical-overlap";
import { optionKey } from "@/lib/learning/question-integrity";
import { delimitDocument } from "@/lib/learning/station-context";

/**
 * Destede tekrar yok (30 Ekim 2026, canlı tur). Yoldaki 8 kartın 1, 2 ve 6'sı aynı bilgiydi ("X nedir?"
 * → tanım; "tanıma ne denir?" → X; aynı cevabın üçüncü kartı), 3 ile 4 aynı bilgiydi; Araçlar'da tek bir formülün her
 * harfi ayrı karttı ve 1 ile 3 aynı harfi soruyordu. Kart motorunda deste düzeyinde hiçbir denetim yoktu; yalnız
 * sonda %70 sözcük örtüşmesiyle eleme vardı ve o da "sayı eksilirse kopya kalsın" diye geri koyuyordu. Yazar ve
 * denetçi bu metni aynen okur; kod (`sameCardFact`, `formulaLetterCard`) aynı bilgiyi taşıyan kartı kabul etmez,
 * motor eksik kadar yenisini ister.
 */
export const CARD_DISTINCT_RULE =
  "TEKRAR YOK: Destedeki her kart başka bir bilgiyi yoklar. Bir kartı ters çevirip ikinci kart yapma ('X nedir?' → " +
  "tanım ile 'tanıma ne denir?' → X aynı karttır); iki kartın cevabı aynı olmaz. Bir formülün harflerini ayrı kartlara " +
  "bölme ('F = m·a'da F, m, a; 'MV = PY'de M, V, P, Y): harflerin anlamı tek kartta toplu sorulur, formülün söylediği " +
  "ilişki ya da bir değişken değişince ne olduğu başka bir kartta.";

/**
 * Sınav lojistiği kart olmaz (10 Kasım 2026): canlı bir destede sınavın tarihi ve kapsamı birden çok kartta
 * soruluyordu. Kart bir kavramı, kuralı ya da hesabı yoklar; belgenin üst bilgisi (sınav tarihi, saati, yeri,
 * süresi, kapsamı, soru sayısı, puan ağırlığı, dersin hocası ya da dönemi) kart yapılmaz. Yazar ve denetçi aynı
 * metni okur; kod (`logisticsCard`) böyle kartı kabul etmez.
 */
export const CARD_META_RULE =
  "ÜST BİLGİ KART OLMAZ: Sınavın tarihi, saati, yeri, süresi, kapsamı, soru sayısı, puan ağırlığı; dersin hocası, " +
  "dönemi ya da kodu kart yapılmaz. Her kart konunun bir kavramını, kuralını ya da hesabını yoklar.";

/**
 * Sayısal ya da kurallı kartın arka yüzü çıplak sonuç değildir (29 Kasım 2026, canlı denetim: arka yüzlerde
 * yalnız "25" gibi sonuçlar vardı). Yazar ve denetçi aynı metni okur.
 */
export const CARD_REASON_RULE =
  "NEDENİYLE: Sayısal ya da kurallı bir kartın arka yüzü yalnız çıplak sonucu yazmaz; sonucun yanına 1 satırlık " +
  "formülü ya da kuralın nedenini, kaynakta varsa kritik istisnasını ekler (toplam 1-2 cümle). Bilgi yine yalnız " +
  "kaynaktan gelir; kaynakta nedeni olmayan sonuca neden uydurulmaz. Kaynakta neyin belirtilmediğini söyleyen cümle " +
  "('kaynakta … belirtilmemiştir') yazılmaz; kaynakta bilgisi olmayan kart yazılmaz.";

/**
 * Ön yüz tek başına anlaşılır (1 Aralık 2026, Çalışma Stüdyosu denetimi): canlı destelerde ön yüzler "Verilen
 * formülde …", "Bu koşulda …", "Şekildeki …" diye kartta olmayan bir içeriğe gönderme yapıyordu. Yazar ve denetçi
 * aynı metni okur; kod (`danglingFrontReference`) böyle kartı kabul etmez, motor eksik kadar yenisini ister.
 */
export const CARD_STANDALONE_RULE =
  "TEK BAŞINA ANLAŞILIR: Kart tek başına gösterilir; ön yüzün yanında şekil, tablo, grafik, metin ya da başka bir soru " +
  "yoktur. Ön yüz kartta olmayan bir şeye gönderme yapmaz ('verilen formül', 'yukarıdaki/aşağıdaki ifade', 'şekildeki', " +
  "'tablodaki', 'bu koşulda', 'bu durumda', 'söz konusu', 'önceki soru'). Bir formül, değer ya da koşul gerekiyorsa ön " +
  "yüzün kendisine yaz ('a = b/c bağıntısında c artarsa a ne olur?').";

/**
 * Öğretmen kart motoru (2 Ekim 2026, ürün sahibinin kararı: tüm içerik yeni
 * motora). Kart: ön yüz öğrenciyi HATIRLAMAYA zorlayan bir ipucu, arka yüz
 * kısa ve kesin cevap. Taslak → her kartı belgeyle eşleyen model denetimi →
 * sorunlu kartın düzeltilmesi. Kod kart metnine dokunmaz (eski yol
 * verifyFlashcard ile ön ve arka yüzü "cilalıyordu").
 */

export type TeacherCard = { front: string; back: string; difficulty?: "easy" | "medium" | "hard" };

export type TeacherCardsInput = {
  /** A4 eki (bayrak `prep_station_context`): kaynak metin `<belge>…</belge>` sınırlayıcısıyla girer. Kapalıyken aynen. */
  delimitSource?: boolean;
  topicLabel: string;
  prepTitle: string;
  pages: { page: number; text: string }[];
  mode?: TeacherLessonMode;
  count: number;
  /** "spaced": aralıklı tekrar — çekirdek tanım ve formül önce. */
  focus?: "cards" | "spaced";
  learnerLine?: string;
  /** Öğretmen analizinin "Sınavda sorulur" maddeleri (18 Ekim 2026). */
  examPoints?: string[];
  runningHeaders?: string[];
  /** Aynı hazırlıkta daha önce yazılmış kart ön yüzleri: tekrarlanmaz, süzgeç de eler (25 Ekim 2026). */
  avoid?: string[];
  /**
   * "Yeni Kartlarla Üret" (3 Aralık 2026, kural D): konunun eski destelerinin kartları. Yazar ve denetçi
   * `ANTI_CLONE_RULE`'u aynen okur; kalıp kopyası olan kart elenir. Yoksa istem değişmez.
   */
  previousQuestions?: string[];
  /** Öğrenci bekliyor: kısa düzeltme bütçesi (`repairBudget`). */
  urgent?: boolean;
  /** Kapsam satırı: kardeş ünite sınır bloğu (19 Kasım 2026, Faz 1-A §1). Boşsa satır yok. */
  scopeLine?: string;
  /** Kaynak düzeltme uyarısı (Faz 1-A §2.1): arka yüz kaynağın yanlışını taşıyamaz, yazar ve denetçi doğrusunu okur. */
  sourceCorrection?: SourceCorrectionWarning | null;
};

const SCHEMA = `{
  "cards": [
    { "front": "hatırlatan ipucu ya da soru (cevabı içermez)", "back": "kısa, kesin cevap; 1-2 cümle", "difficulty": "hard" | "medium" | "easy" }
  ]
}`;

const RULE_DOCUMENT =
  "KAYNAK KURALI (kesin): Her kartın bilgisi yalnızca KAYNAK'tan gelir; kaynakta yoksa kart yazma, genel kültürden " +
  "ekleme. Kaynaktaki bozuk ya da yanlış yazılmış kelimeleri doğru Türkçeyle yaz; açıkça bozuk bir kaynak cümlesinin " +
  "kaynağın kendi örnekleriyle tutarlı anlamını kullan ve bundan söz etme.\n\n";

const RULE_TOPIC =
  "BİLGİ KURALI (belgesiz, kesin): Öğrencinin belgesi yok. Kartları sınav müfredatındaki yerleşik, tartışmasız bilgiden " +
  "yaz; emin olmadığın sayı, tarih, madde ya da kuralı yazma; güncel olarak değişebilecek bilgiyi yazma.\n\n";

function system(mode: TeacherLessonMode, focus: TeacherCardsInput["focus"]): string {
  return (
    "Sen Cortex Plus'ın usta öğretmenisin. Öğrencin sınava hazırlanıyor; ona tekrar kartları hazırlıyorsun. " +
    (mode === "topic" ? "Belgesi yok; konuyu ondan duydun.\n\n" : "Kartlar onun kendi ders belgesinden.\n\n") +
    (mode === "topic" ? RULE_TOPIC : RULE_DOCUMENT) +
    "KART TASARIMI:\n" +
    "- Ön yüz öğrenciyi hatırlamaya zorlar: bir soru, bir durum ya da bir ipucu. Cevabı ya da cevabın kelimelerini içermez.\n" +
    "- Türleri karıştır: terimden tanıma; tanımdan terime; bir durumdan kavrama; karıştırılan iki kavramın farkı " +
    "('X ile Y'yi ayıran ne?'); kaynakta formül ya da sayı varsa onun anlamı.\n" +
    "- Arka yüz kısa ve kesin: 1-2 cümle; ayırt ettiren noktayı söyler. Tek kart tek bilgi.\n" +
    `- ${CARD_DISTINCT_RULE}\n` +
    `- ${CARD_META_RULE}\n` +
    `- ${CARD_REASON_RULE}\n` +
    `- ${CARD_STANDALONE_RULE}\n` +
    "- Ön yüzün tek doğru cevabı olsun; birden fazla terim akla geliyorsa ipucunu daralt.\n" +
    "- difficulty: zor kartlar listenin başında.\n" +
    (focus === "spaced" ? "- ARALIKLI TEKRAR: konunun çekirdek tanımları ve formülleri önce gelsin.\n" : "") +
    "\nYAZMA: 'Kaynak:', sayfa numarası, 'metne göre', 'belgede'.\n\n" +
    `${CONTENT_STYLE}\n\nYalnızca bu şemada JSON döndür:\n${SCHEMA}`
  );
}

export function cardsSystem(mode: TeacherLessonMode = "document", focus: TeacherCardsInput["focus"] = "cards"): string {
  return system(mode, focus);
}

export function cardsUserPrompt(input: TeacherCardsInput, ask = input.count): string {
  return [
    `SINAV: ${input.prepTitle}`,
    `KONU: ${input.topicLabel}`,
    `KART SAYISI: ${ask}`,
    input.mode === "topic" ? "" : (input.scopeLine ?? ""),
    input.mode === "topic" ? "" : sourceCorrectionPromptBlock(input.sourceCorrection),
    input.learnerLine ? `ÖĞRENCİ: ${input.learnerLine}` : "",
    examPointsBlock(input.examPoints, "cards"),
    avoidListBlock(
      "DAHA ÖNCE YAZILAN KARTLAR (aynı bilgiyi yeniden sorma; yalnız bu KONU'nun KAYNAK'ındaki başka bilgilerden yaz):",
      input.avoid ?? [],
    ),
    previousQuestionsBlock(input.previousQuestions, "writer"),
    input.runningHeaders?.length
      ? `Şu satırlar sayfa kenarında tekrar eden başlıklardır, konu değildir: ${input.runningHeaders.join(" | ")}`
      : "",
    input.mode === "topic" ? "KAYNAK: (yok — belgesiz; konunun yerleşik bilgisiyle yaz)" : `KAYNAK:\n${delimitDocument(sourceText(input.pages), input.delimitSource)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function cardsVerifySystem(mode: TeacherLessonMode = "document"): string {
  return (
    "Sen titiz bir içerik denetçisisin. Tekrar kartlarını " +
    (mode === "topic" ? "doğruluk açısından denetliyorsun (belge yok). " : "yazıldıkları KAYNAK ile karşılaştırıyorsun. ") +
    "Her kartın ön yüzünü önce kendin cevapla, sonra arka yüzle karşılaştır. Şunları bul:\n" +
    (mode === "topic"
      ? "A) Arka yüzde yanlış ya da tartışmalı bilgi; emin olunamayacak kadar ayrıntılı ya da güncel değişebilecek bilgi.\n"
      : "A) Arka yüzde kaynakta dayanağı olmayan ya da kaynakla çelişen bilgi.\n") +
    "B) Arka yüz ön yüzün sorduğunu cevaplamıyor ya da eksik cevaplıyor.\n" +
    "C) Ön yüzün birden fazla doğru cevabı var; ipucu belirsiz.\n" +
    "D) Ön yüz cevabı veriyor.\n" +
    "E) Bozuk, anlamsız ya da yarım Türkçe cümle.\n" +
    `F) Destedeki başka bir kartla aynı bilgi. Yazarın kuralı (aynen): ${CARD_DISTINCT_RULE} Sonraki kartı yaz.\n` +
    `G) Konunun bilgisi yerine sınavın ya da dersin üst bilgisini soran kart. Yazarın kuralı (aynen): ${CARD_META_RULE}\n` +
    `H) Sayısal ya da kurallı kartın arka yüzü yalnız çıplak sonuç; kaynaktaki formülü ya da nedeni yok. Yazarın kuralı (aynen): ${CARD_REASON_RULE}\n` +
    `I) Ön yüz kartta olmayan bir içeriğe gönderme yapıyor; kart tek başına anlaşılmıyor. Yazarın kuralı (aynen): ${CARD_STANDALONE_RULE}\n` +
    "A-I 'high'. Şunlar 'low': kolay kart.\n" +
    'JSON döndür: {"issues":[{"item":0,"severity":"high","problem":"…","fix":"…"}]} — item, 0\'dan başlayan kart ' +
    "sırasıdır. Sorun yoksa issues boş dizi."
  );
}

export function cardsVerifyUserPrompt(cards: TeacherCard[], input: TeacherCardsInput): string {
  const head =
    input.mode === "topic"
      ? `SINAV: ${input.prepTitle}\nKONU: ${input.topicLabel}\n(Belgesiz kartlar.)`
      : `KAYNAK:\n${delimitDocument(sourceText(input.pages), input.delimitSource)}`;
  // Kaynak düzeltmesi (Faz 1-A §2.1): doğrusunu yazan arka yüz kaynakla çelişki sayılmaz.
  const correction = input.mode === "topic" ? "" : sourceCorrectionPromptBlock(input.sourceCorrection);
  // "Yeni Kartlarla Üret" (kural D): denetçi yazarın okuduğu önceki desteleri ve kuralı aynen okur.
  const previous = previousQuestionsBlock(input.previousQuestions, "verifier");
  return `${head}${correction ? `\n\n${correction}` : ""}${previous ? `\n\n${previous}` : ""}\n\nKARTLAR (JSON):\n${JSON.stringify({ cards })}`;
}

export function cardsFixSystem(mode: TeacherLessonMode = "document", focus: TeacherCardsInput["focus"] = "cards"): string {
  return (
    "Sen aynı kartları yazan öğretmensin. Denetçinin sorun bulduğu kartları düzelt; düzeltilemiyorsa aynı bilgiyi soran " +
    "yeni bir kart yaz. Önerilen düzeltme ('→' sonrası) varsa uygula. Yalnız verilen kartları, aynı sayıda ve sırayla " +
    "döndür. Kurallar ve şema aynı:\n\n" +
    system(mode, focus)
  );
}

export function cardsFixUserPrompt(failing: Reviewed<TeacherCard>[], input: TeacherCardsInput): string {
  return [
    cardsUserPrompt(input, failing.length),
    `DÜZELTİLECEK KARTLAR (JSON):\n${JSON.stringify({ cards: failing.map((row) => row.item) })}`,
    `SORUNLAR:\n${failing.map((row, index) => `Kart ${index}: ${row.problems.join(" | ")}`).join("\n")}`,
    "Düzeltilmiş kartları aynı şemayla JSON olarak döndür.",
  ].join("\n\n");
}

/** Model çıktısını kart tipine oturtur; yalnız boşluk kırpar. */
export function parseTeacherCards(raw: unknown): TeacherCard[] | null {
  const list = (raw as { cards?: unknown } | null)?.cards;
  if (!Array.isArray(list)) return null;
  const cards = list.flatMap((entry): TeacherCard[] => {
    const row = (entry ?? {}) as Record<string, unknown>;
    const front = typeof row.front === "string" ? row.front.trim() : "";
    const back = typeof row.back === "string" ? row.back.trim() : "";
    if (front.length < 4 || back.length < 2) return [];
    const difficulty = row.difficulty === "hard" || row.difficulty === "medium" || row.difficulty === "easy" ? row.difficulty : undefined;
    return [{ front: front.slice(0, 200), back: back.slice(0, 400), ...(difficulty ? { difficulty } : {}) }];
  });
  return cards.length ? cards : null;
}

/** Yapı denetimi (saf): cevabı sızdıran ön yüz, aynı yüzler, kaynak notu, kartta olmayan içeriğe gönderme. */
export function cardStructureIssues(card: TeacherCard): string[] {
  const issues: string[] = [];
  const front = card.front.toLocaleLowerCase("tr");
  const back = card.back.toLocaleLowerCase("tr").replace(/[.!]+$/, "");
  if (/^(?:aşağıdakilerden hangisi|hangi sıralama doğrudur)\b/i.test(card.front.trim())) {
    issues.push("Kartta şıksız çoktan seçmeli kök olmaz.");
  }
  if (front === back) issues.push("Ön ve arka yüz aynı.");
  else if (back.length > 3 && back.split(/\s+/).length <= 4 && front.includes(back)) issues.push("Ön yüz cevabı içeriyor.");
  // Kartın arka yüzü cevap anahtarıdır: yanlış işlem taşıyamaz (19 Kasım 2026, Faz 1-A §3).
  if (hasFalseArithmetic(card.back)) issues.push(`${KEY_CONSISTENCY_PREFIX}: arka yüzdeki işlem yanlış; hesabı düzelt.`);
  if (/kaynak\s*:|\bs\.\s?\d+|\bsayfa\s+\d+|\bpdf\b|metne göre|belgede/i.test(`${card.front} ${card.back}`)) {
    issues.push("Kartta kaynak/sayfa notu ya da 'metne göre' var; çıkar.");
  }
  // Ön yüz tek başına anlaşılır (1 Aralık 2026): kartta olmayan içeriğe gönderen kart düşer, motor yenisini ister.
  const dangling = danglingFrontReference(card.front);
  if (dangling) issues.push(danglingFrontIssue(dangling));
  return issues;
}

const numbersOf = (card: TeacherCard) => (`${card.front} ${card.back}`.match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join("|");

/** Ön yüzdeki tek başına simgeler ("M", "PY"): formül harfi soran kartları birbirine bağlar. */
const symbolsOf = (text: string) => new Set(text.match(/(?<![\p{L}\d])\p{Lu}{1,2}(?![\p{L}\d])/gu) ?? []);

function smallerFirst(left: string[], right: string[]): [string[], string[]] {
  return new Set(left).size <= new Set(right).size ? [left, right] : [right, left];
}

/**
 * İki kart aynı bilgiyi mi yokluyor (30 Ekim 2026): ön + arka yüzün içerik sözcüklerinin %75'i aynı kökle öbüründe
 * (ters çevrilmiş kart da böyle yakalanır: "Kavram nedir?" → tanım / "tanıma ne ad verilir?" → Kavram) ya da
 * kısa cevaplar aynı ve ön yüzler aynı şeyden söz ediyor (ortak sözcük ya da simge). Sayıları farklı kartlar ayrı
 * bilgidir ("1839" / "1856").
 */
export function sameCardFact(a: TeacherCard, b: TeacherCard): boolean {
  if (numbersOf(a) !== numbersOf(b)) return false;
  const [small, large] = smallerFirst(contentTokens(`${a.front} ${a.back}`), contentTokens(`${b.front} ${b.back}`));
  if (new Set(small).size >= 3 && rootCoverage(small, large) >= 0.75) return true;
  const backA = contentTokens(a.back);
  const backB = contentTokens(b.back);
  if (!backA.length || !backB.length || backA.length > 5 || backB.length > 5) return false;
  const [shortBack, longBack] = smallerFirst(backA, backB);
  const sameAnswer =
    optionKey(a.back) === optionKey(b.back) || (new Set(shortBack).size >= 2 && rootCoverage(shortBack, longBack) >= 0.75);
  if (!sameAnswer) return false;
  const [frontSmall, frontLarge] = smallerFirst(contentTokens(a.front), contentTokens(b.front));
  const sharedSymbol = [...symbolsOf(a.front)].some((symbol) => symbolsOf(b.front).has(symbol));
  return sharedSymbol || rootCoverage(frontSmall, frontLarge) > 0;
}

/** "MV = PY", "F = m·a": sol tarafı büyük harfle başlayan kısa bağıntı. */
const FORMULA = /(?<![\p{L}\d])(\p{Lu}[\p{L}]{0,3})\s*=\s*([\p{L}\d]+(?:\s*[·×*/^+-]\s*[\p{L}\d]+)*)/u;

/**
 * Formülün tek bir harfini soran kart: ön yüzde formül ve formülün dışında, formülün harflerinden biri tek başına
 * ("MV = PY'de V neyi gösterir?"). Formülün anahtarı (boşluksuz) döner, yoksa null.
 */
export function formulaLetterCard(card: TeacherCard): string | null {
  const match = FORMULA.exec(card.front);
  if (!match) return null;
  const formula = match[0];
  const letters = new Set(formula.replace(/[^\p{L}]/gu, "").split(""));
  const outside = card.front.replace(formula, " ");
  const asked = [...outside.matchAll(/(?<![\p{L}\d])(\p{L})(?![\p{L}\d])/gu)].map((hit) => hit[1]!);
  if (!asked.some((letter) => letters.has(letter))) return null;
  return formula.replace(/\s+/g, "");
}

const ASSESSMENT_WORD = /(?<![\p{L}])(sınav|vize|final|bütünleme|quiz|yazılı|ödev|proje)[\p{L}]*/iu;
const LOGISTICS_ASK =
  /ne zaman|hangi (?:gün|tarih|saat|salon|derslik|sınıf|amfi)|tarihi|saati|saat kaç|nerede|yeri(?![\p{L}])|süresi|kaç (?:soru|dakika|saat)|soru sayısı|kapsam[\p{L}]*|puan ağırlığ[\p{L}]*|yüzde kaç[\p{L}]*|notun yüzde/iu;
const COURSE_META = /(?<![\p{L}])dersin (?:hocası|öğretim (?:üyesi|görevlisi|elemanı)|kredisi|dönemi|kodu)/iu;

/**
 * Kart konunun bilgisini değil sınavın/dersin üst bilgisini mi soruyor: ön yüzde bir değerlendirme sözcüğü
 * (sınav, vize, final, quiz…) ile bir lojistik sorusu (ne zaman, kapsamı, süresi, kaç soru…) birlikte geçiyor ya
 * da dersin hocası/dönemi soruluyor. Yalnız genel Türkçe sözcükler; ders ya da konu adı yok.
 */
export function logisticsCard(card: TeacherCard): boolean {
  const front = card.front.toLocaleLowerCase("tr");
  return COURSE_META.test(front) || (ASSESSMENT_WORD.test(front) && LOGISTICS_ASK.test(front));
}

/** Destedeki kartlarla aynı bilgiyi taşıyan (ya da üst bilgi soran) kartın sorunu; yoksa null. */
export function cardSetIssue(card: TeacherCard, deck: readonly TeacherCard[]): string | null {
  if (logisticsCard(card)) return "Kart sınavın ya da dersin üst bilgisini soruyor (tarih, kapsam, süre…); konunun bir kavramını, kuralını ya da hesabını yoklayan kart yaz.";
  const twin = deck.find((other) => sameCardFact(card, other));
  if (twin) return `Destedeki başka bir kartla aynı bilgi ('${twin.front.slice(0, 80)}'); başka bir bilgiyi yoklayan kart yaz.`;
  const formula = formulaLetterCard(card);
  if (formula && deck.some((other) => formulaLetterCard(other) === formula)) {
    return `Formülün harfleri ayrı kartlara bölünmüş (${formula}); harflerin anlamını tek kartta sor, bu kartta başka bir bilgi yokla.`;
  }
  return null;
}

/** Ek turun kartları: destedekiyle aynı bilgiyi taşımayanlar sırayla, `count` dolana kadar. */
export function mergeDistinctCards(deck: readonly TeacherCard[], extra: readonly TeacherCard[], count: number): TeacherCard[] {
  const out = [...deck];
  const front = (card: TeacherCard) => card.front.trim().toLocaleLowerCase("tr");
  for (const card of extra) {
    if (out.length >= count) break;
    if (out.some((other) => front(other) === front(card)) || cardSetIssue(card, out)) continue;
    out.push(card);
  }
  return out;
}

/** Kartlar zor → orta → kolay sıralanır (sıra değişir, metin değişmez). */
export function hardFirst(cards: TeacherCard[]): TeacherCard[] {
  const rank = (card: TeacherCard) => (card.difficulty === "hard" ? 0 : card.difficulty === "medium" ? 1 : card.difficulty === "easy" ? 2 : 1);
  return cards.map((card, index) => ({ card, index })).sort((a, b) => rank(a.card) - rank(b.card) || a.index - b.index).map((row) => row.card);
}

export type AskJson = (system: string, user: string) => Promise<unknown | null>;

export const CARD_SPARE = 2;

export async function teacherCardsLoop(ask: AskJson, input: TeacherCardsInput, started = Date.now()) {
  void started;
  const mode = input.mode ?? "document";
  const focus = input.focus ?? "cards";
  const deck: TeacherCard[] = [];
  const loop = await singlePassItems<TeacherCard>({
    count: input.count,
    spare: CARD_SPARE,
    // Eksik kadar istenen ikinci taslak destedeki kartları "yazılanlar" listesinde görür (ilk taslakta deste boş).
    draft: async (n) =>
      parseTeacherCards(
        await ask(
          cardsSystem(mode, focus),
          cardsUserPrompt(deck.length ? { ...input, avoid: [...(input.avoid ?? []), ...deck.map((card) => card.front)] } : input, n),
        ),
      ),
    // Destede aynı bilgi eksik sayılır; motor eksik kadar yenisini ister (30 Ekim 2026).
    issues: (card) => {
      const problems = cardStructureIssues(card);
      if (problems.length) return problems;
      if (cardRepeatsSourceError(card, input.sourceCorrection)) return [`${SOURCE_CORRECTION_ISSUE}.`];
      // "Yeni Kartlarla Üret" (kural D): önceki destenin kalıbı eksik sayılır, motor yerine yenisini ister.
      if (dropTemplateClones([card], (item) => item.front, input.previousQuestions).length === 0) return [ANTI_CLONE_ISSUE];
      const repeated = cardSetIssue(card, deck);
      if (repeated) return [repeated];
      deck.push(card);
      return [];
    },
  });
  const fresh = dropNearDuplicatesKeepingCount(
    loop.items,
    (card) => `${card.front} ${card.back}`,
    input.count,
    input.avoid ?? [],
  );
  return { cards: hardFirst(fresh.slice(0, input.count)), rejected: loop.rejected, rounds: loop.rounds };
}
