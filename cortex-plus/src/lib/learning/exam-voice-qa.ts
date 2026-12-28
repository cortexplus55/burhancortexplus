import { readTeacherDialogue, type DialogueTurn } from "@/lib/teacher/dialogue-turn";
import { voiceCommand } from "@/lib/tutor/realtime/voice-command";

type Line = { role: "assistant" | "user"; content: string };
type Action = "ask" | "repeat" | "next" | "hint" | "explain" | "pause" | "answer";

function words(text: string) {
  return text.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/ı/g, "i").replace(/['’]/gu, "").replace(/[^a-z0-9]+/gu, " ").trim();
}

/** A navigation command or request for help is never evidence of a correct answer. */
export function qaAction(text: string | undefined, dialogue?: DialogueTurn | null): Action {
  if (text == null) return "ask";
  const line = words(text);
  if (!/[\p{L}\p{N}]/u.test(text)) return "repeat";
  if (dialogue?.cue === "pause" || voiceCommand(text) === "pause") return "pause";
  // A short navigation command is distinct from a real answer containing “devam”.
  if (/^(?:(?:tamam|peki|evet|hadi|lutfen|olur|haydi|anladim|simdi|hocam|okay|ok|yes) )*(?:devam(?: et| edelim| etsene| edebiliriz| eder misin)?|go on|continue|resume)(?: hocam| lutfen| please)?$/u.test(line)) return "next";
  if (/^(?:soruyu tekrarla|tekrar sor|repeat the question)$/u.test(line)) return "repeat";
  if (/^(?:bana )?(?:bir )?soru sor(?:ar misin|abilir misin)?(?: lutfen)?$/.test(line)) return "next";
  if (dialogue?.cue === "skip" || /^(?:(?:tamam|peki|hadi|lutfen) )*(?:gec|pas|atla|sonraki|siradaki|diger|yeni|baska|next|skip)(?: bir)?(?: soru(?:yu|ya)?| question)?(?: sor| gec| ver)?(?: lutfen)?$/.test(line)) return "next";
  if (dialogue?.cue === "resume" || dialogue?.cue === "ack" ||
      /^(?:(?:peki|evet|tamam|olur|haydi|hadi|anladim|simdi|hocam|lutfen|okay|ok|yes) )*(?:tamam|olur|peki|anladim|kaldigimiz yerden devam et|ok|okay)(?: hocam| lutfen| please)?$/.test(line)) return "repeat";
  if (dialogue?.cue === "hint" || /^(?:bir )?(?:ipucu|hint|bilmiyorum|bilemedim|fikrim yok|hatirlamiyorum|i dont know)(?: lutfen)?$/.test(line)) return "hint";
  if (/^(?:bilmiyorum )?(?:(?:sen|bana|cevabi|cozumu|soruyu|cevabini|bir daha|lutfen) )*(?:anlat|acikla|soyle|goster|coz|cevabi ver|tell me|explain)(?:ir misin|r misin| lutfen)?$/.test(line)) return "explain";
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

export function qaDirections(action: Action) {
  switch (action) {
    case "ask":
      return "Soru-cevap turunu doğrudan konudan tek bir kısa, somut soru ile aç. Anlatım, yanıt, karşılama veya ipucu verme. Son karakter soru işareti. Öğrencinin yanıtını bekle.";
    case "hint":
      return "Öğrencinin sözü cevap değil. Doğru ya da yanlış değerlendirmesi yapma. Çözümü vermeden tek somut ipucu ver ve aynı soruyu daha küçük bir adımla tekrar sor.";
    case "next":
      return "Öğrenci soruyu geçti, cevap vermedi. Puan, övgü veya onay verme. Aynı konudan başka bir kısa soru sor, cevabını söyleme.";
    case "answer":
      return "Yalnızca son soruya verilen gerçek cevabı kaynakla karşılaştır. Eksik, ilgisiz veya belirsiz sözü doğru kabul etme. En fazla bir cümleyle somut geri bildirim ver. Sonra yalnız bir kısa soru sor ve bekle.";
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
  return question || topicQuestion(topic, english);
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
