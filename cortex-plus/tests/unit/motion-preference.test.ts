import { expect, it } from "vitest";
import { reduceEffects } from "@/components/settings/motion-preference";
it("hafif efektler donanım ipuçlarıyla seçilir ve tercih cihazda kalır", () => {
  expect(reduceEffects("auto",{})).toBe(false);
  expect(reduceEffects("auto",{processors:0})).toBe(false);
  expect(reduceEffects("auto",{processors:2})).toBe(true);
  expect(reduceEffects("auto",{memory:2})).toBe(true);
  expect(reduceEffects("auto",{saveData:true})).toBe(true);
  expect(reduceEffects("light",{processors:8})).toBe(true);
  expect(reduceEffects("full",{processors:2})).toBe(false);
  expect(reduceEffects("full",{reduce:true})).toBe(true);
});
