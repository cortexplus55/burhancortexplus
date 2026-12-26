import { sanitizeBoardCard } from "./board-cards";
import { voiceFocus, correctLessonTerm } from "./voice-topic";
import { readBoardCommand } from "./board-command";

type Turn = { role: "assistant" | "user"; content: string; local?: boolean; isError?: boolean };
type Note = { question: string; answer: string; steps: string[]; revisit: boolean };

// Read the same Markdown made by boardCardMarkdown. No new copy of student data, network call or credit.
export function lessonNotebook(turns: readonly Turn[]) {
  const notes: Note[] = [];
  let pending = "";
  const history: { role: "user"; text: string }[] = [];
  let focus = voiceFocus("", history);
  for (const turn of turns) {
    if (turn.local || turn.isError) continue;
    const content = turn.content.trim();
    if (!content) continue;
    if (turn.role === "user") {
      if (readBoardCommand(content) || /^(?:dur|bekle|devam et|teşekkürler|tamam)[.! ]*$/iu.test(content)) { pending = ""; continue; }
      pending = correctLessonTerm(content);
      if (/anlamadım|anlayamadım|nereden geldi|takıldım/iu.test(pending)) {
        const last = notes.at(-1);
        if (last) last.revisit = true;
      }
      focus = voiceFocus(pending, history);
      history.push({ role: "user", text: pending });
      if (history.length > 4) history.shift();
      continue;
    }
    if (!pending) continue;
    const steps: string[] = [];
    const paragraphs = content.split(/\n{2,}/u);
    const body: string[] = [];
    for (let i = 0; i < paragraphs.length; i++) {
      const paragraph = paragraphs[i]!.trim();
      const concept = /^==([^=]+)==: (.+)$/u.exec(paragraph);
      if (concept) {
        if (!focus.conflicts(paragraph)) steps.push("**" + concept[1] + "** · " + concept[2]);
        continue;
      }
      const title = /^\*\*([^*]+)\*\*$/u.exec(paragraph)?.[1];
      const value = paragraphs[i + 1];
      if (title && value && /^(?:\$\$|- )/u.test(value)) {
        i++;
        if (focus.conflicts(title + " " + value)) continue;
        const card = sanitizeBoardCard({ title, kind: value.startsWith("$") ? "formula" : "summary", body: value });
        if (card) steps.push("**" + card.title + "**\n" + card.body);
        continue;
      }
      body.push(paragraph);
    }
    const answer = body.join(" ").trim();
    if (answer || steps.length) notes.push({ question: pending, answer, steps, revisit: false });
    pending = "";
  }
  return notes;
}
