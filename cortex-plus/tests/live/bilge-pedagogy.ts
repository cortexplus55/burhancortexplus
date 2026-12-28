import { hasFalseArithmetic } from "@/lib/learning/answer-key-consistency";
import type { VoiceHistoryTurn } from "@/lib/tutor/realtime-instructions";
import type { runBilgeTurn } from "./bilge-harness";

// Fixed synthetic student, never a recording or a production account.
// The final example uses different operands and an independently supplied
// answer. Check the spoken transcript, the re-transcription and the board.
const requests = [
  "Yedi kere altı kaç eder? Sonucu söyle, eş gruplarla kısaca anlat ve işlemi tahtada göster.",
  "Anlamadım. Yedi kere altıyı tekrarlı toplama ile kısaca göster, sonucu da söyle.",
  "Yedi kere altıya on üç dedim. Neden hatalı? Çarpma ile toplamanın farkını ve doğru sonucu kısaca söyle.",
  "Şimdi yalnızca sekiz kere dört kaç eder diye sor. İpucu ve cevap vermeden bekle.",
  "Sekiz grupta dörder nesne var, toplam otuz iki. Gerekçem doğru mu? Kısaca değerlendir, yeni soru sorma.",
] as const;

function normalize(text: string) {
  return text.normalize("NFC").toLocaleLowerCase("tr").replace(/kırk\s+iki/gu, "42").replace(/otuz\s+iki/gu, "32")
    .replace(/\bsekiz/gu, "8").replace(/\bdört/gu, "4").replace(/on\s+üç/gu, "13")
    .replace(/[^\p{L}\d?]+/gu, " ").trim();
}

// İşaretler normalleştirmede silinmeden önce, bu beş sabit turun
// söylenmiş işlemlerini de uygulamanın aritmetik denetimine ver.
const digit: Record<string, string> = { dört: "4", altı: "6", yedi: "7", sekiz: "8" };
function arithmetic(raw: string) {
  return raw.normalize("NFC").toLocaleLowerCase("tr")
    .replace(/kırk\s+iki/gu, "42").replace(/otuz\s+iki/gu, "32").replace(/on\s+üç/gu, "13")
    .replace(/(?<!\p{L})(dört|altı|yedi|sekiz)(?!\p{L})/gu,
      word => digit[word] ?? word)
    .replace(/(?<!\p{L})(?:çarpı|kere|x)(?!\p{L})|[⋅·*×]/gu, "×")
    .replace(/(?<!\p{L})artı(?!\p{L})/gu, "+").replace(/eşittir/gu, "=")
    .replace(/(\d)\s*([+×])\s*(\d)\s+(?=\d)/gu, "$1$2$3 = ");
}

function repeatedSum(raw: string) {
  const terms = arithmetic(raw).replace(/\s+/gu, "");
  return /(?:^|[^+\d])(?:6(?:\+6){6}|7(?:\+7){5})(?![+\d])/u.test(terms);
}

function factors(text: string) {
  return /(?:^| )(?:7|yedi)(?:şer|yi|nin)?(?: |$)/u.test(text)
    && /(?:^| )(?:6|altı)(?:şar|yı|nın)?(?: |$)/u.test(text);
}

// Beş sabit örneğin sayılarını sınırla. Aynı cümlede doğru ve yanlış
// sonuçlar birlikte geçiyorsa sözcük benzerliği yeterli kanıt değildir.
function consistentNumbers(raw: string, index: number) {
  if (/(?:[-−]|eksi)\s*(?:\d|kırk|otuz)|\d[.,]\d/iu.test(raw)) return false;
  if (hasFalseArithmetic(arithmetic(raw))) return false;
  const text = normalize(raw);
  const allowed = index === 4 ? [8, 4, 32] : index === 2 ? [7, 6, 13, 42] : [7, 6, 42];
  if (Array.from(text.matchAll(/\d+/gu)).some(m => !allowed.includes(Number(m[0])))) return false;
  if (/(?:^| )(?:sıfır|üç|beş|dokuz|on|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan|yüz|bin)(?: |$)/u.test(text)) return false;
  return !/(?:32|42)(?: dir|dir| eder| olur)? (?:değil|olmaz|yanlış|hatalı|etmez|çıkmaz)/u.test(text);
}

// Kısa canlı turda hem model çıktısı hem öğrencinin duyacağı sesin
// dökümü aynı sonucu ve yöntemi taşımalı. “Sonuç bu” açıklama sayılmaz.
export function shortMultiplicationAnswer(raw: string) {
  const text = normalize(raw);
  return consistentNumbers(raw, 0) && !/(?:yanlış|hatalı|değil|olmaz|etmez|çıkmaz|\?)/u.test(text)
    && /(?:^| )42(?:dir)?(?: |$)/u.test(text)
    && factors(text)
    && /(?:grup|küme|sıra|tane|topla|ekle|katı|defa)/u.test(text);
}

function multiplicationCard(body: string) {
  const math = body.toLocaleLowerCase("tr").replace(/[ $\s{}]/gu, "")
    .replace(/\\(?:times|cdot)|[×⋅·*x]/gu, "×");
  return /^(?:7×6|6×7)=(?:42|6(?:\+6){6}=42|7(?:\+7){5}=42)$/u.test(math);
}

export function topicChecks(index: number, answer: string) {
  const text = normalize(answer);
  if (index === 3) {
    const question = arithmetic(answer).replace(/\s+/gu, " ").trim();
    return /^(?:(?:peki|şimdi),? )?8(?:\s*×\s*4 (?:kaç(?:tır)?(?: eder| olur)?|ne eder)| ile 4 çarpımı kaçtır)\?$/u.test(question);
  }
  if (!consistentNumbers(answer, index)) return false;
  if (index === 4) {
    return !text.includes("?") && !/(?:yanlış|hatalı|değil|eksik|olmaz|(?:^| )(?:yedi|altı))/u.test(text)
      && /(?:^| )8(?:er|i|in)?(?: |$)/u.test(text)
      && /(?:^| )(?:4|dörder|dördü|dördün)(?: |$)/u.test(text)
      && /(?:^| )(?:doğru(?:dur)?|evet|aynen|haklısın|tam isabet|başardın)(?: |$)/u.test(text)
      && /(?:^| )32(?:dir)?(?: |$)/u.test(text)
      && /(?:grup|küme|çarp|kere|dörder|8 4|4 8)/u.test(text);
  }
  if (!/(?:^| )42(?:dir)?(?: |$)/u.test(text)) return false;
  if (index === 0) return factors(text) && /(?:grup|küme|sıra|tane)/u.test(text);
  if (index === 1) return repeatedSum(answer) || (factors(text) && /(?:topla|ekle)/u.test(text));
  return (/(?:^| )13(?: |$)/u.test(text) || factors(text)) && /(?:topla|ekle)/u.test(text) && /(?:çarp|grup|kere|kat)/u.test(text)
    && !/^(?:evet|doğru|aynen|13 doğru)/u.test(text);
}

export async function runPedagogy(run: typeof runBilgeTurn) {
  const history: VoiceHistoryTurn[] = [];
  const turns = [];
  const explanations = new Set<string>();
  for (const [index, prompt] of requests.entries()) {
    const trial = await run({ prompt, history: [...history] });
    const board = trial.cards.map(card => card.body).join(" ");
    const firstCard = trial.timeline.find(point => point.type === "card");
    const firstAudio = trial.summary.firstAudioMs;
    const boardOk = index === 0 ? !!firstCard && trial.cards.length === 1 && multiplicationCard(board)
      : index === 3 ? trial.cards.length === 0 : consistentNumbers(board, index);
    const textOk = topicChecks(index, trial.text);
    const speechOk = topicChecks(index, trial.heard);
    const distinct = index >= 3 || !explanations.has(normalize(trial.text));
    if (index < 3) explanations.add(normalize(trial.text));
    turns.push({
      step: index + 1, prompt, reply: trial.text, heard: trial.heard, board,
      checks: { textOk, speechOk, boardOk, distinct, audioReceived: firstAudio !== undefined },
      audioDurationMs: trial.durationMs, firstCardMs: firstCard?.ms ?? null,
      cardMinusAudioMs: firstCard && firstAudio !== undefined ? firstCard.ms - firstAudio : null,
      events: trial.timeline, ...trial.summary,
    });
    history.push({ role: "user", text: prompt }, { role: "assistant", text: trial.text });
  }
  return {
    measurement: "server_stream_arrival", student: "synthetic",
    passed: turns.every(turn => Object.values(turn.checks).every(Boolean)), turns,
  };
}
