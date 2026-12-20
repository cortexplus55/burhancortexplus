import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";
import { layoutBoard } from "@/lib/board/layout";
import type { BoardStep } from "@/lib/board/script";
import type { TutorContextSignals } from "@/lib/tutor/student-context";
import lines from "./lines.json";

export const identity = {
  prepId: "ornek-fotosentez", nodeId: "ders", topicId: "klorofil-isik", attemptId: "ornek-ders-1",
  document: "/ornek/fotosentez-ders-notu.pdf#page=1", page: 1, topicLabel: "Klorofil ve ışık",
};
export const home = "/e2e/fotosentez";
export const lessonHref = home + "/dugum/ders";
export const key = [home, identity.prepId, identity.nodeId, identity.topicId, identity.attemptId, "v1"].join(":");

export const lesson = lessonV3Schema.parse({
  format: 3, title: "Yaprak neden yeşil görünür?",
  objective: "Göze ulaşan ışıkla yaprağın rengini açıkla.",
  overview: "",
  screens: [
    { heading: "Yaprak neden yeşil görünür?", concept: identity.topicLabel, source: { file: "fotosentez-ders-notu.pdf", page: identity.page }, blocks: [
      { type: "text", text: "Beyaz ışık birçok renk içerir. Klorofil kırmızı ve mavi ışığın çoğunu soğurur. Yeşil ışığın daha büyük bir kısmı ise yansır ve gözümüze ulaşır." },
    ] },
    { heading: "Fotoğraf makinesi ne görür?", concept: identity.topicLabel, source: { file: "fotosentez-ders-notu.pdf", page: identity.page }, blocks: [
      { type: "text", text: "Çözümlü örnek • Beyaz ışık altında yeşil bir yaprağı fotoğraflayalım." },
      { type: "text", text: "Önce gelen ışığı düşün. Yaprağa kırmızı, mavi ve yeşil ışık düşüyor. Kırmızı ve mavinin çoğu yaprakta soğuruluyor." },
      { type: "text", text: "Şimdi geri dönen ışığı izle. Sensöre daha çok yeşil ışık ulaştığı için yaprak fotoğrafta yeşil görünür." },
    ] },
  ],
});
export const resume = {
  ok: true, resumed: true, attemptId: identity.attemptId, generationId: "ornek-v1",
  contentVersion: 1, payload: { type: "lesson", lesson: sealLessonV3ForPlay(lesson) }, answers: {},
};

export type Focus = "absorb" | "reflect";
export function board(focus?: Focus) {
  const steps: BoardStep[] = [{ type: "say", text: lines[focus === "absorb" ? 2 : focus === "reflect" ? 3 : 0]!.text },
    { type: "draw", id: "leaf", asset: "leaf", params: { sun: true, arrows: false } }];
  const say = (i: number) => steps.push({ type: "say", text: lines[i]!.text });
  if (!focus) {
    say(1);
    steps.push({ type: "write", text: "Beyaz ışık → yaprak", size: "m" });
    say(2);
  }
  if (focus !== "reflect") steps.push({ type: "write", text: "Kırmızı ve mavi", color: "cyan" },
    { type: "write", text: "→ çoğu soğurulur" });
  if (!focus) say(3);
  if (focus !== "absorb") steps.push({ type: "write", text: "Yeşil → göze yansır", color: "green" });
  if (!focus) {
    say(4);
    steps.push({ type: "highlight", target: "leaf", anchor: "leaf", color: "green", style: "circle" });
    say(5);
  }
  return layoutBoard({ title: focus ? "Işığın yolu" : "Yaprağın rengi", question: lesson.title, steps,
    summary: ["Soğurulan ışık geri dönmez.", "Yansıyan ışık göze ulaşır."] }).model;
}

export const prompts = {
  apply: "Beyaz ışık yerine yalnız kırmızı ışık verince aynı yaprak neden daha koyu görünür?",
  retry: "Bir serada yaprağa yalnız mavi ışık düşüyor. Gözlemciye çok mu, az mı mavi ışık döner? Neden?",
  tomorrow: "Yapraktan gelen ışığı ölçen bir sensörün önüne önce yeşil, sonra kırmızı filtre koyduk. Beyaz ışıkta hangi filtreyle daha güçlü sinyal alırız? Neden?",
};
export type Task = keyof typeof prompts;
export type Phase = "lesson" | Task | "repair" | "result";
export type State = {
  phase: Phase;
  started?: boolean;
  draft: string;
  answers: Partial<Record<Task, { text: string; correct: boolean }>>;
  focus?: Focus;
  completedAt?: number;
};
export const initial: State = { phase: "lesson", draft: "", answers: {} };
export const delay = 24 * 60 * 60 * 1000;

export function currentPhase(state: State, now: number): Phase {
  return state.phase === "result" && state.completedAt != null && !state.answers.tomorrow &&
    now >= state.completedAt + delay ? "tomorrow" : state.phase;
}

// Yalnız örneğin üç sorusu için dar kapsamlı geri bildirim. Anlaşılamayan yanıtı yanlış diye kaydetme.
export function assess(task: Task, text: string): Focus | "correct" | "unclear" {
  const t = text.toLocaleLowerCase("tr").replace(/[^\p{L}]+/gu, " ").trim();
  const color = task === "retry" ? "mavi" : "kırmızı";
  const absorbs = /soğur(?:ur|ulur|duğu|ulduğu|arak|ma|an|ul)|em(?:er|ilir|diği)/u.test(t);
  const less = /(?:^| )(?:az|azı|zayıf|azalır|düşük)(?: |$)/u.test(t);
  const returns = /yansı|geri dön|ulaş|göz|geri gel/u.test(t);
  if (/bilmiyorum|değil|ama |fakat |olabilir|sanıyorum|soğurma[zdy]|soğurulma|yansıma[zdy]|yansıtma[zdy]/u.test(t)) return "unclear";
  if (task === "tomorrow") {
    if (/kırmızı (filtre\w* )?(daha |en )?(güçlü|yüksek|fazla)/u.test(t)) return "reflect";
    if (/yeşil.*(?:soğurulur|zayıf|düşük|az yansı)|kırmızı.*(?:fazla|çok) yansı/u.test(t)) return "unclear";
    const green = /yeşil(?:le|de)? (?:filtre[\p{L}]* )?(?:daha |en )?(?:güçlü|yüksek|fazla)/u.test(t);
    return green && /yeşil.*(?:çok|fazla|büyük).*yansı/u.test(t) ? "correct" : "unclear";
  }
  if (/(?:az|azı|azını) (?:soğur|em)|(?:fazla|tamamı|çoğu|çok) (?:ışık )?(?:yansı|geri dön|göze)/u.test(t)) return "absorb";
  if (/yansıtır/u.test(t) && !less && t.includes(color)) return "absorb";
  if (!t.includes(color) || /soğurmaz|soğurulmaz|değil/u.test(t)) return "unclear";
  if (absorbs && less && returns) return "correct";
  if (absorbs) return "reflect";
  if (less || returns) return "absorb";
  return "unclear";
}

export function submit(state: State, task: Task, now: number): State {
  if (task !== currentPhase(state, now) || state.answers[task]) return state;
  const verdict = assess(task, state.draft);
  if (verdict === "unclear") return state;
  const correct = verdict === "correct";
  const answers = { ...state.answers, [task]: { text: state.draft.trim(), correct } };
  if (!correct && task === "apply") return { phase: "repair", focus: verdict, answers, draft: "" };
  return { phase: "result", completedAt: state.completedAt ?? now, answers, draft: "",
    focus: correct ? undefined : verdict };
}

// Yazılı ve sesli öğretmenin okuduğu ortak sözleşme. Kayıt örneğe özgü, canlı hesaba aktarılmaz.
export function tutorSignals(state: State): Pick<TutorContextSignals, "openMistakes"> {
  const task = state.answers.tomorrow ? "tomorrow" : state.answers.retry ? "retry" : "apply";
  return { openMistakes: state.focus ? [{
    topicLabel: identity.topicLabel, question: prompts[task], wrongCount: 1,
    wrongAnswer: state.answers[task]?.text ?? null,
  }] : [] };
}
