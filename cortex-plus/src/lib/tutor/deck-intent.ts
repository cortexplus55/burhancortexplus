import { podcastSuggestion, type SelectablePodcastLength } from "@/lib/learning/podcast-formats";

/** Öğrencinin açık deste isteği. Konu işaretle belirtilmişse ders bağlamından ayrıca çözülür. */
export type DeckCommand = { kind: "true_false" | "flashcards"; count: number; topic: string | null; fromMistakes?: true };

const units = ["sifir", "bir", "iki", "uc", "dort", "bes", "alti", "yedi", "sekiz", "dokuz"];
const tens = ["", "on", "yirmi", "otuz", "kirk", "elli", "altmis", "yetmis", "seksen", "doksan"];
const fold = (s: string) => s.toLocaleLowerCase("tr")
  .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ç/g, "c")
  .replace(/ü/g, "u").replace(/ö/g, "o").replace(/ğ/g, "g");

/** Yalnız açık bir teklifin yanıtı. “Boş ver, mitozdan beş kart hazırla” yeni bir istektir. */
export function declinesStudyOffer(message: string): boolean {
  const line = fold(message.normalize("NFC").trim().replace(/[.!?…]+$/u, "")).replace(/[\s,]+/gu, " ");
  return /^(?:(?:bilge|hocam|lutfen) )*(?:hayir|(?:hayir )?(?:(?:bunu |teklifi )?iptal(?: et| eder misin)?|vazgec(?:tim)?|bos ?ver|simdi degil|istemiyorum|yapma|hazirlama|olusturma|gerek yok|reddet|onaylamiyorum))(?: (?:lutfen|hocam|bilge|tesekkurler|tesekkur ederim|sag ol))?$/u.test(line);
}

function numberWord(word: string): number | null {
  if (/^(?:0|[1-9]\d{0,5})$/u.test(word)) return Number(word);
  if (units.includes(word)) return units.indexOf(word);
  if (tens.indexOf(word) > 0) return tens.indexOf(word) * 10;
  if (word === "yuz") return 100;
  if (word === "bin") return 1000;
  return null;
}

const REQUEST = / (?:olustur|hazirla|uret|yap|cikart?|yapalim|olusturalim|hazirlayalim|olusturur musun(?:uz)?|(?:hazirlar|uretir|yapar|cikart?ir) misin(?:iz)?|(?:olusturabilir|hazirlayabilir|uretebilir|yapabilir|cikart?abilir) (?:misin(?:iz)?|miyiz)|(?:hazirlamani|olusturmani|uretmeni|yapmani) istiyorum)(?: acaba| olur mu)?$/u;
const FILLER = /^(?:bana|lutfen|bilge|hocam|simdi)$/u;
// Bir belgenin içeriğine erişim bu komutun kapsamında değil. Aktarılan sözler de emir sayılmaz.
const EXTERNAL = /(?:^| )(?:pdf|dosya|dokuman|belge|fotograf|gorsel|ekran goruntu|yukledigim|paylastigim)[\p{L}'’]*(?: |$)/u;
const REPORTED = /(?:^| )(?:soyledim|soylemistim|soyledi|yazdim|kosul olarak|der ki|diyor ki|demis|demistim)[\p{L}'’]*(?: |$)/u;
// Geçmişteki birkaç konuşma satırı öğrencinin yanlış defteri, sınavı veya kendi notları sayılmaz.
const PERSONAL_SOURCE = /(?:^| )(?:yanlis(?:larim|im| defteri| yaptigim| cozdugum| cevapladigim| yanitladigim)|eksiklerim|hatalarim|hata yaptigim|yaptigim hatalar|calistigim|isledigim|cozdugum|yanitlarim|cevaplarim|notlarim|notum|ders notlari|defter|kitabim|kitabimiz|dunku ders|dunku sinav|denemem|denemelerim|sinavim|sinav sonuc|sonuclarim|karnem|kutuphanem|odevim|odevlerim|destem|gecmisim|calismalarim|yapamadigim|cozemedigim|zorlandigim|bilmedigim|anlamadigim|eksik oldugum|zayif oldugum|basarisiz oldugum|yanlis cikan|kaynaklarim|(?:kaydettigim|hocanin|ogretmenin|hocamin|ogretmenimin) notlar|gecen(?: haftaki| ayki| yilki)? (?:ders|sinav|deneme))\p{L}*(?: |$)/u;
const POST_TOPIC = / (?:bu|su|o|ayni) (?:konudan|konuda|konu uzerinden|dersten)$/u;
const TF = "dogruyanlis";
const FORBIDDEN = /(?:^| )(?:iptal|vazgec\p{L}*|dur|bekle|hayir|yok|degil|istem\p{L}*|yapma\p{L}*|olusturma|hazirlama|uretme|asla|sakin|orne\p{L}*|mesela|diyelim|desem|diye|dedi\p{L}*|alinti|nasil|neden|nicin|kac|ne|kadar|ucret\p{L}*|kredi\p{L}*|fiyat\p{L}*|para|eger|belki|veya|yahut|ama|sonra|once|daha|fazla|az|yaklasik|en|mi|mu|tavsiye\p{L}*|yardim\p{L}*|dene|deneme|simdilik|ya|merhaba|selam|arkadas\p{L}*|izinsiz|ucretsiz|sil|vazgectim|hatirlat|demek|diyerek|soz|gec|asil|hic|kimin|kim|hangi|kime|kendi\p{L}*|oyun|odeme\p{L}*|onaysiz|bedava|sansina)(?: |$)/u;
const DEICTIC = /^(?:(?:bu|su|o|ayni|son|onceki|anlattigin|konustugumuz|isledigimiz) (?:konu|konuda|konuyla|ders|dersle|baslik|anlatim|metin|konumuz|soru|bolum)|son anlattigin (?:konu|ders)|bu|su|o|bunun|bununla|bunlarla|bununla ilgili|bunlarla ilgili|buradan|bundan|konu|konumuz|konustuklarimiz|anlattiklarin|son anlattiklarin)$/u;

/** Konusuz bir emir ile yorumlaması güvenli olmayan bir ön eki ayırt et. */
function subject(raw: string): string | null | undefined {
  if (!raw || DEICTIC.test(fold(raw))) return null;
  const qualifier = / (?:konusundan|konusunda|konusu icin|konulu|hakkinda|uzerine|uzerinden|ile (?:ilgili|alakali)|ilgili|alakali|icin|konusuyla (?:ilgili|alakali)|konusu hakkinda)$|['’]?(?:dan|den|tan|ten)$/u.exec(fold(raw));
  if (!qualifier) return undefined;
  const noun = raw.slice(0, qualifier.index).trim();
  // "Şu anki dersle" bir konu adı değil. "Kütle" ve "cümle" gibi
  // kelimelerin sonunu kesmeden açık araç hâli eklerini kaldır.
  const related = qualifier[0] === " ilgili" || qualifier[0] === " alakali";
  const form = fold(noun);
  if (related && (/^(?:su anki|simdiki|mevcut|isledigimiz|calistigimiz) (?:dersle|konuyla)$/u.test(form) || DEICTIC.test(form))) return null;
  const topic = !related ? noun
    : /[aeiou]y(?:la|le)$/u.test(form) ? noun.slice(0, -3)
    : /(?:lar|ler|z)(?:la|le)$/u.test(form) ? noun.slice(0, -2)
    : noun;
  const key = fold(topic);
  if (DEICTIC.test(key)) return null;
  // “Bu konu” yalnız başına ders bağlamına işaret eder. Önündeki bilinmeyen
  // sözleri konu başlığına dönüştürüp bir işlem başlatma.
  if (topic.length < 2 || topic.length > 300 || PERSONAL_SOURCE.test(key) || FORBIDDEN.test(key) ||
      /(?:^| )(?:bu|o|ayni|son|onceki|bana|hocam|peki|bilge|konu|konuda|konudan|dersten|buradan|bundan|bununla)(?: |$)/u.test(key) ||
      /(?:^| )(?:kart\p{L}*|flash\p{L}*|soru\p{L}*|dogruyanlis|yap|olustur|hazirla|uret|ve|deste|adet|tane|toplam|eksik|eksi|arti|yarim|bucuk)(?: |$)/u.test(key)) return undefined;
  return topic;
}

// Üretim eylemi asla serbest model metninden veya alıntıdan çıkarılmaz.
export type PodcastCommand = {
  kind: "podcast";
  length: SelectablePodcastLength;
  topic: string | null;
  pdf: boolean;
  weakFocus?: true;
};

const formats: Record<string, PodcastCommand["length"]> = {
  diyalog: "diyalog", sohbet: "diyalog", kisa: "ozet", ozet: "ozet", "hizli tekrar": "ozet",
  "bir dakikalik": "ozet", "1 dakikalik": "ozet", "soru cevap": "soru_cevap",
  basit: "basit", "basit anlatimli": "basit", derinlemesine: "derin", detayli: "derin",
};

// Yalnız tek başına anlamı açık bir amaç cümlesini ayır. Kalan metnin
// tamamı yine tek, olumlu ve kaynaklı bir podcast isteği olmalı.
const GOAL = /(?:bu konuyu )?ilk (?:kez|defa) öğren(?:iyorum|mek istiyorum)|(?:bu konuya )?yeni başlıyorum|kendimi (?:sınamak|denemek) istiyorum|hızlı tekrar yapmak istiyorum|derinlemesine öğrenmek istiyorum|sohbet dinlemek istiyorum/u;
const GOAL_ONLY = new RegExp(`^(?:${GOAL.source})[.!…]*$`, "u");
const FIRST_GOAL = new RegExp(`^(${GOAL.source})[ .,;!…]+`, "u");
const LAST_GOAL = new RegExp(`[ .,;!…]+(${GOAL.source})$`, "u");
function podcastGoal(text: string): boolean {
  return GOAL_ONLY.test(text.normalize("NFC").toLocaleLowerCase("tr").trim());
}

export function readPodcastCommand(
  message: string,
  history: readonly { role: "user" | "assistant"; text: string }[] = [],
): PodcastCommand | null {
  if (typeof message !== "string" || message.length > 480) return null;
  const input = message.normalize("NFC").trim().replace(/[.!?…]+$/u, "").replace(/ +/gu, " ");
  const lower = input.toLocaleLowerCase("tr");
  if (!lower.includes("podcast")) return null;
  // Ses dökümünde amaçla komut arasında noktalama olmayabilir.
  const edge = FIRST_GOAL.exec(lower) ?? LAST_GOAL.exec(lower);
  const goal = edge?.[1];
  const request = edge ? input.slice(0, edge.index) + input.slice(edge.index + edge[0].length) : input;
  const text = request.replace(/[, ]+/gu, " ");
  if (!/^[\p{L}\d '’]+$/u.test(text)) return null;
  const line = fold(text).replace(/(?: lutfen| hocam)$/u, "");
  const verb = REQUEST.exec(line);
  if (!verb || verb[0].startsWith(" cikar")) return null;
  const prefix = line.slice(0, verb.index);
  const ending = /(?:^| )(?:(?:bir )?(bir dakikalik|1 dakikalik|kisa|ozet|hizli tekrar|sohbet|diyalog|soru cevap|basit anlatimli|basit|detayli|derinlemesine) )?(?:bir )?podcast(?:i)?$/u.exec(prefix);
  if (!ending) return null;
  const selected = ending[1] ? formats[ending[1]] : undefined;
  const length = selected ?? podcastSuggestion(goal ?? "", false).length;
  const words = text.slice(0, ending.index).trim().split(" ");
  while (words.length && (FILLER.test(fold(words[0])) || fold(words[0]) === "peki")) words.shift();
  while (words.length && FILLER.test(fold(words.at(-1)!))) words.pop();
  const raw = words.join(" ");
  const key = fold(raw);
  // Yalnız öğrencinin açıkça seçtiği PDF ile ilişkili yanlışları kullan.
  // Sohbet geçmişi veya belge adı tek başına eksik konu kanıtı sayılmaz.
  const focus = /^bu pdf['’ ]?(?:de|te|deki|teki|den|ten) (.+)$/u.exec(key)?.[1];
  if (focus && (/^(?:eksiklerim|yanlislarim)(?:den|dan|e gore|a gore|le ilgili|la ilgili)$/u.test(focus) ||
      /^(?:eksik konularimdan|(?:eksik kaldigim|eksik oldugum|zorlandigim|yanlis yaptigim) konulardan)$/u.test(focus))) {
    return { kind: "podcast", pdf: true, topic: null, length, weakFocus: true };
  }
  if (/^bu pdf['’ ]?(?:den|ten)$/u.test(key)) return { kind: "podcast", pdf: true, topic: null, length };
  if (EXTERNAL.test(key) || REPORTED.test(key) || /(?:\d|podcast|dakika|kart|degil|['’](?: |$))/u.test(key)) return null;
  const topic = subject(raw);
  if (topic === undefined || (topic && topic.length < 3)) return null;
  if (!topic && !selected && !goal) {
    const last = history.slice(-8).reverse().find(turn => turn.role === "user");
    if (last && podcastGoal(last.text)) {
      return { kind: "podcast", topic, pdf: false, length: podcastSuggestion(last.text, false).length };
    }
  }
  return { kind: "podcast", topic, pdf: false, length };
}

export const SIMPLIFY_LAST_STEP = "Anlamadım. Son anlattığın adımı daha basit bir örnekle açıklar mısın?";

// Tek bir açıklama ve tek bir açık istek. İptal, alıntı, birden çok üretim
// veya konu değişikliği varsa bir parçasını koparıp ücretli komuta dönüştürme.
export function explanationDeckMessage(message: string): string | null {
  if (typeof message !== "string" || message.length > 480) return null;
  const text = message.normalize("NFC").trim().replace(/\s+/gu, " ");
  // Ses dökümünde bağlaçtan sonra duraklama olabilir. Adetteki virgülü koru.
  const m = /^(?:(?:bilge|hocam)[, ]+)?(?:(?:(?:bunu|burayi|bu adimi|son adimi) )?(?:tam )?anlamadim|(?:bunu |bir daha |tekrar )?(?:daha basit |ornekle |bir ornekle |tekrar )?(?:anlat|acikla|anlatir misin|aciklar misin))[,.!?]? (?:bir de|ve|sonra|ardindan|ve sonra|ayrica),? (.+)$/u.exec(fold(text));
  if (!m) return null;
  const part = text.slice(-m[1].length);
  const command = readDeckCommand(part) ?? readPodcastCommand(part);
  return command && !command.topic && !("pdf" in command && command.pdf) ? part : null;
}

/** Yalnız tamamı tek, olumlu, sayılı bir emir olan iletileri kabul et. Tahminî adetle işlem başlatma. */
export function readDeckCommand(message: string): DeckCommand | null {
  if (typeof message !== "string" || message.length > 480) return null;
  const input = message.normalize("NFC").trim().replace(/[.!?…]+$/u, "");
  if (!input || /[^\p{L}\d ,/'’-]|\d\s*,\s*\d|(?:^|[^\p{L}])['’]|['’](?:$|[^\p{L}])/u.test(input)) return null;
  // "On, beş" iki ayrı tahmindir. Virgülü silip on beş kart teklif etme.
  const parts = fold(input).split(/ *,[ ,]*/u);
  if (parts.some((part, index) => index > 0 && numberWord(part.split(" ")[0]!) !== null &&
      numberWord(parts[index - 1]!.split(" ").at(-1)!) !== null)) return null;
  const text = input.replace(/^bo[şs] *ver, +/iu, "")
    .replace(/do[gğ]ru(?:\s*[-/,]\s*|\s+(?:(?:mu|veya|ya da)\s+)?)yanl[iı][sş](?:\s+m[iı])?/giu, TF)
    .replace(/soru *- *cevap(?= +kart)/giu, "soru cevap")
    .replace(/[, ]+/gu, " ").replace(/benim (?:i|İ)çin/giu, "bana").trim();
  if (/[-/]/u.test(text)) return null;
  // Biçim konu başında da söylenebilir ("doğru yanlış olarak bu konudan ...").
  const words = text.split(" ");
  const keys = words.map(fold);
  if (EXTERNAL.test(keys.join(" ")) || REPORTED.test(keys.join(" "))) return null;
  // “Peki” ve “o zaman” sadece isteğin girişinde konuşma kalıbıdır.
  const opening = keys.findIndex((word) => !FILLER.test(word));
  if (opening >= 0) {
    let length = keys[opening] === "peki" ? 1 : 0;
    if (keys[opening + length] === "o" && keys[opening + length + 1] === "zaman") length += 2;
    keys.splice(opening, length);
    words.splice(opening, length);
  }
  while (FILLER.test(keys.at(-1) ?? "")) keys.pop();
  const trailing = POST_TOPIC.exec(keys.join(" "));
  if (trailing) keys.splice(-trailing[0].trim().split(" ").length);
  // "Az önce" tek başına bir talimat değildir. Yalnız bu dersin belirli
  // anlatımına açıkça atıf yapıldığında zaman ifadesini kaynağa bağla.
  const start = keys.findIndex(key => !FILLER.test(key));
  const reference = /^(?:(?:su an )?(?:calistigimiz|kaldigimiz|konustugumuz|anlattigin) (?:konudan|konuyla ilgili|dersten)|az once (?:anlattigin|konustugumuz) (?:konudan|konuyla ilgili|dersten)|(?:bu|su) (?:konuyu|dersi) tekrar etmek icin)(?= )/u.exec(keys.slice(start).join(" "));
  if (start >= 0 && reference) {
    const length = reference[0].split(" ").length;
    keys.splice(start, length, "bu", "konudan");
    words.splice(start, length, "bu", "konudan");
  }
  const command = REQUEST.exec(keys.join(" "));
  if (!command) return null;
  keys.splice(-command[0].trim().split(" ").length);
  const prefix = keys.join(" ");
  if (FORBIDDEN.test(prefix) || /(?:^| )(?:reddet|sormadan|bos ?ver)(?: |$)/u.test(prefix)) return null;
  const leading = keys.indexOf(TF);
  const front = leading >= 0 && keys.slice(0, leading).every((word) => FILLER.test(word));
  if (front) {
    const length = ["olarak", "seklinde", "formatinda"].includes(keys[leading + 1] ?? "") ? 2 : 1;
    words.splice(leading, length);
    keys.splice(leading, length);
    if (keys.includes(TF)) return null;
  }
  const index = keys.findIndex((word) => numberWord(word) !== null);
  if (index < 0) return null;
  let count = numberWord(keys[index]!);
  if (count === null) return null;
  let next = index + 1;
  if (tens.indexOf(keys[index]!) > 0 && units.indexOf(keys[next] ?? "") > 0) {
    count += units.indexOf(keys[next]!);
    next++;
  }
  const tail = keys.splice(next);
  keys.length = index;
  if (tail[0] === "adet" || tail[0] === "tane") tail.shift();

  const fresh = tail[0] === "yeni";
  if (fresh) tail.shift();
  const before = keys.indexOf(TF);
  const after = tail[0] === TF;
  if (before !== -1 && after) return null;
  if (before !== -1) {
    if (keys.slice(before + 1).some((k) => !FILLER.test(k) && !["olarak", "seklinde", "formatinda"].includes(k))) return null;
    keys.length = before;
  }
  if (after) {
    tail.shift();
    if (tail[0] === "olarak" || tail[0] === "seklinde") tail.shift();
  }
  const kind = front || before !== -1 || after ? "true_false" : "flashcards";
  const item = tail.join(" ");
  if (kind === "true_false") {
    if (!/^(?:kart(?:i)?|soru(?:su)?|ifade(?:si)?|testi)?$/u.test(item)) return null;
  } else if (!/^(?:(?:calisma|bilgi|hafiza|flas|flash|soru cevap) )?kart(?:i)?$|^flashcards?$|^tekrar karti$/u.test(item)) return null;

  let first = 0;
  while (first < keys.length && FILLER.test(keys[first]!)) first++;
  while (first < keys.length && FILLER.test(keys.at(-1)!)) keys.pop();
  const raw = words.slice(first, keys.length).join(" ");
  if (/\d/u.test(raw) || (trailing && raw)) return null;
  // “Beş kartı çıkar” silme isteği olabilir. Kaynak veya konu olmadan üretim teklif etme.
  if (command[0].startsWith(" cikar") && ((!raw && !trailing) ||
      /^(?:sistemden|siradan)$/u.test(fold(raw)) ||
      /(?:^| )(?:favoriler|set(?:ler)?)(?:im|in|imiz|iniz)?(?:den|ten)$/u.test(fold(raw)) ||
      /(?:^| )(?:liste|deste|kutu|paket|grup|kutuphane|koleksiyon|arsiv|cop)\p{L}*(?: |$)/u.test(fold(raw)))) return null;
  // Yalnız açık, olumlu defter isteği. Kişisel kaynaklar genel bir konuya
  // dönüşmez. Başlık öğrenciye gösterilir, asıl kapsamı sunucu okur.
  if (/^(?:(?:yanlis|hata) yaptigim (?:konulardan|sorulardan)|yanlislarimdan|yanlis(?:lar)? defterimden|yaptigim hatalardan)$/u.test(fold(raw))) {
    // "Tekrar kartı" kart türü, "kartı çıkar" veya "tekrar kartını çıkar" silme anlamına gelebilir.
    if (command[0].startsWith(" cikar") && item !== "tekrar karti" && (!fresh || !/^(?:bilgi|calisma|hafiza) karti$/u.test(item))) return null;
    return { kind, count, topic: "Yanlışlar Defteri · Açık konular", fromMistakes: true };
  }
  const topic = subject(raw);
  return topic === undefined ? null : { kind, count, topic };
}

/** Yalnız açık ve tek bir seçili PDF isteği. Adet, kart türü ve fiil aynı sıkı denetimden geçer.
 * Belge adı veya konu tahmini yok. Dosya kimliği ayrıca doğrulanmalıdır. */
export function readPdfDeckCommand(message: string): DeckCommand | null {
  if (typeof message !== "string" || message.length > 480) return null;
  const line = fold(message.normalize("NFC").trim());
  const match = /^(?:(?:bana|lutfen|bilge|hocam|simdi|peki)[ ,]+)*(?:su an +)?(?:bu|sectigim|secili(?: +olan)?) +pdf['’ ]?(?:den|ten|yi +kullan(?:arak|ip)),? +(.+)$/u.exec(line);
  if (!match) return null;
  const command = readDeckCommand("Bu konudan " + match[1]);
  return command?.topic === null ? command : null;
}

const CARD_TASK = /(?:^| )(?:kart(?:i|lar|lari)?|flashcards?|dogru(?:[ /-]+| (?:mu|veya|ya da) )yanlis)(?: |$)/u;

// Yalnız netleştirme ve güvenli ses doğrulaması için. Tek başına ücretli işlem başlatamaz.
export function asksForPdfDeck(message: string): boolean {
  if (message.length > 480) return false;
  if (readPdfDeckCommand(message)) return true;
  const line = requestForClarification(message);
  return !!line && /(?:^|[ .])pdf(?:['’]?\p{L}*)?(?: |$)/u.test(line) &&
    CARD_TASK.test(line);
}

export function pdfDeckQuestion(command: DeckCommand | null) {
  if (!command) return "Tek bir PDF seçip kaç kart istediğini söyler misin?";
  return deckIssue(command) ?? `${command.count} kart için bir PDF seçer misin?`;
}

// Yalnız netleştirme için. Konuya çevrilemeyen açık bir istek normal sohbet ücreti doğurmasın.
function requestForClarification(message: string): string | null {
  if (typeof message !== "string" || message.length > 480) return null;
  const line = fold(message.normalize("NFC").trim().replace(/[.!?…]+$/u, ""))
    .replace(/[\s,]+/gu, " ").replace(/ (?:lutfen|hocam)$/u, "");
  const verb = REQUEST.exec(line);
  if (!verb || REPORTED.test(line) || /[“”"«»]|(?:^| )['’]|['’](?: |$)/u.test(line)) return null;
  const prefix = line.slice(0, verb.index);
  return /(?:^| )(?:kredi\p{L}*|fiyat\p{L}*|ucret\p{L}*|iptal|vazgec\p{L}*|dur|bekle|hayir|degil|sakin|ornegin|istem\p{L}*|mesela|deme|diye|dedi\p{L}*|nasil|neden|kac|yapma|hazirlama|uretme|olusturma|cikarma|asla)(?: |$)/u.test(prefix)
    ? null : prefix;
}

export function unclearDeckRequest(message: string): boolean {
  const prefix = requestForClarification(message);
  return !!prefix && CARD_TASK.test(prefix);
}

export function unclearPodcastRequest(message: string): boolean {
  const prefix = requestForClarification(message);
  return !!prefix && /(?:^| )podcast(?:i|ler|leri)?$/u.test(prefix) &&
    !readPodcastCommand(message) && !explanationDeckMessage(message);
}

export function deckIssue(cmd: DeckCommand): string | null {
  const limit = cmd.kind === "true_false" ? 20 : 25;
  if (Number.isInteger(cmd.count) && cmd.count >= 4 && cmd.count <= limit) return null;
  return cmd.kind === "true_false"
    ? "Doğru yanlış için 4 ile 20 arasında bir sayı söyler misin?"
    : "Çalışma kartları için 4 ile 25 arasında bir sayı söyler misin?";
}

// Bir selamlaşmayı, arayüz durumunu veya önceki işlemin sonucunu konu sanma.
const NON_LESSON = /(?:^| )(?:selam\p{L}*|merhaba\p{L}*|tesekkur\p{L}*|sag ol|nasilsin\p{L}*|yardim\p{L}*|bugun ne|hangi konu\p{L}*|ne konus\p{L}*|dinliyorum|evet|hayir|peki|tamam\p{L}*|anladim|anlamadim|tekrar|devam|daha basit|ornek ver|beni yokla|kart\p{L}*|flashcard\p{L}*|dogru yanlis|olustur\p{L}*|hazirla\p{L}*|kredi\p{L}*|mikrofon\p{L}*|sesim|sesin|sesli gorusme|baslayalim|bir sey|sorabilir|konusalim|ne yapabilir\p{L}*|duyuyor\p{L}*|iptal|vazgec\p{L}*|bu konu\p{L}*|bunu|bana ne|ne ogren\p{L}*|bilge|gunaydin|hata|uzgunum|pardon|baglanti|deneyin|belirsiz|seni|benim|adim|bilmiyorum|hazirim|buradayim|harika|guzel|iyiyim|hos geldin|hosca kal|gorusu\p{L}*|iyi gunler|iyi aksamlar|iyi geceler)(?: |$)/u;
const AUDIO_CHECK = /(?:^| )(?:ses (?:test\p{L}*|kontrol\p{L}*|geliyor|var|yok|denem\p{L}*)|sesini duy\p{L}*|yaziya dokul\p{L}*|ekrandaki yazidan|dogru duydugumu|burada misin|orada misin|beni duy\p{L}*|duyabiliyor\p{L}*|soyledigim kelimeleri|sesimi|alo|deneme deneme)(?: |$)/u;
const ANSWER_WORD = /^(?:bence|galiba|sanirim|cevap|cevabim|yanit|yanitim|dogru|dogrudur|yanlis|yanlistir|secenek|secenegi|secenegini|sik|sikki|sikkini|isaretliyorum|isaretledim|seciyorum|sectim|diyorum|olabilir|tane|adet|[a-e])$/u;
const PROMPT_WORD = /^(?:ne|neden|nasil|hangi|kac|mi|mu|bir|ben|sen|bana|sana|iyi|cok|peki|olur|anlat\p{L}*|acikla\p{L}*|ogret\p{L}*|misin|musun|lutfen|tamam|bilmem|yok|haydi|hadi|soru|dakika|su|bu|o|konu|olsun|dersten|bakalim|hocam|daha|yavas|tekrar|et|anlasildi|ver|ders|yap|simdi|sor|bekle|dur|tamamdir)$/u;
const TOPIC_CUE = /(?:^| )(?:nedir|neden|nasil|nicin|hangi|kac|ne demek|nelerdir|anlat\p{L}*|acikla\p{L}*|ogret\p{L}*|farki|hakkinda)(?: |$)/u;

// Kısa yanıtlar, ses ayarları ve son adımı açma istekleri yeni bir konu başlatmaz.
const DECISION = /^(?:bos ?ver|simdi degil|istemiyorum|yapma|gerek yok|reddet|onayla|onaylamiyorum|bitti|yeter)(?: (?:lutfen|hocam|bilge))?$/u;
const FOLLOW_UP = /^(?:lutfen )?(?:(?:biraz |daha )*(?:yavas|hizli|sesli|sessiz) (?:konus|anlat|oku)\p{L}*|ornekle|(?:bir )?ornek(?:le| vererek| verip)? (?:acikla|anlat|goster)\p{L}*|(?:ayni|bu|su|o) (?:konuyu|adimi|ornegi|soruyu|bolumu) (?:anlat|acikla|coz|tekrarla)\p{L}*|kisalt\p{L}*|ne demek istedin|siradaki ne|konusmayi bitir|ozetle\p{L}*)(?: misin| musun)?(?: lutfen)?$/u;

export function resolveDeckTopic(
  command: DeckCommand | PodcastCommand,
  history: readonly { role: "user" | "assistant"; text: string }[],
): string | null {
  if (command.topic) return command.topic.trim().slice(0, 300) || null;
  let explanation: string | null = null;
  const recent = history.slice(-8);
  for (let i = recent.length - 1; i >= 0; i--) {
    const turn = recent[i]!;
    const text = turn.text.replace(/\s+/gu, " ").trim();
    if (command.kind === "podcast" && turn.role === "user" && podcastGoal(text)) continue;
    if (text.length < 3 || /https?:|@|[<>]|\d{7}/iu.test(text) || readDeckCommand(text) || readPodcastCommand(text) || explanationDeckMessage(text) || asksForPdfDeck(text)) continue;
    const plain = fold(text).replace(/[^\p{L}\d]+/gu, " ").trim();
    // Hitap içeren gerçek ders sorusunu da tanı. Dönen başlık geçmişle birebir eşleşsin.
    const key = turn.role === "user"
      ? plain.replace(/^(?:(?:bilge|hocam|lutfen) )+/u, "")
      : plain;
    if (turn.role === "user" && !TOPIC_CUE.test(key)) {
      if (/^(?:bence|sanirim|galiba|cevabim|yanitim|cevap olarak|tahminim) /u.test(key) ||
          /^(?:fikrim yok|cozemedim|bilemedim|yanlis oldu|bir daha soyle(?:r misin)?)(?: lutfen)?$/u.test(key)) continue;
      // “Kloroplast” tek başına bir başlık olabilir. Bir kavrama sorusunun
      // hemen ardından gelirse önceki dersi koru. Konu seçimini ayır.
      const previous = recent[i - 1];
      if (previous?.role === "assistant" && !text.endsWith("?") && key.split(" ").length <= 3) {
        const question = fold(previous.text.trim().split(/[.!]/u).at(-1) ?? "").trim();
        if (question.endsWith("?") && /(?:^| )(?:hangi|hangisi|kac|nerede|nedir|nasil|neden|ne|kim)[ ?]/u.test(question)
          && !/(?:^| )(?:konu|ders|baslik|calisalim|anlatayim|ogrenmek|inceleyelim)\p{L}*(?:[ ?]|$)/u.test(question)) continue;
      }
    }
    if (DECISION.test(key) || FOLLOW_UP.test(key) || PERSONAL_SOURCE.test(key) || /(?:^| )podcast\p{L}*(?: |$)/u.test(key)) continue;
    if (NON_LESSON.test(key) || AUDIO_CHECK.test(key) || /^(?:test|deneme|ses|test test)$/u.test(key) || subject(key) === null) continue;
    const words = key.split(" ");
    if (words.every((word) => numberWord(word) !== null || ANSWER_WORD.test(word))) continue;
    if (!words.some((word) => /\p{L}{3}/u.test(word) && !PROMPT_WORD.test(word))) continue;
    if (turn.role === "user") {
      if (TOPIC_CUE.test(key) || words.length <= 3 || text.endsWith("?")) return text.slice(0, 300);
      if (explanation) return explanation;
    } else if (!explanation && words.length >= 5 && !text.endsWith("?")) {
      explanation = text.slice(0, 300);
    }
  }
  return explanation;
}
