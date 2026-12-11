import { layoutBoard } from "@/lib/board/layout";
import type { BoardModel } from "@/lib/board/model";
import {
  BOARD_NOTEBOOK_SYSTEM,
  boardRepairPrompt,
  boardSystemPrompt,
  boardUserPrompt,
  type BoardPromptInput,
} from "@/lib/board/prompt";
import { parseBoardScript, type BoardScript } from "@/lib/board/script";
import { boardText } from "@/lib/board/text";

/**
 * Tahta senaryosunun yazımı (11 Aralık 2026). Motor kabuğunun (`runWithTeacherModel`) içinde çalışır: kredi bir kez
 * ayrılır, öğrenci profili isteme eklenir. Akış:
 *
 *   1. Yazar senaryoyu yazar → şema (`parseBoardScript`) → yerleşim doğrulayıcısı (`layoutBoard`).
 *   2. Ağır sorun varsa (konuşma, çizim ya da soru yok; adımların çoğu yerleşemedi) bir kez sorunları söyleyerek
 *      BAŞTAN üretilir.
 *   3. Yine bozuksa düz anlatıma (Canlı Defter) düşülür: senaryonun konuşmaları varsa onlardan, yoksa tek kısa
 *      anlatım çağrısıyla.
 *
 * Saf değil (model çağırır) ama sunucuya bağlı değil: `ask` dışarıdan verilir; testte sahte yazarla koşar.
 */

export type BoardAsk = (system: string, user: string) => Promise<unknown | null>;

export type BoardResult =
  | { mode: "board"; model: BoardModel; attempts: number; repaired: string[] }
  | { mode: "notebook"; title: string; text: string; attempts: number; reason: string[] };

export type BoardWorkOutcome =
  | { ok: true; result: BoardResult; log: Record<string, unknown> }
  | { ok: false; reasons: string[]; log?: Record<string, unknown> };

/** Belgede olmayan şema sayfasına gönderen `figure` adımı düşer (öğrencinin olmayan belgesi gösterilmez). */
function onlyAllowedFigures(script: BoardScript, allowed: ReadonlySet<string>): { script: BoardScript; dropped: number } {
  let dropped = 0;
  const steps = script.steps.filter((step) => {
    if (step.type !== "figure") return true;
    const ok = Boolean(step.documentId && allowed.has(`${step.documentId}:${step.page}`));
    if (!ok) dropped += 1;
    return ok;
  });
  return { script: { ...script, steps }, dropped };
}

function notebookFrom(script: BoardScript | null): string {
  if (!script) return "";
  const says = script.steps.flatMap((step) => (step.type === "say" ? [boardText(step.text)] : []));
  const summary = script.summary.map((line) => `- ${boardText(line)}`);
  const body = says.join("\n\n");
  return [body, summary.length ? summary.join("\n") : ""].filter(Boolean).join("\n\n").trim();
}

export async function authorBoard(ask: BoardAsk, input: BoardPromptInput & { allowedFigures?: ReadonlySet<string> }): Promise<BoardWorkOutcome> {
  const system = boardSystemPrompt(input);
  const allowed = input.allowedFigures ?? new Set<string>();
  let best: BoardScript | null = null;
  let problems: string[] = [];
  const log: Record<string, unknown> = {};

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const raw = await ask(system, attempt === 1 ? boardUserPrompt(input) : boardRepairPrompt(input, problems));
    const parsed = parseBoardScript(raw, input.question);
    if (!parsed.script) {
      problems = parsed.problems.length ? parsed.problems : ["Senaryo okunamadı."];
      log[`attempt${attempt}`] = { parsed: false, problems: problems.slice(0, 3) };
      continue;
    }
    const filtered = onlyAllowedFigures(parsed.script, allowed);
    best = filtered.script;
    const layout = layoutBoard(filtered.script);
    log[`attempt${attempt}`] = {
      steps: filtered.script.steps.length,
      dropped: parsed.dropped + filtered.dropped,
      severe: layout.severe.slice(0, 3),
      repaired: layout.repaired.length,
    };
    if (!layout.severe.length) {
      return { ok: true, result: { mode: "board", model: layout.model, attempts: attempt, repaired: layout.repaired }, log };
    }
    problems = [...layout.severe, ...parsed.problems, ...layout.repaired.slice(0, 3)];
  }

  // Düz anlatım (Canlı Defter): önce bozuk senaryonun kendi konuşmaları; yoksa tek kısa anlatım çağrısı.
  let text = notebookFrom(best);
  if (text.length < 80) {
    const raw = (await ask(BOARD_NOTEBOOK_SYSTEM, boardUserPrompt(input))) as { text?: unknown } | null;
    text = typeof raw?.text === "string" ? raw.text.trim() : "";
  }
  if (!text) return { ok: false, reasons: problems.length ? problems : ["board_unavailable"], log };
  return {
    ok: true,
    result: { mode: "notebook", title: best?.title ?? input.question.slice(0, 60), text: text.slice(0, 4000), attempts: 2, reason: problems.slice(0, 4) },
    log: { ...log, fallback: "notebook" },
  };
}
