import { beforeSettings, englishExchange, matchedReview, normalized, settingResponse, type Line } from "./practice-feedback";
import { languagePractice, type PracticeLanguage } from "./language-practice";
import type { VoiceHistoryTurn } from "../realtime-instructions";

type Scene = "Havalimanı" | "Restoran";
type Example = { question:string; words:string; stem:string; answer:string };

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

const repeat = "Tam duyamadım, cümleni tekrar eder misin?";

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
    const match = matchedReview(turn, history, i);
    if (match) examples.set(match.lines.at(-1)!.text, match.lines);
  }
  return examples.size ? [...examples.values()].reverse().flat() : null;
}

export function practiceExample(history: readonly VoiceHistoryTurn[], text: string, reliable: boolean): Line[] | null {
  // Streaming clients may have no word confirmation panel. An uncertain
  // transcript must not choose a role, trigger a correction or close a review.
  if (!reliable && languagePractice(history)?.active) return [{ text: repeat }];
  const turn = languagePractice([...history, {role:"user",text}]);
  if (!turn?.language) return null;
  if (!reliable) return [{ text: repeat }];
  if (!turn.active) {
    if (turn.language !== "İngilizce") return null;
    const review = confirmedReview(history);
    if (review || !turn.scene || turn.level && !/^A[12]$/u.test(turn.level)) return review;
    return [{text:"Bu pratikte doğrulayabildiğim bir düzeltme yok."}];
  }
  const setting = settingResponse(text);
  if (setting) return [{text:setting}];
  const {reply} = beforeSettings(history);
  const exchange = englishExchange(turn, text, reply);
  if (exchange) return exchange.lines;
  const request = normalized(text);
  if (!turn.scene || turn.scene === "Serbest sohbet") return null;
  const independent = turn.level === "B1" && turn.scene === "Havalimanı" && turn.language === "İngilizce";
  if (turn.level && !/^A[12]$/u.test(turn.level) && !independent) return null;
  const base = scenes[turn.scene][turn.language];
  const example = independent
    ? { ...base, words: base.words + " İki belgeyi kendi sözlerinle sun.", stem:"Here are…" }
    : base;
  if (/^(?:(?:ingilizce|almanca|fransızca|ispanyolca) (?:havalimanı|restoran) diyaloğu yapalım|(?:havalimanı|restoran) rolüne geç)$/u.test(request)) {
    return [{text:example.question}];
  }
  if (turn.help===0 && reply===example.question) return [{text:example.words}];
  if (turn.help===1 && reply===example.words) return [{text:example.stem}];
  if (turn.help===2 && reply===example.stem) return [{text:example.answer,speed:0.9},{text:example.answer,speed:1}];
  return null;
}
