import { createHash } from "node:crypto";

/** Bankada doğrulanan özgün sıra da önemlidir. Şıklar yalnız sunum sırasında dengelenir. */
export function poolChoiceDigest(item: {
  stem: string;
  choices: readonly unknown[];
  answer: number;
  explanation: string;
}): string {
  return createHash("sha256")
    .update(JSON.stringify(["pool-choice-v1", item.stem, item.choices, item.answer, item.explanation]))
    .digest("hex");
}
