import { expect, it } from "vitest";
import { finalRetries, spacedRetry } from "@/lib/learning/flashcard-round";
import { examReviewInterval } from "@/lib/learning/node-card-reviews";

it("yanlış kartı iki farklı kartın ardından bir kere gösterir ve ana yanıtı korur", () => {
  const answers = { 0: 1, 1: 3, 2: 5, 3: 1, 4: 1 };
  expect([0,1,2,3,4].map(i => spacedRetry(answers,i,5))).toEqual([null,null,0,null,null]);
  expect(finalRetries(answers,5)).toEqual([3,4]);
  expect(finalRetries(answers,1)).toEqual([0]);
  expect(answers[0]).toBe(1);
});

it("son tekrar gününü İstanbul gününe göre sınırlar", () => {
  const now = new Date("2026-12-26T22:00:00Z");
  expect(examReviewInterval(now, 14, "2026-12-30")).toBe(2);
  expect(examReviewInterval(now, 1, "2026-12-30")).toBe(1);
  expect(examReviewInterval(now, 14, "2026-12-28")).toBe(0);
  expect(examReviewInterval(now, 14, "2026-12-26")).toBe(14);
});
