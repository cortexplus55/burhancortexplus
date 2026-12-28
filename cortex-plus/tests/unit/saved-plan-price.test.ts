import { expect, it, vi } from "vitest";
import { savedPlanPrice } from "@/lib/learning/saved-plan-price";

const rule = vi.hoisted(() => ({ exempt: false, free: false, tariff: "v1", single: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/billing/free-preview", () => ({ billingExempt: async () => rule.exempt }));
vi.mock("@/lib/credits/free-plan", () => ({ firstTopicFree: async () => rule.free }));
vi.mock("@/lib/credits/tariff", () => ({ creditTariff: async () => rule.tariff }));
vi.mock("@/lib/content-pool/serve", () => ({
  poolSliceForTopic: () => rule.single ? { codes: new Set(["one"]), units: [{}] } : null,
}));

it("K011 · üretim ve havuz tarifesini okur, ücretsiz açılış kesin değilse fiyat vermez", async () => {
  const input = { userId: "u", prepId: "p", topicId: "t", topicLabel: "Isı", preferences: {} };
  const service = {} as Parameters<typeof savedPlanPrice>[0];
  expect(await savedPlanPrice(service, input)).toBe(5);
  rule.tariff = "v2";
  expect(await savedPlanPrice(service, input)).toBe(6);
  rule.free = true;
  expect(await savedPlanPrice(service, input)).toBe(0);
  rule.single = true;
  expect(await savedPlanPrice(service, input)).toBeNull();
  rule.exempt = true;
  expect(await savedPlanPrice(service, input)).toBe(0);
  expect(await savedPlanPrice(service, { ...input, topicId: "" })).toBeNull();
});
