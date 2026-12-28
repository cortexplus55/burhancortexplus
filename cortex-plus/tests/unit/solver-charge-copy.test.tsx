import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SolverHero } from "@/components/learning/solver-hero";
import { creditLabel } from "@/lib/credits/config";
import { questionSolveCredits } from "@/lib/solve/multi-question";

describe("K045 · Çöz başlığı", () => {
  it("ücretsiz hesapta çözücüyle aynı soru tutarını gösterir", () => {
    const html = renderToStaticMarkup(<SolverHero freeAccount />);
    expect(html).toContain("Soru başına " + creditLabel(questionSolveCredits()));
    expect(html).not.toMatch(/ücretsiz:|ayda \d+ fotoğraf/iu);
  });
  it("ücretli hesapta eski kota rozetini eklemez", () => {
    expect(renderToStaticMarkup(<SolverHero freeAccount={false} />)).not.toContain("cp-solver-hero-quota");
  });
});
