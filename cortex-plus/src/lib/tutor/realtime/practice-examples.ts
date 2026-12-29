import { languagePractice, type PracticeLanguage } from "./language-practice";
import type { VoiceHistoryTurn } from "../realtime-instructions";

type Scene = "Havalimanı" | "Restoran";
type Example = { question:string; words:string; stem:string; answer:string };
type Line = { text:string; speed?:number };

// Only the opening exchange is fixed. Later turns must follow what the student
// and teacher actually said, even if the scene and language stay the same.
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

export function practiceExample(history: readonly VoiceHistoryTurn[], text: string, reliable: boolean): Line[] | null {
  const turn = languagePractice([...history, {role:"user",text}]);
  if (!turn?.active || !turn.language) return null;
  const previous = history.at(-1);
  const reply = previous?.role === "assistant" ? previous.text.trim() : "";
  const request = text.normalize("NFC").toLocaleLowerCase("tr").replace(/[“”"‘’']/gu,"")
    .replace(/[.,!?…]+/gu," ").trim().replace(/\s+/gu," ").replace(/^ıngilizce /u,"ingilizce ");

  // Require both the intended meaning and the exact English expression.
  // A low-confidence utterance cannot establish a mistake or pronunciation.
  if (turn.language === "İngilizce" && !turn.defer) {
    const phrase = "(?:[iı]m|[iı] am) boring";
    const pair = new RegExp("^(?:(sıkıldım|sıkıcıyım) demek istedim "+phrase+"|"+phrase+" (sıkıldım|sıkıcıyım) demek istedim)$","u").exec(request);
    const meaning = pair?.[1] ?? pair?.[2] ?? (reply===clarify && /^(?:sıkıldım|sıkıcıyım)$/u.test(request) ? request : null);
    const ambiguous = new RegExp("^"+phrase+"$","u").test(request);
    if (meaning || ambiguous) {
      if (!reliable) return [{text:"Tam duyamadım, cümleni tekrar eder misin?"}];
      if (!meaning) return [{text:clarify}];
      if (meaning === "sıkıcıyım") return [{text:"Kendini sıkıcı bulduğunu anlatmak için doğru söyledin."},{text:"I’m boring."}];
      return [{text:"I’m boring, sıkıcıyım demek. Sıkıldığını şöyle söyleyebilirsin."},{text:"I’m bored."}];
    }
  }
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
