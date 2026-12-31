import { createHash } from "node:crypto";
import { nearDuplicate, normalizeItemText } from "@/lib/learning/item-dedup";
import type { MockExamBlueprint } from "./types";

function stem(text: string): string {
  return text.normalize("NFKC").replace(/^\s*(?:soru\s*)?\d{1,3}\s*[).:\-–](?!\d)\s*/iu, "").trim();
}

/** Tüm belgeyi plana kopyalamadan, yazara örnek verilmeyen kökleri de denetle. */
export function pastStemKey(text: string): string {
  return createHash("sha256").update(normalizeItemText(stem(text)).slice(0, 300)).digest("base64url");
}

export function originalForPlan(plan?: MockExamBlueprint | null): (item: { text: string }) => boolean {
  const past = plan?.pastStyle;
  if (!past) return () => true;
  const examples = past.questions.map(item => item.text);
  const keys = new Set(past.stemKeys ?? []);
  // Eski planlarda yalnız kısa örnekler saklanıyordu.
  return ({ text }: { text: string }) => {
    if (keys.has(pastStemKey(text))) return false;
    const current = stem(text);
    return !examples.some(example => nearDuplicate(current, example, 0.85));
  };
}
