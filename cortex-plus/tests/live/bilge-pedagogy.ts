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
  return text.toLocaleLowerCase("tr").replace(/kırk\s+iki/gu, "42").replace(/otuz\s+iki/gu, "32")
    .replace(/\bsekiz/gu, "8").replace(/\bdört/gu, "4").replace(/on\s+üç/gu, "13")
    .replace(/[^\p{L}\d?]+/gu, " ").trim();
}

function multiplicationCard(body: string) {
  const math = body.toLocaleLowerCase("tr").replace(/[ $\s{}]/gu, "")
    .replace(/\\(?:times|cdot)|[×⋅·*x]/gu, "×");
  return /(?:^|[^\d])(?:7×6|6×7)=(?:42|6(?:\+6){6}=42|7(?:\+7){5}=42)(?!\d)/u.test(math);
}

function topicChecks(index: number, answer: string) {
  const text = normalize(answer);
  if (index === 3) {
    const standalone = /^(?:peki |şimdi )?8 (?:çarpı |kere |ile )?4 (?:kaç(?:tır)?(?: eder| olur)?|ne eder|çarpımı kaçtır)\?$/u;
    return standalone.test(text);
  }
  if (index === 4) {
    return !text.includes("?") && !/(?:yanlış|hatalı|değil|eksik|olmaz)/u.test(text)
      && /(?:^| )(?:doğru|evet|aynen|haklısın|tam isabet|başardın|32)(?:\p{L}*|$)/u.test(text);
  }
  if (!/(?:^| )42(?!\d)/u.test(text) || /42(?: dir)? (?:değil|olmaz|yanlış|hatalı)/u.test(text)) return false;
  if (index === 0) return /(?:grup|küme|sıra|tane)/u.test(text);
  if (index === 1) return /(?:topla|ekle|altı altı|6 6)/u.test(text);
  return /(?:topla|ekle)/u.test(text) && /(?:çarp|grup|kere|kat)/u.test(text)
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
    const boardOk = index === 0 ? !!firstCard && multiplicationCard(board)
      : index === 3 ? trial.cards.length === 0 : true;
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
