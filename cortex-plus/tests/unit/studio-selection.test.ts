import { describe, expect, it } from "vitest";
import { studioChoices, studioScreen, type StudioScreenId } from "@/lib/studio-screen";

const selected = [
  "ACAAAAAAAA", "CAACACCCCB", "AAACAAACCB", "BAAAAAACCB", "CABBCAACAC",
  "AACAACCCBC", "ACACAAAAAA", "ABACBACBAC", "CCACCAACCC", "CCCCCCACCC",
  "CCAAAAAACC", "AAAACCCCAA", "CACCCCCACA", "CACBAAACBA", "CACCCCAAAC",
].join("");

describe("CortexPlus Studio II", () => {
  it("uses all 150 choices in the supplied order, including alternate views in the same route", () => {
    expect(Object.keys(studioChoices)).toHaveLength(150);
    for (let i = 1; i <= 150; i++) {
      expect(studioScreen(i as StudioScreenId)).toEqual({
        "data-cp-screen": i,
        "data-cp-design": selected[i - 1],
      });
    }
  });
});
