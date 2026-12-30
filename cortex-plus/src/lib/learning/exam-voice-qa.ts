import { readTeacherDialogue, type DialogueTurn } from "@/lib/teacher/dialogue-turn";
import { lessonRequest } from "./turn-intent";
import { voiceCommand } from "@/lib/tutor/realtime/voice-command";

type Line = { role: "assistant" | "user"; content: string };
type Action = "ask" | "repeat" | "next" | "hint" | "explain" | "pause" | "answer";

function words(text: string) {
  return text.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/ı/g, "i").replace(/['’]/gu, "").replace(/[^a-z0-9]+/gu, " ").trim();
}

function commandWords(text: string) {
  return words(text).replace(/^(?:(?:bilge|lutfen|hocam) )+/u, "").replace(/(?: (?:bilge|lutfen|hocam))+$/u, "");
}

// Yalnız komutun sonundaki rica kipini sadeleştir. “Soruyu okudum, iki”
// ve “Bilmiyorum ama sanırım yedi” gibi denemeler olduğu gibi kalır.
function politeCommand(line: string) {
  return line
    .replace(/\b(oku|soyle|acikla|atla|bekle|tekrarla|yokla)(?:r|y[ae]bilir) m(?:isin|usun)(?:iz|uz)?$/u, "$1")
    .replace(/\b(sor|gec|ver|goster|anlat|dur|coz)(?:ar|er|ir|ur|[ae]bilir) m(?:isin|usun)(?:iz|uz)?$/u, "$1")
    .replace(/\bed(?:er|ebilir) misin(?:iz)?$/u, "et");
}

// Hazır olduğunu bildiren öğrenci, mevcut soruyu atlamış sayılmaz.
const READY = /^(?:(?:tamam|tamamdir|peki|evet|simdi|artik) )*hazirim$/u;

function wantsThinkingTime(line: string) {
  // "Bir dakika" bir süre sorusunun cevabı olabilir. Açık bir talep ara.
  return /^(?:(?:biraz|bir sure|bir dakika|bir saniye|bir an) )?(?:dur|bekle|dusunmek istiyorum|dusuneyim|dusunebilir miyim)$/u.test(line) ||
    /^(?:bana )?(?:dusunmem icin |dusunmek icin )?(?:(?:biraz|bir) )?(?:sure|zaman|dakika|saniye) ver$/u.test(line);
}

export function qaContinue(text: string) {
  return READY.test(commandWords(text)) || voiceCommand(text) === "resume" ||
    /^(?:(?:tamam|peki|evet|hadi|lutfen|olur|haydi|anladim|simdi|hocam|okay|ok|yes) )*(?:devam(?: et| edelim| etsene| edebiliriz| eder misin)?|surdur|go on|continue|resume)(?: please)?$/u.test(commandWords(text));
}

/** A navigation command or request for help is never evidence of a correct answer. */
export function qaAction(text: string | undefined, dialogue?: DialogueTurn | null): Action {
  if (text == null) return "ask";
  const request = lessonRequest(text);
  // Do not buy a model turn or follow a refusal with yet another question.
  if (request === "listen" || request === "pause") return "pause";
  if (request === "repeat") return "repeat";
  const line = politeCommand(commandWords(text));
  if (!/[\p{L}\p{N}]/u.test(text)) return "repeat";
  const playback = voiceCommand(text);
  if (dialogue?.cue === "pause" || playback === "pause" || wantsThinkingTime(line) || /^(?:durdur|duraklat|devam etme|pause)$/u.test(line)) return "pause";
  // A short navigation command is distinct from a real answer containing “devam”.
  if (READY.test(line)) return "repeat";
  if (qaContinue(text)) return "next";
  const question = line.replace(/^(?:son|bu|su|az onceki) soruyu /u, "soruyu ");
  if (playback === "repeat" || playback === "slow" ||
      /^soruyu (?:(?:tekrar|bir daha|yeniden) )?soyle$/u.test(question) ||
      /^(?:soruyu )?(?:biraz |daha )?yavas (?:oku|sor|tekrarla|anlat|konus)(?:ur musun)?$/u.test(question) ||
      /^(?:(?:soruyu )?(?:tekrarla|tekrar et|(?:tekrar|bir daha|yeniden) (?:sor|oku))|soruyu oku|soru neydi|(?:please )?repeat the question(?: please)?)$/u.test(question)) return "repeat";
  if (/^(?:(?:bana )?(?:(?:yeni|baska|siradaki|sonraki|diger) )?(?:bir )?soru sor|beni (?:sina|test et|(?:bir )?yokla)|quiz me|test me)$/u.test(line)) return "next";
  const transition = line.replace(/^(?:bilmiyorum|bilemedim|hatirlamiyorum|vazgectim|bos ver) /u, "");
  if (/^(?:(?:bu|su) soruyu |bunu |soruyu )?(?:(?:cevap|yanit) vermeden |cevaplamadan |yanitlamadan )?(?:(?:sonraki|siradaki|diger|baska|yeni) (?:bir )?soruya )?(?:gecelim|gec|gecebilir miyiz|atla|atlayalim|pas gec(?:elim)?|devam et|devam edelim)$/u.test(transition)) return "next";
  if (dialogue?.cue === "skip" || /^(?:(?:tamam|peki|hadi|lutfen) )*(?:gec|pas|atla|sonraki|siradaki|diger|yeni|baska|next|skip)(?: bir)?(?: soru(?:yu|ya)?| question)?(?: sor| gec| ver)?(?: lutfen)?$/.test(line)) return "next";
  if (dialogue?.cue === "resume" || dialogue?.cue === "ack" ||
      /^(?:(?:peki|evet|tamam|olur|haydi|hadi|anladim|simdi|hocam|lutfen|okay|ok|yes) )*(?:tamam|olur|peki|anladim|kaldigimiz yerden devam et|ok|okay)(?: hocam| lutfen| please)?$/.test(line)) return "repeat";
  if (dialogue?.cue === "hint" || /^(?:bir )?(?:ipucu(?: alabilir miyim)?|hint|bilmiyorum(?: ki)?|bilemedim|(?:(?:hic|hic ?bir) )?fikrim yok|hatirlamiyorum|i dont know)(?: lutfen)?$/.test(line)) return "hint";
  if (/^(?:bilmiyorum )?(?:(?:bu )?sorunun )?(?:dogru )?(?:cevap|cevabi|yanit|yaniti|sonuc|sonucu|cozum|cozumu) (?:ne|nedir|neydi|hangisi)$/u.test(line) ||
      /^(?:bilmiyorum )?(?:(?:sen|bana|cevabi|yaniti|cozumu|sonucu|soruyu|cevabini|bir daha|lutfen) )*(?:anlat|acikla|soyle|goster|coz|(?:cevabi|yaniti|cozumu|sonucu) ver|tell me|explain)$/u.test(line)) return "explain";
  if (dialogue && dialogue.cue !== "correction") return "explain";
  return "answer";
}

export function qaAnswerCount(history: Line[]) {
  return history.reduce((n, item, index) => {
    if (item.role !== "user" || !item.content.trim() || history[index - 1]?.role !== "assistant" ||
        !history[index - 1]?.content.trim().endsWith("?")) return n;
    const cue = readTeacherDialogue(item.content, history.slice(Math.max(0, index - 8), index), "voice", true);
    return n + Number(qaAction(item.content, cue) === "answer");
  }, 0);
}

/** Sözlüde emir cümlesiyle de soru sorulabilir. Geçiş ve tekrar istekleri
 * konuşmada görünür, yanıt sayısına ve sınav değerlendirmesine girmez. */
export function oralAssessment<T extends Line>(history: T[]) {
  const transcript: T[] = [];
  let answers = 0;
  for (const [index, item] of history.entries()) {
    if (item.role === "assistant") {
      transcript.push(item);
      continue;
    }
    if (history[index - 1]?.role !== "assistant") continue;
    const cue = readTeacherDialogue(item.content, history.slice(Math.max(0, index - 8), index), "voice", false);
    const action = qaAction(item.content, cue);
    if (action === "answer") {
      answers++;
      transcript.push(item);
    } else if (action === "repeat" && history[index + 1]?.role === "assistant") {
      // Tekrarlanan soruyu sonuç ekranında iki kere gösterme.
      transcript.pop();
    }
  }
  return { answers, transcript };
}

/** A skip never buys a model turn. Use the lesson's next subtopic for a short
 * retrieval prompt. Keep the earlier question available for voluntary review. */
export function nextRecallQuestion(history: Line[], topic: string, subtopics: string[], english: boolean) {
  const labels = [...new Set([...subtopics, topic].map(s => spokenReply(s).replace(/[?!]/gu, " ").trim().slice(0, 100)).filter(Boolean))];
  const prompts = labels.flatMap(label => english
    ? ['Can you give a concrete example of “' + label + '”?',
       'How would you explain “' + label + '” in one sentence?',
       'What mistake could someone make when applying “' + label + '”?',
       'What prior knowledge is useful for understanding “' + label + '”?']
    : ['“' + label + '” için somut bir örnek verebilir misin?',
       '“' + label + '” konusunu tek cümleyle nasıl açıklarsın?',
       '“' + label + '” konusunda sık yapılan bir hata ne olabilir?',
       '“' + label + '” konusunu anlamak için önce neyi bilmek gerekir?']);
  const past = history.filter(m => m.role === "assistant").map(m => words(m.content));
  return prompts.find(q => !past.some(line => line.endsWith(words(q)))) ??
    prompts.find(q => !past.at(-1)?.endsWith(words(q))) ?? topicQuestion(topic, english);
}

export type QuestionForm = "recall" | "numerical" | "written" | "scenario" | "comparison";

/** Select the form, never the answer. A source is evidence for the question
 * writer, never text to paste into the question as a hint. */
export function questionForm(topic: string, history: Line[], source = ""): QuestionForm {
  const label = words(topic);
  const count = qaAnswerCount(history);
  const comparison = /\b(?:karsilastir\w*|fark\w*|ayrim\w*|benzerlik\w*|ile|versus|vs|difference\w*)\b/u.test(label);
  const calculation = /\b(?:hesap\w*|sayisal|islem\w*|oran\w*|kesir\w*|denklem\w*|yuzde\w*|olasilik\w*|turev\w*|integral\w*|hiz|ivme|alan|cevre|hacim|calculate|equation\w*|fraction\w*)\b/u.test(label)
    || /\d\s*[+×÷=−-]\s*\d/u.test(source);
  const scenario = /\b(?:vaka\w*|senaryo\w*|uygulama\w*|ornek olay|karar\w*|case|scenario\w*)\b/u.test(label);
  const written = /\b(?:yaz\w*|gerekce\w*|aciklama\w*|neden\w*|sebep\w*|sonuc\w*|yorum\w*|explain|writing)\b/u.test(label);
  const primary = comparison ? "comparison" : scenario ? "scenario" : written ? "written" : calculation ? "numerical" : "recall";
  const cycle: QuestionForm[] = [primary, "written", "scenario", "recall"];
  const unique = [...new Set(cycle)];
  return unique[count % unique.length];
}

export function formDirections(form: QuestionForm) {
  return {
    recall: "Hatırlama sorusu. Tek bir kavramı veya işlevi doğrudan hatırlat. Yanıtı soruda verme.",
    numerical: "Sayısal soru. Kısa bir işlem için gereken sayıları ve birimleri soruda ver. Kaynakta eksik sabit veya koşul uydurma.",
    written: "Kısa yazılı veya sözlü yanıt. Bir ilişkinin nedenini öğrencinin kendi sözüyle tek cümlede açıklamasını iste.",
    scenario: "Senaryo sorusu. Günlük bir olayda tek koşulu değiştir. Etkisini öğrenciden iste, sonucu söyleme.",
    comparison: "Karşılaştırma sorusu. Konudaki iki kavramı bir ölçüte göre ayırt ettir. İki ayrı soru sorma.",
  }[form] + " Verilenlerle soruyu tek cümlede birleştir. Öğrenci aynı ilişkiyi gerekçeli olarak doğru uyguladıysa bu kazanımı tekrar sınama. Yeni bağımsız örnekte ipucu verme.";
}

export function qaDirections(action: Action) {
  switch (action) {
    case "ask":
      return "Soru-cevap turunu doğrudan konudan tek bir kısa, somut soru ile aç. Anlatım, yanıt, karşılama veya ipucu verme. Son karakter soru işareti. Öğrencinin yanıtını bekle.";
    case "hint":
      return "Öğrencinin sözü cevap değil. Doğru ya da yanlış değerlendirmesi yapma. Çözümü vermeden tek somut ipucu ver ve aynı soruyu daha küçük bir adımla tekrar sor.";
    case "next":
      return "Öğrenci soruyu geçti, cevap vermedi. Puan, övgü veya onay verme. Aynı konudan başka bir kısa soru sor, cevabını söyleme.";
    case "answer":
      return "Yalnızca son soruya verilen gerçek cevabı kaynakla karşılaştır. Eksik, ilgisiz veya belirsiz sözü doğru kabul etme. En fazla bir cümleyle somut geri bildirim ver. Gerekçeli doğru yanıtta bu kavrama dönme. İlk hatada hatalı bağı farklı bir örnekte göster, daha küçük bir adımı sor. İkinci hatada doğru ilişkiyi açıkla ve başka kazanıma geç. Sonra yalnız bir kısa soru sor ve bekle.";
    case "explain":
      return "Bu bir yardım isteği, cevap değil. Doğru veya yanlış değerlendirmesi yapma. Kısa ve anlaşılır yanıtla.";
    default:
      return "Yanıtı değerlendirme veya yeni bir soru sorma.";
  }
}

export function spokenReply(text: string) {
  return text.replace(/\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`/gu, "$1$2$3")
    .replace(/\s+/gu, " ").trim();
}

function topicQuestion(topic: string, english: boolean) {
  const label = topic.replace(/[?!\n]/gu, " ").trim();
  return english ? "What is the main idea behind “" + label + "”?" : "“" + label + "” konusunun temel fikrini nasıl açıklarsın?";
}

export function pendingQuestion(previous: string | undefined, topic: string, english: boolean) {
  const text = spokenReply(previous ?? "");
  // Do not repeat feedback from the previous turn as praise for a navigation command.
  const question = text.match(/(?:^|[.!?]\s+)((?:[^.!?]|\.(?=\d)){3,300}\?)$/u)?.[1]?.trim();
  if (!question) return topicQuestion(topic, english);
  // Keep the givens in a short two-sentence problem. A repeated "Kaç
  // kilometre gitti?" without its speed and time cannot be answered.
  const given = text.slice(0, -question.length).trim().match(/(?:^|[.!?]\s+)((?:[^.!?]|\.(?=\d)){3,200}[.!])$/u)?.[1];
  if (given && !/^(?:dogru|yanlis|evet|hayir|bravo|cevap|yanit|sonuc|correct|wrong|answer)\b/u.test(words(given))
      && (/\d/u.test(given) || /\b(?:eger|varsay|dusun|olsun|diyelim|suppose|imagine|if)\b/u.test(words(given)))) {
    return given + " " + question;
  }
  return question;
}

/** Some lesson models answer their own question. Only send the prompt to the student. */
export function qaReply(raw: string, action: Action, topic: string, english: boolean, previous?: string) {
  const text = spokenReply(raw);
  if (!text || action === "pause" || action === "explain") return text;
  const end = text.indexOf("?");
  const prompt = end >= 0 && end < 420 ? text.slice(0, end + 1) : "";
  if (action === "ask" || action === "next") {
    return prompt ? pendingQuestion(prompt, topic, english) : topicQuestion(topic, english);
  }
  if (action === "hint" && /^(?:(?:evet|hayir|bravo|harika|aferin|dogru|yanlis|aynen|correct|right|wrong|yes|no)\b)/u.test(words(text))) {
    return pendingQuestion(previous, topic, english);
  }
  if (prompt) return prompt;
  const followUp = action === "hint"
    ? pendingQuestion(previous, topic, english)
    : english ? "Can you give an example?" : "Buna bir örnek verebilir misin?";
  return text.slice(0, 390).trim() + " " + followUp;
}
