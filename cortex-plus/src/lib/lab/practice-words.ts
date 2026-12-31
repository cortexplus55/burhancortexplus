import { practiceLanguages, type PracticeLanguage } from "@/lib/tutor/realtime/language-practice";

// A word mentioned in ordinary dialogue must have a known translation.
const glossary: Record<PracticeLanguage, Record<string,string>> = {
  İngilizce: {
    airport:"havalimanı", passport:"pasaport", ticket:"bilet", gate:"kapı", flight:"uçuş",
    luggage:"bagaj", baggage:"bagaj", departure:"kalkış", arrival:"varış", suitcase:"valiz",
    restaurant:"restoran", reservation:"rezervasyon", menu:"menü", waiter:"garson",
    breakfast:"kahvaltı", dinner:"akşam yemeği", bill:"hesap", dessert:"tatlı", water:"su",
    coffee:"kahve", bread:"ekmek", soup:"çorba", bored:"sıkılmış", boring:"sıkıcı",
    train:"tren", station:"istasyon", bus:"otobüs", platform:"peron", seat:"koltuk",
    delay:"gecikme", customs:"gümrük", passenger:"yolcu", window:"pencere", aisle:"koridor",
    tea:"çay", milk:"süt", salad:"salata", cheese:"peynir", chicken:"tavuk", salt:"tuz",
  },
  Almanca: {
    Flughafen:"havalimanı", Reisepass:"pasaport", Flug:"uçuş", Gepäck:"bagaj", Koffer:"valiz",
    Speisekarte:"menü", Kellner:"garson", Rechnung:"hesap", Frühstück:"kahvaltı",
    Abendessen:"akşam yemeği", Wasser:"su", Kaffee:"kahve", Brot:"ekmek", Suppe:"çorba",
    Zug:"tren", Bahnhof:"tren istasyonu", Bus:"otobüs", Bahnsteig:"peron", Sitzplatz:"koltuk",
    Verspätung:"gecikme", Zoll:"gümrük", Fluggast:"yolcu", Fenster:"pencere", Ticket:"bilet",
    Tee:"çay", Milch:"süt", Salat:"salata", Käse:"peynir", Hähnchen:"tavuk", Salz:"tuz",
  },
  Fransızca: {
    aéroport:"havalimanı", passeport:"pasaport", billet:"bilet", bagage:"bagaj", valise:"valiz",
    réservation:"rezervasyon", serveur:"garson", addition:"hesap", dîner:"akşam yemeği",
    eau:"su", café:"kahve", pain:"ekmek", soupe:"çorba",
    train:"tren", gare:"tren istasyonu", bus:"otobüs", siège:"koltuk", retard:"gecikme",
    douane:"gümrük", passager:"yolcu", fenêtre:"pencere", couloir:"koridor",
    thé:"çay", lait:"süt", salade:"salata", fromage:"peynir", poulet:"tavuk", sel:"tuz",
  },
  İspanyolca: {
    aeropuerto:"havalimanı", pasaporte:"pasaport", vuelo:"uçuş", equipaje:"bagaj", maleta:"valiz",
    menú:"menü", camarero:"garson", cuenta:"hesap", desayuno:"kahvaltı", cena:"akşam yemeği",
    agua:"su", café:"kahve", pan:"ekmek", sopa:"çorba",
    tren:"tren", estación:"istasyon", autobús:"otobüs", andén:"peron", asiento:"koltuk",
    retraso:"gecikme", aduana:"gümrük", pasajero:"yolcu", ventana:"pencere", pasillo:"koridor", billete:"bilet",
    té:"çay", leche:"süt", ensalada:"salata", queso:"peynir", pollo:"tavuk", sal:"tuz",
  },
};
// Additional pairs require either an explicit matching definition or a word
// inside a sentence. A model-generated pair is never its own translation check.
const everyday: Record<PracticeLanguage,Record<string,string>> = {
  İngilizce: {
    cloud:"bulut", rain:"yağmur", sky:"gökyüzü", snow:"kar", wind:"rüzgâr", sun:"güneş", weather:"hava",
    book:"kitap", school:"okul", street:"sokak", child:"çocuk", friend:"arkadaş", tree:"ağaç", flower:"çiçek",
    red:"kırmızı", blue:"mavi", green:"yeşil", apple:"elma", cat:"kedi", dog:"köpek", mountain:"dağ",
    lake:"göl", sea:"deniz", city:"şehir", library:"kütüphane", museum:"müze", homework:"ödev",
  },
  Almanca: {
    Wolke:"bulut", Regen:"yağmur", Himmel:"gökyüzü", Schnee:"kar", Wind:"rüzgâr", Sonne:"güneş", Wetter:"hava",
    Buch:"kitap", Schule:"okul", Straße:"sokak", Kind:"çocuk", Freund:"arkadaş", Baum:"ağaç", Blume:"çiçek",
    rot:"kırmızı", blau:"mavi", grün:"yeşil", Apfel:"elma", Katze:"kedi", Hund:"köpek", Berg:"dağ",
    Meer:"deniz", Stadt:"şehir", Bibliothek:"kütüphane", Museum:"müze", Hausaufgabe:"ödev",
  },
  Fransızca: {
    nuage:"bulut", pluie:"yağmur", ciel:"gökyüzü", neige:"kar", vent:"rüzgâr", soleil:"güneş",
    livre:"kitap", école:"okul", rue:"sokak", enfant:"çocuk", ami:"arkadaş", arbre:"ağaç", fleur:"çiçek",
    rouge:"kırmızı", bleu:"mavi", vert:"yeşil", pomme:"elma", chat:"kedi", chien:"köpek", montagne:"dağ",
    lac:"göl", mer:"deniz", ville:"şehir", bibliothèque:"kütüphane", musée:"müze",
  },
  İspanyolca: {
    nube:"bulut", lluvia:"yağmur", cielo:"gökyüzü", nieve:"kar", viento:"rüzgâr", sol:"güneş",
    libro:"kitap", escuela:"okul", calle:"sokak", niño:"çocuk", amigo:"arkadaş", árbol:"ağaç", flor:"çiçek",
    rojo:"kırmızı", azul:"mavi", verde:"yeşil", manzana:"elma", gato:"kedi", perro:"köpek", montaña:"dağ",
    lago:"göl", mar:"deniz", ciudad:"şehir", biblioteca:"kütüphane", museo:"müze", red:"ağ",
  },
};
const cards = Object.entries(glossary).flatMap(([language,words])=>
  Object.entries(words).map(([front,back])=>({id:language+"-"+front,language,front,back})));
const fixed = new Map(cards.map(card => [card.language + "-" + card.front.toLowerCase(),card]));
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
    front.toLowerCase() === back || fixed.has(language + "-" + front.toLowerCase())) return null;
  return { language, front, back, time };
}

function checked(word: Learned) {
  const entries = everyday[word.language];
  return Object.hasOwn(entries,word.front) && entries[word.front] === word.back;
}

// Accept only a complete reply of one to three explicit definitions. Never
// extract from an example, quotation, correction or unfinished sentence.
function definitions(language: PracticeLanguage, text: string, time: number) {
  if (text.length > 500) return [];
  const sentences = text.normalize("NFC").trim().split(/(?<=\.)\s+/u);
  if (sentences.length > 3) return [];
  const words = new Map<string, Learned>();
  const known = new Set<string>();
  for (const sentence of sentences) {
    const pair = /^(\p{L}+) (?:“(\p{L}+)”|"(\p{L}+)"),? Türkçede (?:“(\p{L}+)”|"(\p{L}+)") demek\.$/u.exec(sentence);
    if (!pair || pair[1] !== language) return [];
    const front = pair[2] ?? pair[3];
    const back = pair[4] ?? pair[5];
    const card = fixed.get(language + "-" + front.toLowerCase());
    if (card) {
      // Historical cards always use their own translation.
      known.add(card.id);
      continue;
    }
    const word = learnedWord({ language, front, back, time });
    if (!word || !checked(word)) return [];
    const previous = words.get(wordId(word));
    if (previous && previous.back !== word.back) return [];
    words.set(wordId(word), word);
  }
  return [...known, ...words.values()];
}

// A definition, denial or correction must not be read a second time as free
// dialogue. Otherwise an unrelated language label could still save a card.
function matches(language: PracticeLanguage, text: string, time: number) {
  if (text.length > 4000 || !practiceLanguages.includes(language)) return [];
  const clean = text.normalize("NFC").trim();
  if (/["“”]|türkçede|demek|yanlış söyledim|yanlış çevirdim/iu.test(clean)) return definitions(language, clean, time);
  const words = new Set(clean.toLowerCase().match(/\p{L}+/gu));
  const known = cards.filter(c=>c.language===language && words.has(c.front.toLowerCase())).map(c=>c.id);
  const context = clean.split(/[.!?…]+/u).filter(line => (line.match(/\p{L}+/gu)?.length ?? 0) >= 3);
  const inContext = new Set(context.join(" ").toLowerCase().match(/\p{L}+/gu));
  const extra = Object.entries(everyday[language])
    .filter(([front])=>inContext.has(front.toLowerCase())).slice(0,3)
    .map(([front,back])=>({language,front,back,time}));
  return [...known,...extra];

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
  let dirty = Object.keys(stored ?? {}).some(id => id !== "learned" && !Object.hasOwn(valid,id));
  if (Array.isArray(stored?.learned)) {
    for (const entry of stored.learned.slice(0, maxLearned)) {
      if (!fresh(entry?.time)) continue;
      // A word newly added to the fixed glossary keeps its original expiry.
      const card = typeof entry.front === "string" && typeof entry.language === "string"
        ? fixed.get(entry.language + "-" + entry.front.toLowerCase()) : undefined;
      if (card && !Object.hasOwn(valid,card.id)) valid[card.id] = entry.time;
      const word = learnedWord(entry);
      if (word) learned.set(wordId(word), word);
    }
    dirty ||= learned.size !== stored.learned.length;
  }
  if (dirty) writeWords(scope,valid,learned);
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
    // Keep legacy, unverified pairs until normal expiry, but never quiz on them.
    for (const [id, word] of learned) {
      if (checked(word)) deck.push({id, language:word.language, front:word.front, back:word.back});
    }
    return deck;
  } catch { return []; }
}

export function rememberWords(scope:string,language:PracticeLanguage,text:string) {
  if (!scope) return null;
  try {
    const now = Date.now();
    const {valid, learned} = savedWords(scope,now);
    let added = 0;
    for (const word of matches(language,text,now)) {
      if (typeof word === "string") {
        if (Object.hasOwn(valid,word)) continue;
        valid[word] = now;
      } else {
        const old = learned.get(wordId(word));
        if (old && checked(old) || !old && learned.size >= maxLearned) continue;
        learned.set(wordId(word), old ? {...word,time:old.time} : word);
      }
      added++;
    }
    if (added) {
      writeWords(scope,valid,learned);
      window.dispatchEvent(new Event(PRACTICE_WORDS_EVENT));
    }
    return Object.keys(valid).length + [...learned.values()].filter(checked).length;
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
