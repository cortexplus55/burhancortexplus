import { PODCAST_SPEAKERS, SPEAKER_ROLE_WORDS } from "@/lib/learning/podcast-speakers";

/**
 * Podcast türleri — kıyas ürünündeki beş tür (1 Ekim 2026, ürün sahibinin kararı).
 *
 * İstemci ve sunucu aynı listeyi okur; bu dosya sunucu modülü içermez.
 * Ad "length" olarak kalıyor: önbellek tablosu ve bağlantılar bu adla
 * yazılmış. "standart" eski kayıtlar ve bağlantılar için durur, seçicide yok.
 *
 * İki sunuculu türler (Diyalog, Soru-Cevap) #77'de (24 Eylül) tek öğretmene
 * indirilmişti; ses hattı Ada ve Kerem'i hâlâ ayrı seslerle okuyor.
 */
export const PODCAST_LENGTHS = ["diyalog", "ozet", "soru_cevap", "basit", "derin", "standart"] as const;
export type PodcastLength = (typeof PODCAST_LENGTHS)[number];
export type SelectablePodcastLength = Exclude<PodcastLength, "standart">;

export const DEFAULT_PODCAST_LENGTH: SelectablePodcastLength = "diyalog";

export function parsePodcastLength(value: unknown): PodcastLength {
  return PODCAST_LENGTHS.includes(value as PodcastLength) ? (value as PodcastLength) : DEFAULT_PODCAST_LENGTH;
}

export type PodcastFormatOption = {
  id: SelectablePodcastLength;
  emoji: string;
  label: string;
  minutes: number;
  blurb: string;
};

/** Seçicide görünen beş tür, kıyas ürününün sırasıyla. `minutes` tipik süre; etiket aralığı `podcastMinutesLabel`. */
export const PODCAST_FORMAT_OPTIONS: PodcastFormatOption[] = [
  { id: "diyalog", emoji: "💬", label: "Diyalog", minutes: 6, blurb: "Ada ile Kerem konuyu konuşarak anlatıyor" },
  { id: "ozet", emoji: "⚡", label: "Özet", minutes: 1, blurb: "Sınavdan önce bir dakikalık tekrar" },
  { id: "soru_cevap", emoji: "❓", label: "Soru-Cevap", minutes: 7, blurb: "Kerem soruyor, Ada adım adım cevaplıyor" },
  { id: "basit", emoji: "🗣️", label: "Basit anlatım", minutes: 6, blurb: "Tek öğretmen, kısa cümleler, sakin tempo" },
  { id: "derin", emoji: "📚", label: "Derinlemesine", minutes: 8, blurb: "Ada ile Kerem konunun tamamını örnekleriyle konuşuyor" },
];

export type PodcastLengthSpec = {
  label: string;
  /** Tipik süre (oturum kaydı ve tahmin); söz değil. Söz `words` aralığıdır. */
  minutes: number;
  minChapters: number;
  maxChapters: number;
  brief: string;
  /**
   * Kelime aralığı (28 Ekim 2026, Paket A): `min` taban (altı çökmüş podcast; düzeltme ve kurtarma oraya inemez,
   * tamamlama turu açılır), `max` tavan (~10 dk). Arası konunun yoğunluğuna kalır.
   */
  words: { min: number; max: number };
  /** Taban konuşma sırası (iki seste konuşmacı değişimi, tek seste cümle); 0: yok. */
  minTurns: number;
  /** "duo": Ada ve Kerem konuşur; "single": yalnız Ada. */
  speakers: "single" | "duo";
  /** Türe özgü anlatım kuralı; boşsa yok. */
  style: string;
};

/** Tavan: ~10 dakika, ölçülen okuma hızıyla (iki ses 88, tek ses 95 kelime/dk). */
export const PODCAST_CEILING_WORDS = { duo: 880, single: 950 } as const;

/**
 * Uzunluk kuralı (28 Ekim 2026, Paket A; ürün sahibi: "konu içeriğiyle kendi ayarlasın; konu çok detaysa gerekirse
 * 10 dk bile olur"). Sabit kelime bandı yazar 50 saniyelik metin verdiğinde de "bant tuttu" sayılıyordu; şimdi taban
 * çöküşe karşı, tavan ~10 dk, arası konunun yoğunluğu.
 */
function contentLengthBrief(words: { min: number; max: number }, minTurns: number, chapters: string, speakers: "single" | "duo"): string {
  const perMinute = speakers === "duo" ? DUO_WORDS_PER_MINUTE : SINGLE_WORDS_PER_MINUTE;
  const turns = speakers === "duo" ? `${minTurns} konuşma sırası` : `${minTurns} cümle`;
  return (
    `UZUNLUK: Uzunluğu konunun yoğunluğu belirler; ayrıntılı konu (çok kavram, tablo, eşik, karıştırılan çift) ` +
    `${Math.round(words.max / perMinute)} dakikaya (${words.max} kelime) kadar uzayabilir, sade konu daha kısa kalır. ` +
    `Tabanın altına inme: en az ${words.min} kelime ve ${turns} (~${Math.round(words.min / perMinute)} dk). ` +
    `${chapters} bölüm. Uzatmak için tekrar etme; yeni bir vaka, neden ya da karşılaştırma ekle.`
  );
}

/*
  Kelime aralıkları ölçülen okuma hızından (19 Ekim 2026): canlıda iki sesli 657 kelimelik bölüm
  7:29 sürdü — dakikada ~88 kelime (sesler arası duraklarla); tek seste ~95. Önceki aralıklar
  dakikada 130 kelime varsayıyordu: "~5 dk" diye sunulan podcast 7,5 dakika çıkıyordu.
  28 Ekim 2026 (Paket A): bant taban/tavan oldu; V6'da Diyalog 0:50'ye çöktü, bant bunu durdurmuyordu.
*/
export function podcastLengthSpec(length: PodcastLength): PodcastLengthSpec {
  switch (length) {
    case "ozet":
      return {
        label: "Özet",
        minutes: 1,
        minChapters: 3,
        maxChapters: 4,
        brief: "Yaklaşık 1 dakika, 3 kısa bölüm, toplam 85-105 kelime. Sınav öncesi tekrar.",
        words: { min: 85, max: 105 },
        minTurns: 0,
        speakers: "single",
        style: "",
      };
    case "derin":
      return {
        label: "Derinlemesine",
        minutes: 8,
        minChapters: 6,
        maxChapters: 10,
        brief: `${contentLengthBrief({ min: 550, max: PODCAST_CEILING_WORDS.duo }, 16, "6-10", "duo")} Örnek ve bağlamla tam konu.`,
        words: { min: 550, max: PODCAST_CEILING_WORDS.duo },
        minTurns: 16,
        speakers: "duo",
        style:
          "Ada öğretmen, Kerem konuya çalışmış bir öğrenci arkadaşı; ikisi de anlatır. Her bölüm bir kavramı derinlemesine " +
          "işler: ne olduğu, nedeni, somut bir vaka ve neyle karıştırıldığı. Kerem örnek verir, duyduğunu kendi sözleriyle " +
          "toparlar, iki kavramı karşılaştırır; Ada açıklamanın ağırlığını taşır. Konuşmayı Ada açar ve bitirir.",
      };
    case "diyalog":
      return {
        label: "Diyalog",
        minutes: 6,
        minChapters: 4,
        maxChapters: 9,
        brief: contentLengthBrief({ min: 350, max: PODCAST_CEILING_WORDS.duo }, 12, "4-9", "duo"),
        words: { min: 350, max: PODCAST_CEILING_WORDS.duo },
        minTurns: 12,
        speakers: "duo",
        // 17 Ekim 2026, ürün sahibi: "kıyas ürünü gibi iki ses de anlatsın". Kerem'in bütün sıraları tek
        // cümlelik soruydu (canlı ölçüm, solunum podcast'i); kıyas ürününde iki sunucu da anlatıyor.
        style:
          // 20 Ekim 2026 kör kıyas: "kaynaktaki bir örneği anlatır" Kerem'e dört kez "Notlarındaki örnekte …"
          // dedirtti (istemdeki kapsam satırı da bunu istiyordu, `podcastGroundingBrief`). Örnek kaynağı anmadan anlatılır.
          "Ada öğretmen, Kerem konuya çalışmış bir öğrenci arkadaşı; ikisi de anlatır. Kerem yalnız soru sormaz: " +
          "bir örneği kaynağı anmadan anlatır, duyduğunu kendi sözleriyle toparlar, iki kavramı karşılaştırır ya da Ada'nın " +
          "açıklamasını bir adım ilerletir (1-3 cümle). Kerem'in konuşma sıralarının en az yarısı soru değil, bilgi taşır. " +
          "Ada açıklamanın ağırlığını taşır, Kerem'in eksik bıraktığını tamamlar. Kerem'in söylediği bilgi de doğrudur ve " +
          "kaynakla çelişmez; yanlış bir cümleyi doğruymuş gibi söylemez. Konuşmayı Ada açar ve bitirir.",
      };
    case "soru_cevap":
      return {
        label: "Soru-Cevap",
        minutes: 7,
        minChapters: 5,
        maxChapters: 10,
        brief: contentLengthBrief({ min: 420, max: PODCAST_CEILING_WORDS.duo }, 14, "5-10", "duo"),
        words: { min: 420, max: PODCAST_CEILING_WORDS.duo },
        minTurns: 14,
        speakers: "duo",
        style:
          "Her bölüm Kerem'in sınavda çıkabilecek bir sorusuyla açılır; Ada adım adım cevaplar. Kerem cevabı dinledikten " +
          "sonra duyduğunu kendi cümlesiyle toparlar ya da bir örnekle sınar; Ada eksik kalanı tamamlar. Son bölümde " +
          "Kerem üç kısa tekrar cümlesi söyler, Ada kapatır.",
      };
    case "basit":
      return {
        label: "Basit anlatım",
        minutes: 6,
        minChapters: 4,
        maxChapters: 9,
        brief: contentLengthBrief({ min: 350, max: PODCAST_CEILING_WORDS.single }, 12, "4-9", "single"),
        words: { min: 350, max: PODCAST_CEILING_WORDS.single },
        minTurns: 12,
        speakers: "single",
        style:
          "Sade anlat: günlük kelimeler, her cümle en fazla 15 kelime. Terimi kullanmadan önce tanımla. " +
          "Her bölümün ana fikrini sonunda bir kez daha, başka kelimelerle söyle.",
      };
    default:
      return {
        label: "Standart",
        minutes: 6,
        minChapters: 4,
        maxChapters: 9,
        brief: contentLengthBrief({ min: 350, max: PODCAST_CEILING_WORDS.single }, 12, "4-9", "single"),
        words: { min: 350, max: PODCAST_CEILING_WORDS.single },
        minTurns: 12,
        speakers: "single",
        style: "",
      };
  }
}

/** İki sesli türde Kerem'in satır payı (cümle sayısıyla): bu bandın dışı tek ses gibi duyuluyor. */
export const KEREM_SHARE_MIN = 0.35;
export const KEREM_SHARE_MAX = 0.5;

export const KEREM_SHARE_RULE =
  "Kerem'in cümleleri bütün cümlelerin %35-50'si: Kerem de bilgi taşır (örnek, toparlama, karşılaştırma); konuşmayı " +
  "Ada açar ve bitirir.";

/**
 * Dinleme kuralı: podcast kulaktan dinlenir. Yazılı sınav talimatı ve boş övgü konuşmaya girmez; yazar (istem) ve
 * kod (`spokenSentence`) aynı listeyi uygular.
 */
export const SPOKEN_ONLY_RULE =
  "Bu bir dinleme, kâğıt sınavı değil: 'şıkları ele', 'işaretle', 'kâğıda yaz', 'boşluğu doldur', 'cevap kâğıdı', " +
  "'soruları cevaplayınız' gibi yazılı sınav talimatı verme. Boş övgü yok ('harika değindin', 'çok güzel soru', " +
  "'aferin', 'süper', 'great job', 'well done', cümlenin sonundaki 'muazzam bir özet oldu'): onaylamak yerine doğrudan bilgiyle devam et.";

const PAPER_INSTRUCTION =
  /(?<!\p{L})(?:şıkları\s+ele\p{L}*|şık\s+eleme\p{L}*|eleme\s+yöntem\p{L}*|işaretle(?:yin|yiniz|yin\p{L}*)?|kâğıd?(?:ı|a|ına)\s+yaz\p{L}*|kağıd?(?:ı|a|ına)\s+yaz\p{L}*|cevap\s+kâğıd\p{L}*|cevap\s+kağıd\p{L}*|optik\s+form\p{L}*|boşlu(?:ğu|kları)\s+doldur\p{L}*|soruları\s+cevaplayınız|aşağıdaki\s+sorular\p{L}*)(?!\p{L})/iu;
// Ürün sesleri ve rol adları tek kaynaktan (`podcast-speakers.ts`); kişi adı listesi tutulmaz.
const SPEAKER_LABEL_PREFIX = new RegExp(`^(?:${[...SPEAKER_ROLE_WORDS, ...PODCAST_SPEAKERS].join("|")})\\s*[:：]\\s*`, "iu");
/**
 * Sondaki boş övgü yalnız virgül/noktalı virgülle ayrılmış parçaysa düşer (28 Ekim 2026, Paket A): "Kuralın özeti
 * muazzam bir özet oldu" cümlesinden övgüyü kesmek "Kuralın özeti" yarım cümlesini bırakıyordu.
 */
const TRAILING_PRAISE =
  /(?:^|[,;]\s*)(?:çok\s+)?(?:muazzam|harika|süper|güzel|mükemmel|müthiş|şahane|great|awesome|amazing|excellent|perfect|brilliant|wonderful|superb)\s+(?:bir\s+|a\s+|an\s+)?(?:özet|soru|nokta|job|summary|point|work)\s*(?:oldu|idi|was)?[.!?…]*$/iu;

const PRAISE_WORD = new Set([
  "harika", "super", "guzel", "mukemmel", "muthis", "sahane", "muazzam", "aferin", "tebrikler", "bravo", "harikasin",
  "great", "awesome", "amazing", "excellent", "perfect", "brilliant", "wonderful", "superb", "nice", "well", "good",
  "congratulations", "congrats",
]);
const PRAISE_OBJECT = new Set([
  "soru", "nokta", "degindin", "deginme", "yakaladin", "tespit", "soyledin", "gozlem", "ozet", "job", "work", "done",
  "summary", "point", "question",
]);
const PRAISE_FILLER = new Set([
  "bir", "cok", "the", "a", "an", "oldu", "idi", "bu", "ve", "and", "of", "was", "is", "that", "ya", "de", "da",
]);
const SPEAKER_NAME = new Set(["kerem", "ada"]);

function praiseFold(word: string): string {
  return word
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z]/g, "");
}

/** Bilgi taşımayan parça: yalnız övgü, boş nesne, dolgu veya konuşmacı adı. */
function praiseOnlyClause(clause: string): boolean {
  const tokens = clause.split(/\s+/).map(praiseFold).filter(Boolean);
  if (!tokens.length) return true;
  return tokens.every((token) => PRAISE_WORD.has(token) || PRAISE_OBJECT.has(token) || PRAISE_FILLER.has(token) || SPEAKER_NAME.has(token));
}

/** Virgül ve noktalı virgül övgü parçasını ayırır. Rakamlar arasındaki virgül ondalıktır, bölünmez. */
function splitPraiseClauses(text: string): string[] {
  const parts: string[] = [];
  let buf = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (ch !== "," && ch !== ";") {
      buf += ch;
      continue;
    }
    const prevDigit = /\d/.test(buf.trimEnd().slice(-1));
    let j = i + 1;
    while (text[j] === " ") j += 1;
    const nextDigit = /\d/.test(text[j] ?? "");
    if (ch === "," && prevDigit && nextDigit) {
      buf += text.slice(i, j + 1);
      i = j;
      continue;
    }
    const clause = buf.trim();
    if (clause) parts.push(clause);
    buf = "";
  }
  const last = buf.trim();
  if (last) parts.push(last);
  return parts;
}

/**
 * Konuşmaya girecek cümle. Yazılı sınav talimatı düşer. Satır başındaki konuşmacı etiketi,
 * baştaki ve cümle içindeki boş övgü düşer. Bilgi taşıyan parça kalır.
 */
export function spokenSentence(text: string): string | null {
  let trimmed = text.trim().replace(SPEAKER_LABEL_PREFIX, "").trim();
  if (!trimmed || PAPER_INSTRUCTION.test(trimmed)) return null;
  let previous = "";
  while (trimmed && trimmed !== previous) {
    previous = trimmed;
    trimmed = trimmed.replace(TRAILING_PRAISE, "").trim();
  }
  const kept = splitPraiseClauses(trimmed).filter((clause) => clause && !praiseOnlyClause(clause));
  let rest = kept.join(", ").trim();
  if (!/\p{L}{2,}/u.test(rest)) return null;
  // Övgü parçası düşünce cümlenin bitiş işareti de gidiyordu ("Oran sabit"); asıl cümlenin işareti geri konur.
  const end = text.trim().match(/[.!?…]+$/)?.[0];
  if (end && !/[.!?…]$/.test(rest)) rest = `${rest.replace(/[,;:\s]+$/, "")}${end}`;
  return rest.charAt(0).toLocaleUpperCase("tr-TR") + rest.slice(1);
}

/** Senaryodaki konuşmacı adı → ses kimliği; öğretmen/sunucu Ada, öğrenci Kerem. */
export function speakerIdOf(raw: unknown): "ada" | "kerem" | null {
  const name = String(raw ?? "")
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/[^\p{L}]/gu, "");
  if (name === "kerem" || name === "öğrenci" || name === "ogrenci") return "kerem";
  if (name === "ada" || name === "öğretmen" || name === "ogretmen" || name === "sunucu") return "ada";
  return null;
}

/** İki sunuculu türlerin JSON kuralı (tek öğretmenli olanın karşılığı). */
export const DUO_NARRATOR_SCHEMA =
  'Her satırın speaker alanı "ada" (öğretmen) ya da "kerem" (öğrenci arkadaşı). İkisi de konuşur. Her satır bir konuşma sırasıdır: 1-4 cümle, her cümle en çok 25 kelime. Ada açıklarken nedenini ve sonucunu da söyler; Kerem\'in ne yaptığı BİÇİM satırında yazılı.';

/**
 * Ada ve Kerem konuşmacıdır; öğrencinin hayatını uydurmazlar (27 Ekim 2026).
 * Yazar (`podcastDuoBrief`, senarist) ve satır taraması aynı yasakları okur.
 */
export const NO_FABRICATED_MEMORY_RULE =
  "SIFIR UYDURMA KİŞİSEL ANI (kesin): Ada ve Kerem ASLA \"geçen gün denemede\", \"lisedeyken\", \"ben sınava girerken\" veya \"arkadaşım\" diye uydurma kişisel hayat hikayesi ya da anı anlatamaz. " +
  "Doğrudan konunun özünü, formülün ve kavramın mantığını ve gerçek sınav sorularında dikkat edilecek noktayı konuşurlar. Örnek varsa üçüncü kişidir.";

/** Konuşmacının kendi hayatını anlattığı satır. Kurtarma bu satırı çıkarır. */
export const FABRICATED_MEMORY =
  /geçen gün|lisedeyken|ben sınava girerken|arkadaşım|dün girdiğim deneme|kendi yaşadığım/iu;

/**
 * Podcast satır sesleri aynı anda bu kadar üretilir. Sıralı bekleme bölümü dakikalarca tutuyordu.
 * 28 Ekim 2026 (Paket A): 6 → 10; 10 dakikaya uzayabilen podcast'te ~120 satır var, oynatıcı bölüm bölüm istiyor.
 */
export const PODCAST_TTS_CONCURRENCY = 10;

/**
 * İşleri `limit` şerit halinde birlikte çalıştırır. Bir şerit bitince sıradakini alır.
 * `Promise.all` şeritleri bekler; satırlar tek tek `for await` ile sıralanmaz.
 */
export async function mapWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  if (!items.length) return;
  let next = 0;
  let failed = false;
  const lanes = Math.max(1, Math.min(limit, items.length));
  async function runLane(): Promise<void> {
    for (;;) {
      if (failed) return;
      const index = next;
      next += 1;
      if (index >= items.length) return;
      try {
        await worker(items[index]!, index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  await Promise.all(Array.from({ length: lanes }, () => runLane()));
}

/**
 * İki sunuculu türlerde konuşma sırası kuralı (20 Ekim 2026, kör kıyas). Canlı podcast'te Kerem doğru
 * cevabı kendisi verip ardından "Ben tek ölçümü yeterli sanmışım" dedi; başka bir bölümde art arda iki
 * soru sordu, Ada ilgisiz bir tanımla devam etti, soruyu sonunda Kerem kendisi cevapladı. Yazar
 * (`podcastDuoBrief`) ve denetçi (G maddesi, `teacher-podcast.ts`) bu metni aynen okur.
 */
export const DUO_TURN_RULE =
  "Bir konuşmacı soru sorarsa öbürü hemen sonraki konuşma sırasında o soruyu cevaplar; bir sırada en çok bir soru " +
  "sorulur ve soruyu soran kendi sorusunu cevaplamaz ('Dur ve düşün:' dinleyene sorulur, cevabı 'Cevap:' satırıdır). " +
  // 30 Ekim 2026 canlı tur: "Kerem: Neden oran düşünce fiyatlar düşmüyor? Çünkü oran …" — soru ve cevabı aynı sesten.
  "Soru, sıranın son cümlesidir: aynı sırada ardından 'Çünkü …' gelmez; konuşmacı tahminini söyleyecekse soru kurmadan " +
  "söyler ('Bence …, çünkü …') ve öbürü doğrular ya da düzeltir. " +
  "Kerem bir yanılgıyı ('Ben … sanmışım / varsaymışım') yalnız doğrusu henüz söylenmemişken itiraf eder; doğru cevabı " +
  "kendisi verdiyse aynı konuda yanılgı itiraf etmez. Hiçbir konuşmacı kendi önceki cümlesiyle çelişmez. " +
  // 22 Ekim 2026 kör kıyas (2. tur): Kerem evet/hayır sorusu soruyor, Ada "Hayır; …" / "Evet; …" diye açıyordu;
  // yargıçlar "sesli okunan bilgi kartı destesi" dedi.
  "Cevap 'Evet;' ya da 'Hayır;' diye açılmaz: doğrudan bilgiyle, nedeniyle başlar. Sorular evet/hayır sorusu değil, " +
  "'neden', 'nasıl', 'ne fark eder' sorusudur. 'Çünkü' gerçek bir neden söyler; cümlenin kendisini tekrar etmez.";

/**
 * Açılış kancası (30 Ekim 2026, canlı tur: ders sonu podcast'i "Kavram, … -dır" tanım cümlesiyle diye
 * tanımla açıldı). Eski yazarda tek satır vardı, senarist yazarda hiç yoktu. Yazarlar (senarist, eski şema) ve
 * denetçinin J maddesi aynı metni okur; kod ilk cümlenin tanım olup olmadığını ölçer (`podcastFlowNotes`).
 */
export const OPENING_HOOK_RULE =
  "Podcast'in ilk cümlesi bir kanca: dinleyeni düşündüren somut bir durum, şaşırtıcı bir soru ya da öğrencilerin sık " +
  "düştüğü bir tuzak. Tanımla açma ('X, … -dir.' ilk cümle olmaz); tanım kancadan sonra gelir. İki seste kanca bir " +
  "soruysa sıra orada biter, ardından öbür konuşmacı konuşur. 'Bu bölümde şunları öğreneceğiz' gibi boş cümle yok.";

export function podcastDuoBrief(): string {
  return (
    "Ada (öğretmen) ile Kerem (öğrenci arkadaşı) gerçek bir sohbet gibi konuşarak akılda kalan bir ders anlatır. " +
    "Bütün podcast'te şunlar olsun: her kavramın ne olduğu ve neden öyle olduğu, somut bir örnek, sık yapılan " +
    "bir iki hata, sınavda çıkan nokta. Bunları her bölümde aynı sırayla dizme; bölümler farklı açılsın " +
    "(bir vaka, Kerem'in merakı, iki kavramın karşılaştırması). " +
    "Kerem doğal konuşur: merak eder, karıştırılan noktayı soru olarak sorar ('Yani … mı?'); Ada " +
    "nedenini söyleyerek cevaplar. Kerem 'Ben … sanmışım' diye itiraf etmez; yaygın hatayı 'Çoğu öğrenci … sanır' diye " +
    "söyler, Ada nedenini açıklar. Kerem Ada'nın cümlesini tekrar etmez; duyduğunu kendi örneğiyle ya da bir sonuçla " +
    "ileri taşır. Kerem merakla ya da bir kavramı karıştırarak açar; kendi hayatından anı anlatmaz. " +
    `${NO_FABRICATED_MEMORY_RULE} ` +
    `${DUO_TURN_RULE} ${KEREM_SHARE_RULE} ` +
    "Ada kaynaktan cümle okumaz; kendi sözleriyle, konuşur gibi anlatır ve bir açıklamayı art arda iki üç satırda " +
    "sürdürebilir. Aynı tanımı bir bölümde bir kez söyle; 'Tekrar edelim' yalnız son bölümde. " +
    "Bilgi taşımayan cümle kurma ('önemli nokta, … ele alınmasıdır', 'bu konu çok önemlidir' gibi); her cümle bir bilgi, " +
    "bir neden ya da bir örnek taşır. Bir olguyu söylediğinde nedenini ve sonucunu da söyle. " +
    "Benzetme açıklamanın yerine geçmez. Kaynakta olmayan sayı veya formül yok."
  );
}

/** Ölçülen okuma hızı (kelime/dk): iki seste sesler arası duraklarla ~88, tek seste ~95 (19 Ekim 2026). */
export const DUO_WORDS_PER_MINUTE = 88;
export const SINGLE_WORDS_PER_MINUTE = 95;

/** Senaryonun yaklaşık süresi (dakika), ölçülen okuma hızıyla. */
export function estimatedPodcastMinutes(words: number, speakers: "single" | "duo"): number {
  const perMinute = speakers === "duo" ? DUO_WORDS_PER_MINUTE : SINGLE_WORDS_PER_MINUTE;
  return Math.max(1, Math.round(words / perMinute));
}

/** Seçicinin süre etiketi: tabandan tavana aralık ("~4-10 dk"); Özet tek değer. Gerçek süre senaryodan hesaplanır. */
export function podcastMinutesLabel(length: PodcastLength): string {
  const spec = podcastLengthSpec(length);
  const low = estimatedPodcastMinutes(spec.words.min, spec.speakers);
  const high = estimatedPodcastMinutes(spec.words.max, spec.speakers);
  return low === high ? `~${low} dk` : `~${low}-${high} dk`;
}

/** Suggestions only. A goal never changes the selected source or authorizes production. */
export function podcastSuggestion(goal: string, hasMisses: boolean): {length:SelectablePodcastLength;reason:string} {
  const text = goal.toLocaleLowerCase("tr").normalize("NFC").replace(/[^\p{L}\d]+/gu," ").trim();
  if (/(?:^| )(?:hızlı tekrar|kısa tekrar|son tekrar|sınavdan önce|bir dakikada|1 dakikada|özet)(?: |$)/u.test(text))
    return {length:"ozet",reason:"Kısa tekrar için"};
  if (/(?:^| )(?:sıfırdan|temelden|ilk kez öğren|ilk defa öğren|yeni başlı|basitçe)/u.test(text))
    return {length:"basit",reason:"İlk kez öğrenmek için"};
  if (/(?:^| )(?:derinlemesine|ayrıntılı|detaylı|nedenleriyle)(?: |$)/u.test(text))
    return {length:"derin",reason:"Ayrıntıları anlamak için"};
  if (/(?:^| )(?:kendimi sına|kendimi dene|hatırlamak|hafıza|soru cevap|aklımda kal)/u.test(text))
    return {length:"soru_cevap",reason:"Hatırlamayı denemek için"};
  if (/(?:^| )(?:sohbet|diyalog)(?: |$)/u.test(text))
    return {length:"diyalog",reason:"Konuşarak öğrenmek için"};
  return hasMisses
    ? {length:"soru_cevap",reason:"Bu PDF’de zorlandığın konuları pekiştirmek için"}
    : {length:DEFAULT_PODCAST_LENGTH,reason:"Konuyu dinleyerek öğrenmek için"};
}
