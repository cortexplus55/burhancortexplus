import { compactClaims } from "./compact-claims";
import { provesPolarityPair } from "./meaning-polarity";
import { statementForms } from "./statement-forms";
import { lessonRequest } from "./turn-intent";
import { localEquivalent, trendMatches } from "./meaning-local";
import { safeApproval, provesDerivation } from "./meaning-guard";

/** Kayıtlı sorudaki ölçütler güvenilir girdidir. Öğrencinin metni ölçüt ekleyemez. */
export type AnswerRubric = {
  alternatives?: string[][];
  misconceptions?: { phrase: string; point: number }[];
};

const normalize = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr")
  .replace(/−/gu, "-").replace(/[’‘]/gu, "'").replace(/\s+/gu, " ").trim();

/** Sadece teyit edilen bir kısmi yanıt için. Öğrenciye yalnız soru kökündeki sözcükleri göster. */
export function partialFollowUp(prompt: string, student: string, criteriaCount: number): string {
  const pair = criteriaCount === 2 && /^(\p{L}+) ve (\p{L}+) (?:nasıl|hangi yönde) değişir\??$/u.exec(normalize(prompt));
  if (pair) {
    const tokens: string[] = normalize(student).match(/\p{L}+/gu) ?? [];
    const missing = pair.slice(1).filter(subject => !tokens.includes(subject));
    if (missing.length === 1) return "Yazdığın kısım doğru. Peki " + missing[0] + " nasıl değişir? Bunu da yanıtının sonuna ekle.";
  }
  return "Yazdığın kısım doğru. Sadece eksik kalan noktayı yazdığın yanıtın sonuna ekler misin?";
}

export function asksForSupport(text: string): boolean {
  if (lessonRequest(text)) return true;
  const s = normalize(text);
  return /[?？]/u.test(s) ||
    /(?:^|\s)(?:bilmiyorum|anlamadım|anlamıyorum|anlayamadım|anlayamıyorum|tekrar açıkla|bana anlat|açıklar mısın|tekrar anlat|nasıl başlarım|nereden başlayayım|çözemedim|yapamadım|yardımcı olur musun|çözümü söyleme|cevabı verme|cevabı söyleme|anlatır mısın|yardım|ipucu|pas geç|emin değilim|hatırlamıyorum|help|[iı] don't (?:know|understand)|[iı] do not (?:know|understand)|please explain|(?:mı|mi|mu|mü)(?:dır|dir|dur|dür|sın|sin|sun|sün)?)(?=$|[\s.!,:])/u.test(s);
}

// Bir sınıfa üyeliğin ne doğrulanabildiği ne de dışlanabildiği soruluyorsa
// "olabilir" kanıtın parçasıdır. İki yön, özne ve üst sınıf birlikte doğrulanır.
function provesUncertainty(text: string, points: string[], source: string): boolean {
  if (points.length !== 2 || text.length > 300) return false;
  const keys = points.map(p => normalize(p).replace(/[.]$/u, ""));
  const subject = keys.map(p => /^(\p{L}{2,}) olduğu (?:da )?kesin değildir$/u.exec(p)?.[1]).find(Boolean);
  if (!subject || !keys.some(p => p === subject + " olmadığı da kesin değildir" || p === subject + " olmadığı kesin değildir")) return false;
  const claim = /^(\p{L}+) (?:de|da) olabilir[,;] başka bir (\p{L}+) (?:de|da)(?: olabilir)?[.;] (?:iki|her iki) yönde de kesin (?:karar veremem|karar verilemez|konuşamam)[.]?$/u.exec(normalize(text));
  if (!claim || claim[1] !== subject || claim[2] === subject) return false;
  const facts = normalize(source).split(/[.!;]+/u).map(s => s.trim());
  return facts.includes("bir " + claim[2] + " " + subject + " olabilir") &&
    facts.some(f => f === subject + " dışındaki bir tür de olabilir" || f === "başka bir " + claim[2] + " de olabilir");
}

// Tek bir tam cümleyi kendi ölçütüne bağla. Açıklamada başka bir iddia
// varsa ya da iki ölçüt aynı ifadeye uyuyorsa bu yoldan puan çıkarma.
function partialStatement(text: string, points: string[], prompt: string) {
  if (points.length !== 2 || text.length > 180) return;
  const clause = (v: string) => normalize(v).replace(/[.]$/u, "");
  const given = clause(text);
  const keys = points.map(clause);
  const subject = /^(\p{L}+) olduğuna emin olamam$/u.exec(given)?.[1];
  const matched = keys.map(key => {
    if (subject && keys.includes(subject + " olmadığı da kesin değildir")) return key === subject + " olduğu kesin değildir";
    if (!/(?: değişmez| sabit kalır)$/u.test(key)) return false;
    const noun = key.replace(/ (?:değişmez|sabit kalır)$/u, "");
    if (/^gerçek (?:uzaklık|mesafe)$/u.test(noun)) {
      return /(?:harita|ölçek|kroki)/u.test(normalize(prompt)) &&
        /^(?:arazi üzerindeki|arazideki|gerçek) (?:mesafe|uzaklık) (?:değişmez|aynı kalır|sabit kalır)$/u.test(given);
    }
    const range = /^(\p{L}+) açıklığı$/u.exec(noun);
    if (range) {
      const extremes = /^en (?:yüksek|büyük) ve en (?:düşük|küçük) (\p{L}+) arasındaki fark (?:korunur|sabit kalır|değişmez)$/u.exec(given);
      return extremes?.[1] === range[1];
    }
    const size = /^(\p{L}{3,}) boyutu$/u.exec(noun);
    const same = /^(\p{L}{3,}?)n?[ıiuü]n boyutu (?:aynı|sabit)$/u.exec(given);
    return !!size && same?.[1] === size[1];
  });
  if (matched.filter(Boolean).length === 1) return matched;
}

export function needsClarification(text: string): boolean {
  return !text.trim() || text.length > 2000 || asksForSupport(text) ||
    /(?:^|\s)(?:belki|bence olabilir|sanırım|galiba|olabilir|ya da|veya|yoksa|maybe|perhaps|not sure)(?=$|[\s.!,:])/u.test(normalize(text));
}

// Keep short symbols, operands, signs, units and word order. No prefix/substring scoring.
function words(s: string): string[] {
  const clean = s.normalize("NFC").replace(/[₀-₉]/gu, d => String("₀₁₂₃₄₅₆₇₈₉".indexOf(d)))
    .replace(/−/gu, "-").replace(/[’‘]/gu, "'").replace(/(\d),(?=\d)/gu, "$1.");
  const tokens = clean.match(/[\p{L}\p{M}\p{N}]+(?:[.,]\d+)?|[^\s,;:.!?]/gu) ?? [];
  return tokens.map((w, i) => {
    // SI prefixes and chemical symbols are case sensitive. Preserve isolated
    // variables too, except Turkish conjunctions and sentence-initial articles.
    // Cümle başında zamanı belirten "O", oksijen veya bir değişken değildir.
    if (i === 0 && w === "O" && /^(?:dönem|zaman|tarih|gün|ay|yıl|çağ|sıra|an)(?:da|de|ta|te|dan|den|tan|ten)?$/u.test(tokens[1] ?? "")) return "o";
    const symbol = /^(?:[A-Za-z]\d*|[A-Z]{2,}\d*|[a-z]+[A-Z][a-zA-Z]*|[A-Z].*\d.*)$/u.test(w);
    const unit = i > 0 && /\d/u.test(tokens[i-1]) && /^[A-Za-zµμΩ]{1,4}$/u.test(w);
    return symbol || unit ? w : w.toLocaleLowerCase("tr");
  });
}

function isPhrase(sentence: string[], at: number, phrase: string[]): boolean {
  return phrase.length > 0 && phrase.every((w, i) => w === sentence[at + i]);
}

function includesPhrase(sentence: string[], phrase: string[]): boolean {
  return sentence.some((_, i) => isPhrase(sentence, i, phrase));
}

const connectors = new Set(["ve", "çünkü", "dolayısıyla", "yani", "and", "because", "therefore"]);
const hasDenial = (tokens: string[]) => tokens.some(w =>
  /^(?:değil\p{L}*|yok|yanlış|hayır|asla|not|never|no|but|ama|fakat|ancak|\p{L}+(?:maz|mez|mıyor|miyor|muyor|müyor))$/u.test(w));

// Hints use only the question already on screen. A partially correct reply,
// a failed model call or a request for help must never unlock the stored key.
export function methodHint(prompt: string, type: "explain" | "numerical" = "explain"): string | undefined {
  const q = prompt.slice(0, 600).normalize("NFC").toLowerCase().replace(/i\u0307/gu, "i")
    .replace(/[’‘]/gu, "'").replace(/\s+/gu, " ");
  if (/fotosentez/u.test(q) && /ışığ|ışık|lamba/u.test(q) && /görev|ne sağlar|rolü/u.test(q)) {
    return "İki bitkinin de suyu ve havası var. Yalnız birini karanlıkta bıraktığında ne eksik kalır? Malzeme ile onu dönüştürmek için gerekeni ayır.";
  }
  if (/oranı/u.test(q) && /(?:ilk|birinci) (?:sayı|terim)/u.test(q)) {
    return "Sayıları şimdilik kapat. Sorudaki iki adı okuduğun sırayla yaz. Sonra her adın altına kendi sayısını koy.";
  }
  if (/(?:gerekli|zorunlu|necessary)/u.test(q) && /(?:yeterli|yeter mi|sufficient)/u.test(q)) {
    return "Her kare dikdörtgendir. Peki her dikdörtgen kare mi? Sen de koşulun iki yönünü ayrı dene.";
  }
  if (/(?:fiyat|birim ücret|birim maliyet|unit price)/u.test(q) &&
      /(?:satın al|alım gücü|kaç (?:adet|tane)|how many|purchase)/u.test(q)) {
    return "Bütçeyi sabit tut. Önce eski birim fiyata, sonra yenisine böl. Aldığın miktarları aynı sırayla karşılaştır.";
  }
  if (/\b(?:print|display|output|console|stdout)\b/u.test(q) && /\b(?:return|returns|returned)\b/u.test(q)) {
    return "Her çağrı için iki kutu düşün. Birine ekranda gördüğünü, diğerine değişkene atanan değeri yaz. Bunlar farklı olabilir.";
  }
  if (/(?:güneş|yerel saat|yerel öğle|local noon|solar noon)/u.test(q) &&
      /(?:önce|sonra|erken|geç mi|earlier|later|first)/u.test(q)) {
    return "Bir yerde öğle çoktan geçtiyse orada daha erken yaşanmıştır. İki yeri doğudan batıya dizip bu sırayla karşılaştır.";
  }
  if (/(?:anlatıcı|konuşmacı|narrator|speaker)/u.test(q)) {
    return "Eylemi kimin yaptığını bul. “Gördüm” ile “gördü” sözlerindeki kişi ekleri sana nasıl bir ipucu veriyor?";
  }
  if (/(?:basınç|pressure)/u.test(q) && /(?:kuvvet|force)/u.test(q) && /(?:alan|yüzey|area|surface)/u.test(q)) {
    return "Aynı yükü önce geniş, sonra dar bir tabana paylaştır. Bir birimlik alana düşen payı karşılaştır.";
  }
  if (/\b(?:must|have to|has to|had to|need to|required|compulsory|obligatory|optional|permitted)\b/u.test(q)) {
    return "Mecburiyet ile yasak farklıdır. Olumsuzluk eyleme mi, onu yapmak zorunda olmaya mı ait?";
  }
  if (/(?:emin mi|kesinlik|olasılık|ihtimal|certain|uncertain)/u.test(q)) {
    return "Olayın olup olmayacağıyla konuşanın ne kadar emin olduğunu ayır. Sözü hangi kelime yumuşatıyor ya da güçlendiriyor?";
  }
  if (/(?:sayım defteri|nüfus kaydı|mektup|günlük|arşiv belgesi|tutanak|birinci el kaynak)/u.test(q) &&
      /(?:niçin|neden|ne işe|birinci el|hangi kaynak)/u.test(q)) {
    return "İncelediğin olay ne zaman yaşandı? Elindeki belgeyi kim, ne zaman oluşturdu? Bu ikisi arasındaki bağı düşün.";
  }
  if (/(?:önce|sonra|earlier|later|first|before|after)/u.test(q) && /(?:yıl|tarih|zaman|ilan|kaldırıl|dönem|olay|year|date|event)/u.test(q)) {
    return "Olayları ayrı kartlara yaz. Tarihlerini karşılaştırıp soldan sağa diz. İkinci olay olduğunda ilki gerçekleşmiş miydi?";
  }
  if (/(?:notada|ses şiddeti|sesin şiddeti|çalmalı|söylemeli|loudness|musical)/u.test(q)) {
    return "Hız ile sesin gücünü ayır. Aynı tempoda çalarken ilk sesle son ses arasında neyin değiştiğini düşün.";
  }
  if (/(?:ölçek|payda|birim başına|per unit)/u.test(q)) {
    return "Bir birimin neyi temsil ettiğini belirle. Aynı bütünü daha küçük birimlerle ölçtüğünde kaç birim gerekiyor?";
  }
  if (/(?:hangi yön|hareket|konum|yönler|which direction)/u.test(q)) {
    return "Bir başlangıç noktası işaretle. Hareketleri ayrı ayrı çizip yönlerini karşılaştır.";
  }
  if (/(?:hangisi|her iki|hangisinde|hangisinin|which one|which of)/u.test(q)) {
    return "Her seçeneği kendi özelliğiyle eşleştir. Sonra iki özelliğin yerini değiştirince anlamın nasıl değiştiğine bak.";
  }
  if (type === "numerical" && /(?:oran|aynı oranda|katına|aynı (?:tat|kıvam)|doğru orantı)/u.test(q)) {
    return "Önce bir birime düşen miktarı bul. Sonra yeni miktarda o birimden kaç tane olduğunu kullan.";
  }
  return undefined;
}

// Called only when this very question has closed with a verified miss.
// The model, an ungraded answer and subsequent exercises never supply the text.
export function correctionMessage(explanation: string, whyWrong?: string): string {
  const line = [whyWrong, explanation].find(s => s && s.trim().length >= 8 && s.length <= 210 &&
    !/(?:https?:|<[^>]+>|\$|\\[a-z]+|\[[^\]]*\]\(|\p{Cc})/iu.test(s));
  return line?.trim() || "Aşağıdaki açıklamayla yanıtını karşılaştır. İlk ayrıldıkları adımı bulalım.";
}

// A hint can depend on the learner-visible question, never on the hidden key.
export function followUp(prompt: string, type: "explain" | "numerical"): string {
  const hint = methodHint(prompt, type);
  if (hint) return hint;
  const q = normalize(prompt);
  if (type === "numerical") return "Verilenleri sırala. Hangi işlemi yaparak istenen değeri bulabilirsin?";
  if (/(?:neden|niçin|sebebi|hangi nedenle|why\b)/u.test(q)) return "Önce sonucu düşün. Hangi olay bu sonuca yol açtı?";
  if (/(?:oranı|kaç kat|yarısı)/u.test(q)) return "Bir miktarı bir birim kabul et. Diğeri kaç birim olur?";
  if (/ilişki/u.test(q)) return "Önce iki kavramı belirle. Birini kullanarak diğerini nasıl tarif edersin?";
  if (/(?:nasıl değiş|arttıkça|azaldıkça|yükseldikçe|gidildikçe)/u.test(q)) return "Başlangıç ve son durumu karşılaştır. Hangi özellik, hangi yönde değişti?";
  if (/(?:hangisi|hangisini|farkı|ayırt|karşılaştır)/u.test(q)) return "İki seçeneği ayıran özelliği bul. Hangisi bu özelliğe uyuyor?";
  if (/(?:görev|işlev|ne sağlar|ne işe)/u.test(q)) return "O parça olmasaydı ne eksik kalırdı? Görevini tek cümleyle anlatabilirsin.";
  if (/(?:hangi |kaynağı|adı nedir|nasıl söyleriz)/u.test(q)) return "Aradığımız kavramı düşün. Adını ve soruyla bağlantısını kısaca yazabilir misin?";
  return "Örnekteki ana fikri düşün. Hangi kavramın ne yaptığını bir cümleyle anlatabilir misin?";
}

// Closed patterns preserve every argument. Only a symmetric operation may swap its inputs.
function equivalentRelations(p: string[], prompt: string): string[][] {
  const forms: string[][] = [];
  if (hasDenial(p)) return forms;
  const tense: Record<string, string> = {
    artar: "artıyor", azalır: "azalıyor", yükselir: "yükseliyor", düşer: "düşüyor",
    verir: "veriyor", alır: "alıyor", iter: "itiyor", çeker: "çekiyor", döner: "dönüyor",
    değişir: "değişiyor", değiştirir: "değiştiriyor", sağlar: "sağlıyor", oluşur: "oluşuyor",
    yansıtır: "yansıtıyor", belirler: "belirliyor", gösterir: "gösteriyor", başlar: "başlıyor",
  };
  const verb = p.at(-1);
  if (verb) {
    for (const [simple, present] of Object.entries(tense)) {
      if (verb === simple || verb === present) forms.push([...p.slice(0,-1), verb === simple ? present : simple]);
    }
  }
  const statement = p.join(" ");
  // Multiplication reverses to division, never to the same factor.
  const ratio = statement.match(/^([\p{L}]+) ([\p{L}]+?)n?[ıiuü]n (iki|2|üç|3|dört|4) katı(?:dır)?$/u);
  if (ratio) {
    const [, left, right, factor] = ratio;
    const fraction = ["iki","2"].includes(factor) ? "yarısı" : ["üç","3"].includes(factor) ? "üçte biri" : "dörtte biri";
    for (const ending of /[aeıioöuü]$/u.test(left) ? ["nın","nin","nun","nün"] : ["ın","in","un","ün"]) {
      const inverse = right + " " + left + ending + " " + fraction;
      for (const suffix of ["", " kadar", "dır", "dir"]) forms.push(words(inverse + suffix));
    }
  }
  const mixture = statement.match(/^([\p{L}]+) (?:ve|ile) ([\p{L}]+) karışınca ([\p{L}]+) oluşur$/u);
  if (mixture) {
    const [, a, b, output] = mixture;
    for (const [one, other] of [[a,b], [b,a]]) {
      forms.push([one, "ve", other, "karışınca", output, "oluşur"]);
      // Optional material term must be present in the question itself.
      for (const token of words(prompt).filter((_, i, all) => /^karışım/u.test(all[i+1] ?? ""))) {
        const noun = token.match(/^([\p{L}]{3,}[aeıioöuü])$/u)?.[1];
        if (!noun || noun === a || noun === b) continue;
        for (const suffix of ["ya","ye"]) forms.push([one, noun + suffix, other, "katarsam", output, "elde", "ederim"]);
      }
    }
  }
  return forms;
}

/** Soru bir yüklemi veriyorsa cevaptaki kısa özneyi de bağla. Niteleyicileri serbestçe atma. */
function variants(point: string, explanation: string, prompt: string): string[][] {
  const p = words(point);
  if (!p.length) return [];
  const options = [p, ...equivalentRelations(p, prompt)];
  const last = p[p.length - 1];
  if (p.length === 3) {
    const reverse: Record<string, string> = { "<": ">", ">": "<", "≤": "≥", "≥": "≤", "→": "←", "←": "→", "=": "=" };
    if (reverse[p[1]]) options.push([p[2], reverse[p[1]], p[0]]);
  }
  if (p.length === 1 && /^[\p{L}]{3,}$/u.test(last)) {
    for (const ending of ["dır","dir","dur","dür","tır","tir","tur","tür"]) {
      options.push([last + ending], [last, "'", ending]);
    }
  }
  const short = last.replace(/(?:dır|dir|dur|dür|tır|tir|tur|tür)$/u, "");
  if (short.length >= 3 && short !== last && !/^(?:artır|azalt|değiş|geliş|çalış)$/u.test(short)) options.push([...p.slice(0,-1), short]);
  // Kısa yanıtı, aynı yüklemle biten kaydedilmiş tam cümleyle genişlet.
  for (const line of explanation.split(/[.!?;](?:\s|$)/u)) {
    const statement = words(line);
    if (statement.length >= 3 && p.length >= 2 && last === statement.at(-1) && !hasDenial(statement) &&
        statement[1] === "bu" && statement.length === 4 && p.length >= 3 && !p.includes(statement[0])) {
      options.push([statement[0], ...p]);
    }
    if (statement.length > p.length && !hasDenial(statement) &&
        isPhrase(statement, statement.length - p.length, p)) options.push(statement);
  }
  const question = words(prompt.split(/[.?！!]/u).filter(s => s.trim()).at(-1) ?? "");
  const owner = question[0]?.match(/^[\p{L}]+[ıiuü]n$/u)?.[0];
  if (p.length >= 2 && owner && question.some(w => /^(?:rolünü|görevi|görevini)$/u.test(w))) {
    const noun = owner.replace(/n?[ıiuü]n$/u, "").replace(/ğ$/u, "k");
    if (noun.length >= 2) options.push([noun, ...p]);
  }
  const missing = question.indexOf("ne");
  if (missing > 0 && p.length >= 2 && last === question.at(-1) && question.length === missing + 2) {
    const subject = question.slice(0, missing);
    if (subject.length && !hasDenial(subject)) {
      options.push([...subject, ...p]);
      if (subject.at(-1) === "için" && subject.length > 2) options.push([...subject.slice(0,-2), ...p]);
    }
  }
  // A short subject + predicate can have a purpose between them in the source.
  for (const line of explanation.split(/[.!?;](?:\s|$)/u)) {
    const clause = words(line);
    if (clause[2] === "için" && clause.at(-1) === last && !hasDenial(clause)) options.push([clause[1], "için", ...p]);
    if (clause.length > p.length && !hasDenial(clause) && clause.includes("için") &&
        isPhrase(clause, clause.length - p.length, p) && clause.indexOf("için") === 2) {
      options.push([clause[0], ...p]);
    }
  }
  // Hem kaynakta hem soruda ışığın enerji veren taraf olduğu açık olmalı.
  // "Enerji sağlar" tek başına hangi öznenin kastedildiğini kanıtlamaz.
  if (p.length === 3 && p[0] === "ışık" && p[1] === "enerji" && /^(?:sağlar|verir)$/u.test(p[2]) &&
      /^(?:fotosentezde ışığın|(?:güneş )?(?:ışığın|ışığının|lambanın) (?:fotosentezdeki|besin üretimindeki)|ışık fotosentez için) (?:görevi (?:ne|nedir)|rolünü (?:tek cümleyle )?açıkla|ne sağlar)$/u.test(question.join(" "))) {
    options.push(["enerji", "kaynağı", "ışıktır"]);
    for (const verb of ["kullanır", "kullanıyor"]) options.push(["bitki", "ışığı", "enerji", "kaynağı", "olarak", verb]);
    for (const verb of ["verir", "sağlar", "veriyor", "sağlıyor"]) {
      options.push(["ışık", "bitkiye", "enerji", verb], ["fotosentez", "için", "enerji", verb]);
    }
  }
  // "X, Y sağlar" ve "Y'yi X'ten alır" aynı yönlü ilişkiyi anlatır.
  // Kaynakta özne yoksa öğrencinin yazdığı ilk ismi özne sayma.
  for (const form of [...options]) {
    if (form.length !== 3 || !/^(?:sağlar|verir|sağlıyor|veriyor)$/u.test(form[2])) continue;
    const [subject, object] = form;
    for (const verb of ["sağlar", "verir", "sağlıyor", "veriyor"]) options.push([subject, object, verb]);
    options.push([subject, object, "kaynağıdır"]);
  }
  return options;
}

function receivedFrom(input: string[], forms: string[][], context: string): boolean {
  if (input.length < 3 || !/^(?:alır|alıyor|alırız|alıyoruz)$/u.test(input.at(-1)!)) return false;
  const source = input.at(-2)!.replace(/(?:dan|den|tan|ten)$/u, "");
  const object = input.at(-3)!.replace(/(?:y?[ıiuü])$/u, "");
  if (source === input.at(-2) || object === input.at(-3)) return false;
  const prefix = input.slice(0,-3);
  // Allow one recipient, with an optional modifier. No unverified clauses.
  const rest = prefix.join(" ").replace(/(?:^| )(?:ihtiyacı olan|gereken|gerekli)$/u, "");
  if ((rest && !context.split(/[.!?;]/u).some(sentence => words(sentence)[0] === rest)) || hasDenial(prefix)) return false;
  return forms.some(f => f.length === 3 && f[0] === source && f[1] === object && /^(?:verir|sağlar)$/u.test(f[2]));
}

// Açık karşıtlıkları anahtardaki *aynı* özne ve koşul altında karşılaştır.
const opposites = [
  ["artar", "azalır"], ["artırır", "azaltır"], ["alır", "verir"], ["önce", "sonra"],
  ["doğru", "yanlış"], ["ilk", "son"], ["yüksek", "düşük"], ["büyük", "küçük"],
  ["iter", "çeker"], ["sağlar", "engeller"], ["çifttir", "tektir"],
  ["vardır", "yoktur"], ["var", "yok"], ["evet", "hayır"],
  ["increases", "decreases"], ["true", "false"], ["<", ">"], ["→", "←"],
];
function contradicts(answer: string[], key: string[]): boolean {
  if (!key.length) return false;
  if (answer.length === key.length + 1 && isPhrase(answer, 0, key) &&
      /^(?:değil|değildir)$/u.test(answer.at(-1)!)) return true;
  if (answer.length !== key.length) return false;
  const changed = key.flatMap((word, i) => word === answer[i] ? [] : [i]);
  if (changed.length === 1) {
    const i = changed[0];
    const a = answer[i], b = key[i];
    if (opposites.some(pair => pair.includes(a) && pair.includes(b))) return true;
    if (/^\d+$/u.test(a) && /^\d+$/u.test(b)) return Number(a) !== Number(b);
  }
  if (changed.length === 2 && key.length === 3 && key[1] === "→") {
    return answer[0] === key[2] && answer[2] === key[0];
  }
  return false;
}

// Two complete, separately attributed observations. Absolute levels ("yüksek"),
// incomplete pairs and ambiguous subjects cannot establish a direction.
function pairedChanges(text: string, points: string[], prompt: string) {
  if (points.length !== 2 || text.length > 220) return;
  const question = /^(\p{L}+) ve (\p{L}+) (?:nasıl|hangi yönde) değişir\??$/u.exec(normalize(prompt));
  if (!question || question[1] === question[2]) return;
  const direction = (v: string) => /^(?:artar|artıyor|yükselir|yükseliyor)$/u.test(v) ? 1 :
    /^(?:azalır|azalıyor|düşer|düşüyor)$/u.test(v) ? -1 : 0;
  const read = (line: string) => {
    const parts = /^(\p{L}+)(?: d[ae])? (\p{L}+)$/u.exec(normalize(line).replace(/[.!]$/u, ""));
    if (!parts || !direction(parts[2]) || !question.slice(1).includes(parts[1])) return;
    return { subject: parts[1], sign: direction(parts[2]) };
  };
  const [a, b] = points.map(read);
  if (!a || !b || a.subject === b.subject) return;
  const clauses = normalize(text).split(/(?:[,;.] +| ve )/u);
  if (clauses.length !== 2) return;
  const [x, y] = clauses.map(read);
  if (!x || !y || x.subject === y.subject) return;
  const matched = [a,b].map(key => key.sign === (key.subject === x.subject ? x.sign : y.sign));
  if (matched.every(Boolean)) return { kind: "correct" as const, matched };
  const point = matched.indexOf(false);
  const focus = point === 0 ? a : b;
  const right = point === 0 ? b : a;
  const lead = matched.some(Boolean) ? "Bir noktayı ayıralım. " + right.subject + " için söylediğin yön doğru. " :
    "İki değişimin yönü ters. ";
  const feedback = lead + "Kaynakta " + focus.subject + (focus.sign > 0 ? " artıyor." : " azalıyor.");
  return { kind: "incorrect" as const, point, matched, feedback };
}

/**
 * A phrase consumes the whole claim, not a bag of key words. Up to four independently
 * authored criteria may occur in either order. Every extra assertion must also be
 * supported. Ambiguous and unrecognized answers stay out of the learning record.
 */
export function explainEvidence(
  text: string, points: string[], prompt = "", explanation = "", rubric?: AnswerRubric,
) {
  // Strip only an assertion frame, never a negation, condition or uncertain word.
  const claim = text.trim().replace(/^(?:[Bb]ence|[Bb]enim cevabım|[Cc]evabım)[,:]? +/u, "")
    .replace(/ diye (?:düşünüyorum|düşündüm)[.!]?$/u, "");
  const input = words(claim);
  if (/^(?:seçerim|seçiyorum|seçtim|derim)$/u.test(input.at(-1) ?? "")) input.pop();
  const empty = points.map(() => false);
  const unclear = { kind: "clarify" as const, matched: empty };
  if (!input.length || !points.length || points.length > 4) return unclear;
  if (needsClarification(text)) {
    if (!rubric?.misconceptions?.length && provesUncertainty(text, points, explanation)) {
      return { kind: "correct" as const, matched: [true, true] };
    }
    return unclear;
  }
  const pair = pairedChanges(claim, points, prompt);
  if (pair) return pair;
  const independent = points.length > 1 && input.length <= 48 &&
    !input.some(t => connectors.has(t) && t !== "ve" && t !== "and") ? points.map(words) : null;
  const canonical = points.map((p, i) => {
    const base = variants(p, explanation, prompt);
    if (points.length === 1 || independent) base.push(...statementForms(words(p), points.length > 1));
    if (independent) base.push(...trendMatches(input, independent[i], independent.filter((_, j) => j !== i)));
    return base;
  });
  const candidates = canonical.map((base, i) => {
    const keys = rubric?.alternatives?.[i];
    if (!keys?.length) return base;
    const point = words(points[i]);
    const alternatives = keys.flatMap(key => {
      const tokens = words(key);
      if (!tokens.length || needsClarification(key) || contradicts(tokens, point)) return [];
      // The local pilot uses reviewed templates. A generated phrase cannot
      // supply a second criterion just by repeating someone else's evidence.
      if (rubric?.misconceptions) return variants(key, explanation, prompt);
      const matches = (other: string[]) => tokens.length === other.length && isPhrase(tokens, 0, other);
      if (base.some(matches) || !safeApproval(key, points[i], prompt)) return [];
      if (points.length > 1) {
        if (canonical.some((forms, j) => i !== j && forms.some(matches)) ||
            rubric?.alternatives?.some((entries, j) => i !== j && entries.some(entry => matches(words(entry))))) return [];
      }
      return [tokens];
    });
    return [...base, ...alternatives];
  });
  // Only a complete reviewed misconception can close a turn. Quoting a distractor
  // in a longer statement (including a correction) is not a confirmed miss.
  const wrong = rubric?.misconceptions?.find(m => {
    const phrase = words(m.phrase);
    const same = (given: string[], form: string[]) => given.length === form.length && isPhrase(given, 0, form);
    return [phrase, ...equivalentRelations(phrase, prompt)].some(form => {
      if (same(input, form)) return true;
      // A rubric may omit the explicit subject used in the source statement.
      if (form.length > 1 && input[0] === words(explanation)[0] && same(input.slice(1), form)) return true;
      // A correctly attributed first observation can accompany a second, wrong one.
      if (points.length !== 2) return false;
      return candidates[1 - m.point]?.some(other => ["ve", "ama", ""].some(link => {
        const join = link ? [link] : [];
        return same(input, [...other, ...join, ...form]) || same(input, [...form, ...join, ...other]);
      }));
    });
  });
  if (wrong) {
    if (hasDenial(input)) return unclear;
    const conflict = candidates[wrong.point]?.some(c => includesPhrase(input, c) && !includesPhrase(words(wrong.phrase), c));
    if (conflict) return unclear;
    return { kind: "incorrect" as const, point: wrong.point, matched: empty };
  }
  if (provesDerivation(text, points, prompt) || provesPolarityPair(text, points, prompt, explanation) ||
      compactClaims(text, points, prompt)) {
    return { kind: "correct" as const, matched: points.map(() => true) };
  }
  if (points.length === 1 && localEquivalent(input, words(points[0]), words(prompt))) {
    return { kind: "correct" as const, matched: [true] };
  }
  if (points.length === 1 && receivedFrom(input, candidates[0], prompt + ". " + explanation)) return { kind: "correct" as const, matched: [true] };
  // Bit i says that criterion i has been demonstrated. A repeated phrase
  // cannot earn two distinct points or cover an unsupported second claim.
  const states = new Map<number, Set<number>>([[0, new Set([0])]]);
  for (let i = 0; i < input.length; i++) {
    const masks = states.get(i);
    if (!masks) continue;
    const cause = /^(?:çünkü|dolayısıyla|because|therefore)$/.test(input[i]);
    const start = i > 0 && connectors.has(input[i]) ? i + 1 : i;
    // A causal link changes meaning. Independent facts do not establish it.
    if (i > 0 && cause && !includesPhrase(words(explanation), input) && !rubric?.misconceptions) continue;
    for (const [index, forms] of candidates.entries()) {
      const bit = 1 << index;
      for (const form of forms) {
        if (!isPhrase(input, start, form)) continue;
        const end = start + form.length;
        const reached = states.get(end) ?? new Set<number>();
        for (const mask of masks) if (!(mask & bit)) reached.add(mask | bit);
        if (reached.size) states.set(end, reached);
      }
    }
  }
  const final = states.get(input.length);
  if (!final?.size) {
    const partial = partialStatement(text, points, prompt);
    if (partial) return { kind: "clarify" as const, matched: partial };
    // Yalnız tek ve açıkça ters bir iddiada yanlış kararı ver.
    // Soru kökünden türetilen biçimler ve birden çok yargı bu kararı veremez.
    if (!rubric?.misconceptions && points.length === 1 && contradicts(input, words(points[0]))) {
      return { kind: "incorrect" as const, point: 0, matched: empty };
    }
    return unclear;
  }
  const all = (1 << points.length) - 1;
  if (final.has(all)) return { kind: "correct" as const, matched: points.map(() => true) };
  // Show which part was understood without recording a miss for an incomplete answer.
  const shared = Array.from(final).reduce((mask, x) => mask & x, all);
  return { kind: "clarify" as const, matched: points.map((_, i) => Boolean(shared & (1 << i))) };
}
