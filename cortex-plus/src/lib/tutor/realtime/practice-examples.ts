import { languagePractice, type PracticeLanguage } from "./language-practice";
import type { VoiceHistoryTurn } from "../realtime-instructions";

type Scene = "Havalimanı" | "Restoran";
type Example = { question:string; words:string; stem:string; answer:string };
type Line = { text:string; speed?:number };

// Keep the opening exchange separate from corrections grounded in later speech.
const scenes: Record<Scene,Record<PracticeLanguage,Example>> = {
  Havalimanı: {
    İngilizce: {
      question:"May I see your passport and ticket, please?", words:"Passport, pasaport. Ticket, bilet.",
      stem:"Here are my…", answer:"Here are my passport and ticket.",
    },
    Almanca: {
      question:"Darf ich Ihren Reisepass und Ihr Ticket sehen?", words:"Reisepass, pasaport. Ticket, bilet.",
      stem:"Hier sind…", answer:"Hier sind mein Reisepass und mein Ticket.",
    },
    Fransızca: {
      question:"Puis-je voir votre passeport et votre billet ?", words:"Passeport, pasaport. Billet, bilet.",
      stem:"Voici mon…", answer:"Voici mon passeport et mon billet.",
    },
    İspanyolca: {
      question:"¿Me muestra su pasaporte y su billete, por favor?", words:"Pasaporte, pasaport. Billete, bilet.",
      stem:"Aquí tiene…", answer:"Aquí tiene mi pasaporte y mi billete.",
    },
  },
  Restoran: {
    İngilizce: {
      question:"What would you like to eat?", words:"Soup, çorba. Bread, ekmek.",
      stem:"I would like…", answer:"I would like soup and bread, please.",
    },
    Almanca: {
      question:"Was möchten Sie essen?", words:"Suppe, çorba. Brot, ekmek.",
      stem:"Ich hätte gern…", answer:"Ich hätte gern Suppe und Brot.",
    },
    Fransızca: {
      question:"Que souhaitez-vous manger ?", words:"Soupe, çorba. Pain, ekmek.",
      stem:"Je voudrais…", answer:"Je voudrais de la soupe et du pain.",
    },
    İspanyolca: {
      question:"¿Qué desea comer?", words:"Sopa, çorba. Pan, ekmek.",
      stem:"Quisiera…", answer:"Quisiera sopa y pan, por favor.",
    },
  },
};

const clarify = "Sıkıldım mı demek istedin, yoksa kendini sıkıcı mı buluyorsun?";

const repeat = "Tam duyamadım, cümleni tekrar eder misin?";
type Practice = NonNullable<ReturnType<typeof languagePractice>>;
type Exchange = { lines: Line[]; review?: Line[] };

function normalized(text: string) {
  return text.normalize("NFC").toLocaleLowerCase("tr").replace(/[“”"‘’']/gu,"")
    .replace(/[.,!?…]+/gu," ").trim().replace(/\s+/gu," ").replace(/^ıngilizce /u,"ingilizce ");
}

function englishExchange(turn: Practice, text: string, reply: string): Exchange | null {
  if (turn.language !== "İngilizce" || text.includes("?")) return null;
  const request = normalized(text);
  if (!turn.defer) {
    const phrase = "(?:[iı]m|[iı] am) boring";
    const pair = new RegExp("^(?:(sıkıldım|sıkıcıyım) demek istedim "+phrase+"|"+phrase+" (sıkıldım|sıkıcıyım) demek istedim)$","u").exec(request);
    const meaning = pair?.[1] ?? pair?.[2] ?? (reply===clarify && /^(?:sıkıldım|sıkıcıyım)$/u.test(request) ? request : null);
    if (meaning === "sıkıcıyım") return { lines: [{ text: "Kendini sıkıcı bulduğunu anlatmak için doğru söyledin." }, { text: "I’m boring." }] };
    if (meaning === "sıkıldım") return {
      lines: [{ text: "I’m boring, sıkıcıyım demek. Sıkıldığını şöyle söyleyebilirsin." }, { text: "I’m bored." }],
      review: [{ text: "Sıkıldığını söylemek için I’m bored." }],
    };
    if (new RegExp("^"+phrase+"$","u").test(request)) return { lines: [{ text: clarify }] };
  }
  // Telaffuz hatası ses dökümünden çıkarılamaz. Yalnız öğrenci tekrarını açıkça
  // bildirdiğinde örneği seslendir. Bunu bir ölçüm ya da puan olarak kaydetme.
  const word = /^(ticket|passport|soup|bread|reservation|menu) (?:kelimesini|sözcüğünü) (?:iki kez|yine|tekrar) yanlış telaffuz ettim$/u.exec(request)?.[1];
  if (word) {
    const example = word[0].toUpperCase() + word.slice(1) + ".";
    const sample = [{ text: example, speed: 0.9 }, { text: example, speed: 1 }];
    return turn.defer
      ? { lines: [{ text: "Bu sözcüğü kapanışta iki hızda dinleyelim." }], review: sample }
      : { lines: sample };
  }
  if (turn.level && !/^A[12]$/u.test(turn.level) || /[“”"‘’']/u.test(text)) return null;
  // Anlam açıkken rolü bölme. Kısa dil bilgisi düzeltmesi yalnız kapanışta.
  const item = /^(?:i|ı) has a (ticket|passport|reservation)$/u.exec(request)?.[1];
  if (!item) return null;
  const review = [{ text: "I öznesiyle have kullanılır. I have a " + item + "." }];
  if (turn.scene === "Restoran" && item === "reservation") {
    return { lines: [{ text: "Thank you. What name is the reservation under?" }], review };
  }
  if (turn.scene === "Havalimanı" && item !== "reservation") {
    return { lines: [{ text: item === "ticket" ? "May I see your passport, too?" : "May I see your ticket, too?" }], review };
  }
  return null;
}

// Sadece bu pratikteki öğrenci sözü ile ona verilen eksiksiz örnek eşleşirse
// düzeltmeyi ekle. Geçmişten serbest metin seslendirme ve yeni bir kayıt tutma.
function confirmedReview(history: readonly VoiceHistoryTurn[]): Line[] | null {
  const examples = new Map<string, Line[]>();
  for (let i = history.length - 2; i >= 0; i--) {
    const ask = history[i], answer = history[i + 1];
    if (ask.role !== "user") continue;
    const turn = languagePractice(history.slice(0, i + 1));
    if (!turn?.active || turn.language !== "İngilizce") break;
    if (answer.role !== "assistant") continue;
    const previous = history[i - 1];
    const pair = englishExchange(turn, ask.text, previous?.role === "assistant" ? previous.text.trim() : "");
    if (pair?.review && answer.text.trim() === pair.lines.map(line => line.text).join(" ")) {
      examples.set(pair.review[0].text, pair.review);
    }
  }
  return examples.size ? [...examples.values()].reverse().flat() : null;
}

export function practiceExample(history: readonly VoiceHistoryTurn[], text: string, reliable: boolean): Line[] | null {
  const turn = languagePractice([...history, {role:"user",text}]);
  if (!turn?.language) return null;
  if (!turn.active) {
    if (!reliable) return [{ text: repeat }];
    return turn.language === "İngilizce" ? confirmedReview(history) : null;
  }
  const previous = history.at(-1);
  const reply = previous?.role === "assistant" ? previous.text.trim() : "";
  const exchange = englishExchange(turn, text, reply);
  if (exchange) return reliable ? exchange.lines : [{ text: repeat }];
  const request = normalized(text);
  if (!reliable || !turn.scene || turn.scene === "Serbest sohbet" || turn.level && !/^A[12]$/u.test(turn.level)) return null;
  const example = scenes[turn.scene][turn.language];
  if (/^(?:(?:ingilizce|almanca|fransızca|ispanyolca) (?:havalimanı|restoran) diyaloğu yapalım|(?:havalimanı|restoran) rolüne geç)$/u.test(request)) {
    return [{text:example.question}];
  }
  if (turn.help===0 && reply===example.question) return [{text:example.words}];
  if (turn.help===1 && reply===example.words) return [{text:example.stem}];
  if (turn.help===2 && reply===example.stem) return [{text:example.answer,speed:0.9},{text:example.answer,speed:1}];
  return null;
}
