import type { PracticeLanguage } from "@/lib/tutor/realtime/language-practice";

// Never persist transcript fragments or guessed translations. A card is
// eligible only when the teacher used the whole word in the target language.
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

function savedWords(scope:string, now:number) {
  if (!scope) return {};
  const stored = JSON.parse(localStorage.getItem(key(scope)) || "null");
  const valid:Record<string,number> = {};
  for (const card of cards) {
    const time = stored?.[card.id];
    if (Number.isSafeInteger(time) && now>=time && now-time<week) valid[card.id] = time;
  }
  return valid;
}

export function readWords(scope:string) {
  try {
    const saved = savedWords(scope, Date.now());
    return cards.filter(card=>Object.hasOwn(saved,card.id));
  } catch { return []; }
}

export function rememberWords(scope:string,language:PracticeLanguage,text:string) {
  if (!scope) return null;
  const words = new Set(text.slice(0,4000).normalize("NFC").toLowerCase().match(/\p{L}+/gu));
  const found = cards.filter(card=>card.language===language && words.has(card.front.toLowerCase()));
  try {
    const now = Date.now();
    const saved = savedWords(scope,now);
    let added = 0;
    for (const card of found) {
      if (Object.hasOwn(saved,card.id)) continue;
      saved[card.id] = now;
      added++;
    }
    if (added) {
      localStorage.setItem(key(scope),JSON.stringify(saved));
      window.dispatchEvent(new Event(PRACTICE_WORDS_EVENT));
    }
    return Object.keys(saved).length;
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
