import { practiceLanguages, type PracticeLanguage } from "@/lib/tutor/realtime/language-practice";

// A word mentioned in ordinary dialogue must have a known translation.
const glossary: Record<PracticeLanguage, Record<string,string>> = {
  İngilizce: {
    airport:"havalimanı", passport:"pasaport", ticket:"bilet", gate:"kapı", flight:"uçuş",
    luggage:"bagaj", baggage:"bagaj", departure:"kalkış", arrival:"varış", suitcase:"valiz",
    restaurant:"restoran", reservation:"rezervasyon", menu:"menü", waiter:"garson",
    breakfast:"kahvaltı", dinner:"akşam yemeği", bill:"hesap", dessert:"tatlı", water:"su",
    coffee:"kahve", bread:"ekmek", soup:"çorba", bored:"sıkılmış", boring:"sıkıcı",
  },
  Almanca: {
    Flughafen:"havalimanı", Reisepass:"pasaport", Flug:"uçuş", Gepäck:"bagaj", Koffer:"valiz",
    Speisekarte:"menü", Kellner:"garson", Rechnung:"hesap", Frühstück:"kahvaltı",
    Abendessen:"akşam yemeği", Wasser:"su", Kaffee:"kahve", Brot:"ekmek", Suppe:"çorba",
  },
  Fransızca: {
    aéroport:"havalimanı", passeport:"pasaport", billet:"bilet", bagage:"bagaj", valise:"valiz",
    réservation:"rezervasyon", serveur:"garson", addition:"hesap", dîner:"akşam yemeği",
    eau:"su", café:"kahve", pain:"ekmek", soupe:"çorba",
  },
  İspanyolca: {
    aeropuerto:"havalimanı", pasaporte:"pasaport", vuelo:"uçuş", equipaje:"bagaj", maleta:"valiz",
    menú:"menü", camarero:"garson", cuenta:"hesap", desayuno:"kahvaltı", cena:"akşam yemeği",
    agua:"su", café:"kahve", pan:"ekmek", sopa:"çorba",
  },
};
const cards = Object.entries(glossary).flatMap(([language,words])=>
  Object.entries(words).map(([front,back])=>({id:language+"-"+front,language,front,back})));
const key = (scope:string)=>"cp:practice-words:1:" + scope;
const week = 7 * 86400000;
export const PRACTICE_WORDS_EVENT = "cp:practice-words";

const alphabets: Record<PracticeLanguage, RegExp> = {
  İngilizce: /^[a-z]{2,32}$/u,
  Almanca: /^[A-Za-zÄÖÜäöüß][a-zäöüß]{1,31}$/u,
  Fransızca: /^[a-zàâæçéèêëîïôœùûüÿ]{2,32}$/u,
  İspanyolca: /^[a-záéíñóúü]{2,32}$/u,
};
const maxLearned = 100;
type Learned = { language: PracticeLanguage; front: string; back: string; time: number };
const wordId = (word: Learned) => word.language + "-" + word.front.toLowerCase();

// Apply the same restrictions to model output and untrusted device storage.
function learnedWord({ language, front, back, time }: Learned): Learned | null {
  if (!practiceLanguages.includes(language) || typeof front !== "string" || typeof back !== "string" ||
    !alphabets[language].test(front) || !/^[abcçdefgğhıijklmnoöprsştuüvyzâîû]{2,32}$/u.test(back) ||
    front.toLowerCase() === back || cards.some(c => c.language === language && c.front.toLowerCase() === front.toLowerCase())) return null;
  return { language, front, back, time };
}

// Accept only a complete reply of one to three explicit definitions. Never
// extract from an example, quotation, correction or unfinished sentence.
function definitions(language: PracticeLanguage, text: string, time: number): Learned[] {
  if (text.length > 500) return [];
  const sentences = text.normalize("NFC").trim().split(/(?<=\.)\s+/u);
  if (sentences.length > 3) return [];
  const words = new Map<string, Learned>();
  for (const sentence of sentences) {
    const pair = /^(\p{L}+) (?:“(\p{L}+)”|"(\p{L}+)"),? Türkçede (?:“(\p{L}+)”|"(\p{L}+)") demek\.$/u.exec(sentence);
    if (!pair || pair[1] !== language) return [];
    const word = learnedWord({ language, front: pair[2] ?? pair[3], back: pair[4] ?? pair[5], time });
    if (!word) continue;
    const previous = words.get(wordId(word));
    if (previous && previous.back !== word.back) return [];
    words.set(wordId(word), word);
  }
  return [...words.values()];
}

function savedWords(scope:string, now:number) {
  const stored = JSON.parse(localStorage.getItem(key(scope)) || "null");
  const valid:Record<string,number> = {};
  const learned = new Map<string, Learned>();
  const fresh = (time:number) => Number.isSafeInteger(time) && now>=time && now-time<week;
  for (const card of cards) {
    const time = stored?.[card.id];
    if (fresh(time)) valid[card.id] = time;
  }
  if (Array.isArray(stored?.learned)) {
    for (const entry of stored.learned.slice(0, maxLearned)) {
      const word = fresh(entry?.time) && learnedWord(entry);
      if (word) learned.set(wordId(word), word);
    }
    if (learned.size !== stored.learned.length) writeWords(scope,valid,learned);
  }
  return { valid, learned };
}

function writeWords(scope: string, valid: Record<string,number>, learned: Map<string, Learned>) {
  const data = learned.size ? { ...valid, learned: [...learned.values()] } : valid;
  localStorage.setItem(key(scope), JSON.stringify(data));
}

export function readWords(scope:string) {
  if (!scope) return [];
  try {
    const { valid, learned } = savedWords(scope, Date.now());
    const deck = cards.filter(card=>Object.hasOwn(valid,card.id));
    for (const [id, {language, front, back}] of learned) deck.push({id, language, front, back});
    return deck;
  } catch { return []; }
}

export function rememberWords(scope:string,language:PracticeLanguage,text:string) {
  if (!scope) return null;
  const words = new Set(text.slice(0,4000).normalize("NFC").toLowerCase().match(/\p{L}+/gu));
  const found = cards.filter(card=>card.language===language && words.has(card.front.toLowerCase()));
  try {
    const now = Date.now();
    const {valid, learned} = savedWords(scope,now);
    let added = 0;
    for (const card of found) {
      if (Object.hasOwn(valid,card.id)) continue;
      valid[card.id] = now;
      added++;
    }
    for (const word of definitions(language,text,now)) {
      if (learned.size >= maxLearned || learned.has(wordId(word))) continue;
      learned.set(wordId(word), word);
      added++;
    }
    if (added) {
      writeWords(scope,valid,learned);
      window.dispatchEvent(new Event(PRACTICE_WORDS_EVENT));
    }
    return Object.keys(valid).length + learned.size;
  } catch { return null; }
}

export function clearWords(scope:string) {
  if (!scope) return false;
  try {
    localStorage.removeItem(key(scope));
    window.dispatchEvent(new Event(PRACTICE_WORDS_EVENT));
    return true;
  } catch { return false; }
}
