import { createHash } from "node:crypto";
import { nearDuplicate } from "@/lib/learning/item-dedup";
import { needsClarification } from "@/lib/learning/response-evidence";

// A single authored sheet, never inferred from a title or from the surrounding pages.
// Labels and their order survive PDF text extraction even when line breaks disappear.
const fields = ["Konu", "Anlatım", "Çözümlü örnek", "Çözüm",
  ...[1, 2, 3].flatMap(i => ["Soru " + i, "Cevap", "Gerekçe"])];
const separator = new RegExp("(?:^| )(" + [...new Set(fields)].join("|") + ") *: *", "gu");
const question = (s: string) => s.length >= 12 && s.length <= 400 && /^[^?]+\?$/u.test(s);
const statement = (s: string) => s.length >= 20 && s.length <= 500 && /\p{L}/u.test(s) && /^[^?]+\.$/u.test(s);

function task(prompt: string, key: string, explanation: string) {
  const answer = key.replace(/\.$/u, "").trim();
  if (!question(prompt) || !statement(explanation) || !answer || needsClarification(answer)) return;
  if (/^[+-]?\d{1,12}(?:[.,]\d{1,8})?(?: ?(?:%|°?\p{L}{1,8}(?:\/\p{L}{1,4})?))?$/u.test(answer)) {
    return { check: { type: "numerical" as const, prompt, answer, explanation } };
  }
  if (answer.length < 2 || answer.length > 160 || !/^\p{L}[\p{L}\p{M} ’'-]+$/u.test(answer)) return;
  return { check: { type: "explain" as const, prompt, expectedPoints: [answer], explanation } };
}

/** Structural validation only. The keys and reasoning are supplied by the source, not generated. */
export function fromStudySheet(source: string) {
  if (source.length > 6000 || /[\f\p{Cf}\[\]{}<>|`]/u.test(source)) return;
  const text = source.normalize("NFC").replace(/\s+/gu, " ").trim();
  const parts = text.split(separator);
  if (parts[0] || parts.length !== 2 * fields.length + 1 || fields.some((f, i) => parts[2 * i + 1] !== f)) return;
  const values = fields.map((_, i) => parts[2 * i + 2].trim());
  if (values.some(v => !v || /[:\p{Cc}]/u.test(v))) return;
  const [concept, intro, problem, solution] = values;
  if (concept.length < 3 || concept.length > 80 || !/^\p{L}[\p{L}\p{M}\p{N} ’'()-]+$/u.test(concept)) return;
  if (!statement(intro) || !question(problem) || !statement(solution) || intro === solution) return;
  const prompts = [problem, values[4], values[7], values[10]];
  if (prompts.some((p, i) => prompts.slice(0, i).some(other => nearDuplicate(p, other)))) return;
  const entries = [4, 7, 10];
  const pairs = entries.map(i => values.slice(i + 1, i + 3).join(" ").toLocaleLowerCase("tr"));
  if (new Set(pairs).size !== entries.length) return;
  const [apply, retry, transfer] = entries.map(i => task(values[i], values[i + 1], values[i + 2]));
  if (!apply || !retry || !transfer) return;
  const conceptId = "sheet-" + createHash("sha256").update(text).digest("hex");
  // The three existing methods all have subject-specific introductions. Leave selection neutral.
  return {
    method: undefined, conceptId, concept, teacherBoard: false, intro, problem, solution,
    board: { title: concept, steps: [{ type: "say", text: intro }, { type: "write", text: concept }] },
    // Help revisits the solved example. Each attempted question has its own feedback.
    repairs: [solution, apply.check.explanation, retry.check.explanation, transfer.check.explanation].map(text => ({ text })),
    apply: { ...apply, repairIndex: 1 }, retry: { ...retry, repairIndex: 2 }, transfer: { ...transfer, repairIndex: 3 },
  };
}
