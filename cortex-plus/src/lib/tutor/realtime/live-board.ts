import { policyRateTopic, simpleInterestExample } from "@/lib/lab/lesson-experiment";
import { RESUME_SOLUTION } from "./lesson-point";
import { asksForPdfDeck, readDeckCommand, unclearDeckRequest } from "@/lib/tutor/deck-intent";
import type { CallLines } from "@/lib/tutor/realtime/call-screen";
import type { BoardCard } from "@/lib/tutor/realtime/config";
import type { TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";

export function isMicrophoneQuestion(text: string) {
  return /^(?:(?:hocam|bilge|aras|duru)[ ,]+)?(?:sesim geliyor mu|beni duyuyor musun(?:uz)?|mikrofonum çalışıyor mu)[?.! ]*$/u.test(text.trim().toLocaleLowerCase("tr"));
}

// "Merhaba, neden yağmur yağıyor?" bir soru. Tek başına selam, ses kontrolü,
// kısa onay ve oynatıcı komutları ise ders tahtasını değiştirmemeli.
export function asksForExplanation(text: string): boolean {
  if (text === RESUME_SOLUTION) return true;
  if (isMicrophoneQuestion(text) || readDeckCommand(text) || asksForPdfDeck(text) || unclearDeckRequest(text)) return false;
  const cue = text.toLocaleLowerCase("tr").normalize("NFC")
    .replace(/^[\s,!.]*(?:(?:bilge|duru|aras|hocam|merhaba|selam|hey|peki|tamam)[\s,!.]+)*/u, "")
    .replace(/[\s.,!?…]+$/u, "").trim();
  if (!cue || /^(?:selam|merhaba|günaydın|iyi (?:akşamlar|geceler)|nasılsın|ne haber|naber|kimsin|adın ne|teşekkür(?:ler| ederim)|sağ ol|anladım|anlamadım|evet|hayır|olur|tamam|dur|bekle|sus|kapat|bitir|devam(?: et)?|beni yokla|tekrar et|ses (?:deneme|kontrolü)|bir iki üç)$/u.test(cue)) return false;
  if (/^(?:(?:beni |sesimi |sen )?(?:duyuyor|duydun|işitiyor|anlıyor) (?:musun|mısın|mu)|ses(?:in|im)? (?:var|geliyor|gidiyor|açık|kapalı) (?:mı|mu)|orada mısın|hazır mısın|konuşabilir miyiz|bir şey sorabilir miyim|(?:daha )?(?:yavaş|hızlı|sesli) konuş)$/u.test(cue)) return false;
  return text.includes("?") || /(?:^|\s)(?:ne|nedir|neden|niçin|nasıl|kim|hangi|nerede|nereden|neye|kaç|kaçtır|anlat\p{L}*|açıkla\p{L}*|örnek|göster\p{L}*|öğret\p{L}*|çöz\p{L}*|özetle\p{L}*|hesapla\p{L}*|tahta\p{L}*|farkı|demek|m[ıiuü](?:d[ıiuü]r|s[ıiuü]n)?)(?=$|[\s.,!])/u.test(cue)
    || /\d\s*[+×*/=−-]\s*\d/u.test(cue);
}

export type LessonBoard = {
  key: string;
  question: string;
  card: BoardCard | null;
  // Hiçbir durumda okunmamış, iptal edilebilir metni buraya taşımayız.
  spoken: string;
  automatic: boolean;
  complete?: boolean;
  policyContext?: boolean;
};

function lastQuestion(rows: TranscriptUpdate[]) {
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]!;
    if (row.role === "user") return row.final && row.text.trim() ? row : null;
  }
  return null;
}

// Preserve only the active meaning of a short rate question. A different
// subject, explicit simple interest or a new call ends this context.
function followsPolicyRate(rows: TranscriptUpdate[], question: TranscriptUpdate) {
  if (!simpleInterestExample(question.text) || /basit faiz/u.test(question.text.toLocaleLowerCase("tr"))) return false;
  for (let i = rows.indexOf(question) - 1; i >= 0; --i) {
    const row = rows[i];
    if (!row.final || row.uncertain || row.interrupted || row.role !== "user") continue;
    const text = row.text.toLocaleLowerCase("tr").trim();
    if (policyRateTopic(text)) return true;
    if (text.includes("basit faiz")) return false;
    if (!simpleInterestExample(text) && !/^(?:peki|tamam|neden|nasıl yani|anlamadım|devam et|örnek ver|tekrar anlat)[.!?… ]*$/u.test(text)) break;
  }
  return false;
}

export function lessonBoard(lines: CallLines, card: BoardCard | null): LessonBoard | null {
  const rows = lines.recent ?? [];
  const question = lastQuestion(rows);
  const automatic = Boolean(question && asksForExplanation(question.text));
  if (!automatic && !card) return null;
  const last = rows.at(-1);
  return {
    ...(question && followsPolicyRate(rows, question) && { policyContext: true }),
    key: question?.id ?? card!.id,
    question: question?.text.trim() ?? "",
    card,
    automatic: automatic || Boolean(question && card),
    complete: last?.role === "assistant" && last.final && !last.interrupted,
    spoken: last?.role === "assistant" ? last.text.trim() : "",
  };
}
