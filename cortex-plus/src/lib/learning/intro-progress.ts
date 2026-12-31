import { selectedOptions, type PublicQuizQuestion } from "./exam-quiz";

// Bu sekmede, yalnız sunucunun yeniden açtığı aynı deneme için. Soru metni,
// cevap anahtarı, öğrenci metni ve puan saklanmaz. Yalnız şık sıraları.
export function readIntroProgress(key: string, questions: PublicQuizQuestion[]) {
  try {
    const { cursor, picks } = JSON.parse(sessionStorage.getItem(key) ?? "null") ?? {};
    if (!Number.isInteger(cursor) || !questions[cursor] || !Array.isArray(picks) || picks.length !== cursor + 1) return;
    const answers: Record<string, string | string[]> = {};
    for (let i = 0; i <= cursor; i++) {
      const { multi, options } = questions[i];
      const ids: unknown = picks[i];
      if (!Array.isArray(ids) || ids.length > (multi ? options.length : 1) ||
          ids.some(id => !Number.isInteger(id) || !options[id]) || new Set(ids).size !== ids.length) return;
      if (!ids.length) {
        if (i < cursor) return;
        continue;
      }
      answers[i] = multi ? ids.map(id => options[id]) : options[ids[0]];
    }
    return { cursor, answers };
  } catch { /* Gizli sekme veya bozuk kayıt testi engellemez. */ }
}

export function saveIntroProgress(key: string, questions: PublicQuizQuestion[], cursor: number, answers: Record<string, unknown>) {
  try {
    const picks = questions.slice(0, cursor + 1).map((q, i) =>
      selectedOptions(answers[i]).map(value => q.options.indexOf(value)));
    sessionStorage.setItem(key, JSON.stringify({ cursor, picks }));
  } catch { /* Depolama kapalıysa açık test yine çalışır. */ }
}
