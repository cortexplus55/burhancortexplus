import { heartLabFor } from "@/lib/lab/heart-atlas";
import { historyLabFor } from "@/lib/lab/history-lab";
import { explanationOnly, policyRateTopic, simpleInterestExample } from "@/lib/lab/lesson-experiment";
import type { VoiceHistoryTurn } from "../realtime-instructions";

/** Apply after echo/noise filtering, to completed speech only. Never reword a
 * filename, a quotation, a deck order, a comparison or a bare "üstün". The STT
 * vocabulary itself stays subject-neutral, even with a selected source. */
export function correctLessonTerm(text: string): string {
  if (text.length > 180) return text;
  const phrase = /(?<!\p{L})üst(?:ün(?:ü)?|lü)\s+sayılar(?:ı|ın|a|da|dan|la)?(?!\p{L})/iu;
  const match = phrase.exec(text);
  if (!match) return text;
  const words = (s: string) => s.toLocaleLowerCase("tr").replace(/[.,!?…]/gu, " ").replace(/\s+/gu, " ").trim();
  const prefix = words(text.slice(0, match.index));
  const suffix = words(text.slice(match.index + match[0].length));
  if (prefix && !prefix.split(" ").every(word => /^(?:bilge|hocam|bana|şimdi|lütfen|peki|matematikte|biraz|kısaca|tahtada|şu)$/u.test(word))) return text;
  if (suffix && !/^(?:(?:bana|konusunu|kısaca|biraz|tahtada|lütfen|ne demek|nedir|nelerdir|nasıl hesaplanır|açıkla|anlat|öğret|anlatır mısın|öğretir misin|açıklar mısın|üslü)(?: |$))+$/u.test(suffix)) return text;
  return text.replace(phrase, part => (part.startsWith("Ü") ? "Üslü " : "üslü ") + part.slice(part.search(/\s/u)).trim());
}

// A slider leaves a selected observation. A fresh, explicit activity must
// release it in both the local notebook and the voice request, without
// filtering documents or treating a reference to the observation as a switch.
export function newStudioRequest(text: string) {
  const cue = text.trim().toLocaleLowerCase("tr").replace(/[.!?…]+$/u, "").trim();
  if (/^(?:bu |bunu |burayı |burada |şu |şunu )/u.test(cue)) return false;
  if ((heartLabFor(cue) || historyLabFor(cue, "")) && !/karşılaştır|kıyasla|arasındaki fark|öncekiyle|bir önceki/u.test(cue) &&
    /(?:^|\s)(?:anlat|göster|öğret|açıkla|geçelim|dön|incele|nasıl|nedir|ne zaman|hangi|neden)\p{L}*(?=\s|$)/u.test(cue)) return true;
  return explanationOnly(cue) || simpleInterestExample(cue) || policyRateTopic(cue) ||
    /^(?:(?:bilge|hocam|şimdi|bana)[ ,]+)*(?:fonksiyon|kuvvet|hücre|eğik atış|sarka[çc]|python|javascript|html|css|ingilizce|almanca|fransızca|ispanyolca)\p{L}*(?: [\p{L}]+){0,5} (?:anlat|göster|öğret|çalışalım|yapalım|geçelim|dön)$/u.test(cue);
}

// High-precision signals only. A subject label is never sent to the model.
// In particular "kök", "kanun", "alan", "tarih" and "sayı" alone are ambiguous.
const subjects = {
  arithmetic: /(?:^| )(?:matematik|üslü sayı|üslü ifade|üs alma|kare ?kök|köklü sayı|köklü ifade|kesirler|çarpım tablosu|pisagor|denklem|logaritma|üçgen|hipotenüs|çarpanlara ayır|taban ve üs|(?:üzeri|üssü) (?:\d|iki|üç|dört|beş|altı))|√|\d[⁰¹²³⁴⁵⁶⁷⁸⁹]|\d\s*[\^×÷]\s*\d|\\sqrt(?![a-z])/u,
  law: /(?:^| )(?:anayasa|yasama organ|seçim huku|tbmm|huku[kğ]|milletvekil|salt çoğunlu|oy çoklu|ceza kanun|meclis başkan|kanun teklif|kanun hükmünde)/u,
  life: /(?:^| )(?:mitoz|mayoz|hücre|fotosentez|dna|rna|sitoplazma|mitokondri|kloroplast|ribozom|kromozom|biyoloji|anatomi|nöron|alyuvar|atardamar)/u,
  mechanics: /(?:^| )(?:eğik atış|sarkaç|eylemsizlik|ivme|newton|sürtünme kuvvet|yer çekimi|kütle çekim|kinetik enerji|fizik ders)/u,
  computing: /(?:^| )(?:python|javascript|typescript|programlama|algoritma|kodlama|yazılım|program kodu)/u,
  geography: /(?:^| )(?:coğrafya|iklim|karasal iklim|ekvator|enlem|boylam|yağış rejim|muson|topografya)/u,
  history: /(?:^| )(?:osmanlı|tımar sistemi|haçlı sefer|kurtuluş savaş|dünya savaş|coğrafi keşif|macellan|ilk çağ|orta çağ)/u,
  language: /(?:^| )(?:ingilizce|almanca|fransızca|telaffuz|simple past|present (?:continuous|simple|perfect)|past tense|sıfat tamlam|isim tamlam)/u,
};

type Topic = keyof typeof subjects;
function topics(value: string) {
  const words = value.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}√^×÷\\]+/gu, " ").trim();
  return (Object.keys(subjects) as Topic[]).filter(id => subjects[id].test(words));
}

const continuation = /^(?:(?:peki|yine|biraz|hâlâ|hala|hiç|bunu|burayı|bu adımı|bana|daha|bir|başka|tekrar|o zaman) )*(?:neden|niye|nasıl|anlamadım|anlayamadım|anlamıyorum|anlat|açıkla|devam et|örnek ver|basit anlat|göster|tekrar et|nasıl yani|nereden geldi|bu nasıl bir ekran ya)$/u;

/** Only a clear question or a short continuation may suppress a conflicting
 * snippet. Never let an old answer pick a topic for a new student request. */
export function voiceFocus(text: string, history: readonly VoiceHistoryTurn[]) {
  const follows = (value: string) => continuation.test(value.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim());
  let ids = topics(text);
  let followUp = false;
  const previous = history.filter(turn => turn.role === "user").reverse();
  if (!ids.length && follows(text)) {
    followUp = true;
    for (const turn of previous.slice(0, 4)) {
      ids = topics(turn.text);
      if (ids.length || !follows(turn.text)) break;
    }
  }
  const target = ids.length === 1 ? ids[0] : null;
  const conflicts = (value: string, fallback = "") => {
    if (!target) return false;
    const found = topics(value);
    const evidence = found.length ? found : topics(fallback);
    // A numerical example also belongs on a physics or biology board.
    if (evidence.length === 1 && evidence[0] === "arithmetic" && (target === "mechanics" || target === "life") &&
        !/(?:matematik|üslü sayı|köklü sayı|kesirler|pisagor|hipotenüs)/u.test(value.toLocaleLowerCase("tr"))) return false;
    return evidence.length > 0 && !evidence.includes(target);
  };
  return {
    conflicts,
    changed: !followUp && !!previous[0] && conflicts(previous[0].text),
  };
}
