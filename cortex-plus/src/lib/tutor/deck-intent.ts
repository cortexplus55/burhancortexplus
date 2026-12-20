/** Öğrencinin açık deste isteği. Konu işaretle belirtilmişse ders bağlamından ayrıca çözülür. */
export type DeckCommand = { kind: "true_false" | "flashcards"; count: number; topic: string | null };

const units = ["sifir", "bir", "iki", "uc", "dort", "bes", "alti", "yedi", "sekiz", "dokuz"];
const tens = ["", "on", "yirmi", "otuz", "kirk", "elli", "altmis", "yetmis", "seksen", "doksan"];
const fold = (s: string) => s.toLocaleLowerCase("tr")
  .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ç/g, "c")
  .replace(/ü/g, "u").replace(/ö/g, "o").replace(/ğ/g, "g");

function numberWord(word: string): number | null {
  if (/^(?:0|[1-9]\d{0,5})$/u.test(word)) return Number(word);
  if (units.includes(word)) return units.indexOf(word);
  if (tens.indexOf(word) > 0) return tens.indexOf(word) * 10;
  if (word === "yuz") return 100;
  if (word === "bin") return 1000;
  return null;
}

const REQUEST = / (?:olustur|hazirla|uret|yap|olusturur musun(?:uz)?|hazirlar misin(?:iz)?|uretir misin(?:iz)?|yapar misin(?:iz)?|(?:olusturabilir|hazirlayabilir|uretebilir|yapabilir) misin(?:iz)?|(?:hazirlamani|olusturmani|uretmeni|yapmani) istiyorum)$/u;
const FILLER = /^(?:bana|lutfen|bilge|hocam|simdi)$/u;
const TF = "dogruyanlis";
const FORBIDDEN = /(?:^| )(?:iptal|vazgec\p{L}*|dur|bekle|hayir|yok|degil|istem\p{L}*|yapma\p{L}*|olusturma|hazirlama|uretme|asla|sakin|orne\p{L}*|mesela|diyelim|desem|diye|dedi\p{L}*|alinti|nasil|neden|nicin|kac|ne|kadar|ucret\p{L}*|kredi\p{L}*|fiyat\p{L}*|para|eger|belki|veya|yahut|ama|sonra|once|daha|fazla|az|yaklasik|en|mi|mu|tavsiye\p{L}*|yardim\p{L}*|dene|deneme|simdilik|ya|merhaba|selam|arkadas\p{L}*|izinsiz|ucretsiz|sil|vazgectim|hatirlat|demek|diyerek|soz|gec|asil|hic|kimin|kim|hangi|kime|kendi\p{L}*|oyun|odeme\p{L}*|onaysiz|bedava|sansina)(?: |$)/u;
const DEICTIC = /^(?:(?:bu|su|o|ayni|son|onceki|anlattigin|konustugumuz|isledigimiz) (?:konu|konuyla|ders|baslik|anlatim|metin|konumuz|soru|bolum)|bu|su|o|bunun|bununla|bunlarla|bununla ilgili|bunlarla ilgili|buradan|bundan|konu|konumuz|konustuklarimiz|anlattiklarin)$/u;

/** Konusuz bir emir ile yorumlaması güvenli olmayan bir ön eki ayırt et. */
function subject(raw: string): string | null | undefined {
  if (!raw || DEICTIC.test(fold(raw))) return null;
  const qualifier = / (?:konusundan|konusunda|konusu icin|konulu|hakkinda|uzerine|ile ilgili|ilgili|icin|konusuyla ilgili|konusu hakkinda)$|['’]?(?:dan|den|tan|ten)$/u.exec(fold(raw));
  if (!qualifier) return undefined;
  const topic = raw.slice(0, qualifier.index).trim();
  const key = fold(topic);
  if (DEICTIC.test(key)) return null;
  if (topic.length < 2 || topic.length > 300 || FORBIDDEN.test(key) ||
      /(?:^| )(?:kart\p{L}*|flash\p{L}*|soru\p{L}*|dogruyanlis|yap|olustur|hazirla|uret|ve|deste|adet|tane|toplam|eksik|eksi|arti|yarim|bucuk)(?: |$)/u.test(key)) return undefined;
  return topic;
}

/** Yalnız tamamı tek, olumlu, sayılı bir emir olan iletileri kabul et. Tahminî adetle işlem başlatma. */
export function readDeckCommand(message: string): DeckCommand | null {
  if (typeof message !== "string" || message.length > 480) return null;
  const input = message.normalize("NFC").trim().replace(/[.!?…]+$/u, "");
  if (!input || /[^\p{L}\d ,/'’-]|\d\s*,\s*\d|(?:^|[^\p{L}])['’]|['’](?:$|[^\p{L}])/u.test(input)) return null;
  const text = input.replace(/do[gğ]ru(?:\s*[-/]\s*|\s+|\s+mu\s+)yanl[iı][sş](?:\s+m[iı])?/giu, TF)
    .replace(/[, ]+/gu, " ").replace(/benim (?:i|İ)çin/giu, "bana").trim();
  if (/[-/]/u.test(text)) return null;
  // Biçim konu başında da söylenebilir ("doğru yanlış olarak bu konudan ...").
  const words = text.split(" ");
  const keys = words.map(fold);
  while (FILLER.test(keys.at(-1) ?? "")) keys.pop();
  const command = REQUEST.exec(keys.join(" "));
  if (!command) return null;
  keys.splice(-command[0].trim().split(" ").length);
  if (FORBIDDEN.test(keys.join(" "))) return null;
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
  } else if (!/^(?:(?:calisma|bilgi|hafiza|flas|flash|soru cevap) )?kart(?:i)?$|^flashcards?$/u.test(item)) return null;

  let first = 0;
  while (first < keys.length && FILLER.test(keys[first]!)) first++;
  while (first < keys.length && FILLER.test(keys.at(-1)!)) keys.pop();
  const raw = words.slice(first, keys.length).join(" ");
  if (/\d/u.test(raw)) return null;
  const topic = subject(raw);
  return topic === undefined ? null : { kind, count, topic };
}

// Yalnızca açıklama istemek için kullanılır. Bu yol asla üretim başlatmaz.
export function unclearDeckRequest(message: string): boolean {
  if (message.length > 480) return false;
  const line = fold(message.trim().replace(/[.!?…]+$/u, "")).replace(/\s+/gu, " ");
  return REQUEST.test(line) && /(?:^| )(?:kart(?:i|lar|lari)?|flashcards?|dogru[ /-]+yanlis)(?: |$)/u.test(line)
    && !/(?:^| )(?:kredi|iptal|vazgec|dur|sakin|ornegin|istemiyorum|mesela|deme|diye|nasil|neden|kac)(?: |$)/u.test(line);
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
const PROMPT_WORD = /^(?:ne|neden|nasil|hangi|kac|mi|mu|bir|ben|sen|bana|sana|iyi|cok|peki|olur|anlat\p{L}*|acikla\p{L}*|ogret\p{L}*|misin|musun|lutfen|tamam|bilmem|yok|haydi|hadi|soru|dakika|su|bu|o|konu|olsun|dersten|bakalim|hocam|daha|yavas|tekrar|et|anlasildi|ver|ders|yap|simdi|sor|bekle|dur|tamamdir)$/u;
const TOPIC_CUE = /(?:^| )(?:nedir|neden|nasil|nicin|hangi|kac|ne demek|nelerdir|anlat\p{L}*|acikla\p{L}*|ogret\p{L}*|farki|hakkinda)(?: |$)/u;

export function resolveDeckTopic(
  command: DeckCommand,
  history: readonly { role: "user" | "assistant"; text: string }[],
): string | null {
  if (command.topic) return command.topic.trim().slice(0, 300) || null;
  let explanation: string | null = null;
  for (const turn of history.slice(-8).reverse()) {
    const text = turn.text.replace(/\s+/gu, " ").trim();
    if (text.length < 3 || /https?:|@|[<>]|\d{7}/iu.test(text) || readDeckCommand(text)) continue;
    const key = fold(text).replace(/[^\p{L}\d]+/gu, " ").trim();
    if (NON_LESSON.test(key) || subject(key) === null) continue;
    const words = key.split(" ");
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
