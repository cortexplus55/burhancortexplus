import { describe, expect, it } from "vitest";
import { renderMarkdownToHtml } from "@/lib/markdown";

describe("markdown sanitization", () => {
  it("escapes script tags instead of rendering them", () => {
    const html = renderMarkdownToHtml('<script>alert("xss")</script>');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("strips inline event handlers", () => {
    const html = renderMarkdownToHtml('<img src="x" onerror="alert(1)">');
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("keeps allowed inline formatting", () => {
    const html = renderMarkdownToHtml("**kalın** ve `kod`");
    expect(html).toContain("<strong>kalın</strong>");
    expect(html).toContain("<code");
  });

  it("renders server citation links as same-origin anchors", () => {
    const html = renderMarkdownToHtml(
      "Cevap.\n\nKaynaklar:\n- [belge.pdf · s.3](/dokumanlar/abc?page=3#belge-onizleme)",
    );
    expect(html).toContain('<a href="/dokumanlar/abc?page=3#belge-onizleme"');
    expect(html).toContain("belge.pdf · s.3</a>");
    expect(html).toContain("<ul");
    // 1 Aralık 2026: "Kaynaklar:" ayracı düz paragraf değil, yapısal rozet.
    expect(html).toContain('<span class="cx-source-badge" data-kind="sources">Kaynaklar</span>');
  });

  it("never links to external or scheme URLs", () => {
    for (const href of ["https://evil.example", "//evil.example/x", "javascript:alert(1)", "mailto:a@b.c"]) {
      const html = renderMarkdownToHtml(`[tıkla](${href})`);
      expect(html).not.toContain("<a ");
    }
  });

  it("renders ordered lists for numbered steps", () => {
    const html = renderMarkdownToHtml("1. ilk adım\n2. ikinci adım");
    expect(html).toContain("<ol");
    expect(html).toContain("<li>ilk adım</li>");
  });

  it("öğretmenin karşılaştırma tablosunu çizer; hücreler escape edilir", () => {
    const answer =
      "Karışması anlaşılır.\n| | Kast | Taksir |\n|---|---|---|\n| Temel ölçüt | **Bilerek** ve istenerek | Öngörülmeden <script>x</script> |\n\nHangisine yönelirsin?";
    const html = renderMarkdownToHtml(answer);
    expect(html).toContain('<table class="cp-md-table">');
    expect(html).toContain("<th>Kast</th>");
    expect(html).toContain("<td><strong>Bilerek</strong> ve istenerek</td>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("<p>Karışması anlaşılır.</p>");
    expect(html).toContain("<p>Hangisine yönelirsin?</p>");
    expect(html).not.toContain("|---|");
    // Ayırıcı satırı olmayan çizgili metin tablo sayılmaz.
    expect(renderMarkdownToHtml("| tek satır |")).not.toContain("<table");
  });

  it("ayrışmış numaralı adımları yapışık metinden listeye çevirir", () => {
    const html = renderMarkdownToHtml(
      "Belirlenmesi için:1. Mol sayısını hesaplayın.2. Katsayıya bölün.3. Küçük oranı seçin. Sonra sor.",
    );
    expect(html).toContain("<ol");
    expect(html).toContain("<li>Mol sayısını hesaplayın.</li>");
    expect(html).toContain("<li>Katsayıya bölün.</li>");
    expect(html).toContain("<li>Küçük oranı seçin.</li>");
    expect(html).toContain("<p>Sonra sor.</p>");
    expect(html).not.toContain("için:1.");
  });

  it("blok formülü ve uyarı cümlesini renkli karta sarar", () => {
    expect(renderMarkdownToHtml("$$a = \\frac{\\Delta v}{t}$$")).toContain('class="cp-md-formula"');
    expect(renderMarkdownToHtml("Dikkat: paydayı sıfırlama.")).toContain('class="cp-md-warn"');
  });
});
