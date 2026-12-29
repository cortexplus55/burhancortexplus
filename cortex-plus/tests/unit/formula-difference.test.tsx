import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FormulaDifference, formulaPair } from "@/components/chat/formula-difference";

describe("formül ayrımı", () => {
  it("yalnız işaret farkını iki tarafta vurgular, genel bilgiyi doğrulanmış göstermez", () => {
    const value = "**Belgeden:** $X = a − b$\n\nGenel bilgiden:\nX = a+b";
    const html = renderToStaticMarkup(<FormulaDifference content={value} />);
    expect(html).toMatch(/>\+<\/mark>/);
    expect(html).toMatch(/>-<\/mark>/);
    expect(html).toContain("doğrulayamadım");
    expect(html).toContain("Genel bilgide");
  });
  it.each(["X=a-b\nX=a+b", "Belgeden: X=a-b\nGenel bilgiden: X=a − b", "Belgeden: Y=a-b\nGenel bilgiden: X=a+b", "Belgeden: X=1\nGenel bilgiden: X=<script>", "Belgeden: X=1\nBelgeden: X=2\nGenel bilgiden: X=3"])("belirsiz veya aynı ifadeyi karşılaştırmaz", value => {
    expect(formulaPair(value)).toBeNull();
  });
});
