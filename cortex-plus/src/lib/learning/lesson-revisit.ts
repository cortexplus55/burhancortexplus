import type { GradeCheckResult } from "./lesson-play";
import type { PublicLessonBlock, PublicLessonV3 } from "./lesson-play-v3";
import { screenConcept } from "./lesson-v3";
import { stripInlineSourceLine } from "./lesson-source";
import { READY_SCORE } from "./topic-state";
import { splitTargetTime } from "./option-text";
import { activePathNode } from "./path-step-access";

// Yalnız bu denemedeki ölçülmüş adımlar. Öğrencinin metni, şıkkı, tekrar sorusu ve
// cevap anahtarı burada tutulmaz. Bu kayıt puana ve bitirme isteğine girmez.
export type RevisitMark = { uncertain?: boolean; prompt: string; reason: string; status: "review" | "partial" | "recovered" | "correct" };
export type RevisitMarks = Record<string, RevisitMark>;
export type RevisitItem = RevisitMark & {
  sectionIndex?: number;
  title: string;
  text: string;
  example?: Extract<PublicLessonBlock, { type: "example" }>["example"];
};

export function markRevisit(
  marks: RevisitMarks,
  index: number,
  prompt: string,
  grade: GradeCheckResult,
  retry: boolean,
): RevisitMarks {
  if (index < 0 || !prompt || grade.unmeasured) return marks;
  const old = marks[index];
  if (retry && !old) return marks;
  // Tekrar sorusu farklı olabilir. Onun açıklamasını ilk soruya yapıştırma.
  const status = grade.half ? "partial" : !grade.correct ? "review" : retry ? "recovered" : "correct";
  const reason = grade.whyRight?.trim() || grade.corrected?.trim() || grade.explanation?.trim() || "";
  return { ...marks, [index]: retry ? { ...old, status } : { prompt, status, reason } };
}

const order = { review: 0, partial: 1, recovered: 2, correct: 3 } as const;

/** Yalnız açılmış anlatım ve örnek. Bir sonraki ekranı veya başka bir kaynağı tarama. */
export function lessonRevisit(lesson: PublicLessonV3, marks: RevisitMarks): RevisitItem[] {
  const items: RevisitItem[] = [];
  lesson.screens.forEach((screen, index) => {
    const mark = marks[index];
    const check = screen.blocks.find(b => b.type === "check");
    if (!mark || check?.type !== "check" || typeof mark.status !== "string" || !Object.prototype.hasOwnProperty.call(order, mark.status) ||
        typeof mark.reason !== "string" || mark.prompt !== check.check.prompt) return;
    const title = screenConcept(screen);
    let text = "";
    let example: RevisitItem["example"];
    for (let i = index; i >= 0 && !(text && example); i--) {
      const part = lesson.screens[i];
      if (screenConcept(part) !== title || part.source?.file !== screen.source?.file ||
          part.source?.page !== screen.source?.page) break;
      for (const block of part.blocks) {
        // Daha önceki bir "önce dene" ekranında atlanmış kontrolün arkasını gösterme.
        if (block.type === "check" && i !== index && marks[i]?.prompt !== block.check.prompt) break;
        if (!text && block.type === "text") text = stripInlineSourceLine(block.text).body.trim();
        if (!example && block.type === "example" && block.example.prompt && block.example.solution) {
          example = block.example;
        }
      }
    }
    if (text || example || mark.reason) {
      items.push({
        title, sectionIndex: index, status: mark.status, prompt: splitTargetTime(mark.prompt).prompt,
        ...(mark.uncertain === true && mark.status === "correct" ? { uncertain: true } : {}),
        reason: mark.reason, text, example,
      });
    }
  });
  return items.sort((a, b) => order[a.status] - order[b.status]);
}

type PathItem = {
  id: string; kind: string; status: string; sortOrder: number; planLocked?: boolean;
  sessionMeta?: { topicId?: string } | null;
};

/** Bitişten sonra yenilenen yolun yalnız açık ve etkin dersini tanı.
 * Aradaki testi veya kilidi atlatacak bir adres üretme. */
export function readyLessonAfter(nodes: readonly PathItem[], currentId: string): string | null {
  const current = nodes.find(node => node.id === currentId);
  if (current?.kind !== "lesson" || current.status !== "done") return null;
  const next = activePathNode(nodes);
  return next?.kind === "lesson" && next.status === "ready" && !next.planLocked &&
    next.sortOrder > current.sortOrder ? next.id : null;
}

/**
 * Sıradaki açık adım bir ölçümse ve aynı konuda ölçülmüş son etkinlik
 * düşük kaldıysa önce kayıtlı anlatıma dönüş öner. Sıralama ve kilitler
 * değişmez. Son etkinliğin yüzdesini konu hâkimiyeti gibi yorumlama.
 */
export function suggestSavedLesson(
  nodes: readonly PathItem[],
  next: PathItem,
  last: { nodeId: string; pct: number | null } | null,
): string | null {
  const topic = next.sessionMeta?.topicId?.trim();
  if (!last || last.pct == null || !Number.isFinite(last.pct) || last.pct < 0 || last.pct >= READY_SCORE ||
      !topic || next.planLocked || !["quiz", "focused", "true_false", "gaps", "final_check"].includes(next.kind)) return null;
  const measured = nodes.find(n => n.id === last.nodeId);
  if (!measured || measured.status !== "done" || measured.planLocked || measured.sortOrder >= next.sortOrder ||
      measured.sessionMeta?.topicId !== topic) return null;
  let match: PathItem | null = null;
  for (const node of nodes) {
    if (node.kind !== "lesson" || node.status !== "done" || node.planLocked ||
        node.sessionMeta?.topicId !== topic || node.sortOrder > measured.sortOrder) continue;
    if (!match || match.sortOrder < node.sortOrder) match = node;
  }
  return match?.id ?? null;
}
