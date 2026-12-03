// @vitest-environment jsdom
/**
 * Sohbet ve "Eğitmene Sor" Markdown bütünlüğü (1 Aralık 2026, ürün sahibi: "h4 gibi başlık seviyeleri ya da sistem
 * etiket satırları desteklenmediği için ham '#' ekrana sızıyor"). Kök neden: çizici başlığı yalnız bloğun başında ve
 * "# " boşluğuyla tanıyor, onu da `<p>` basıyordu; paragrafın içindeki, boşluksuz ve cümleye yapışık başlık ham kalıyordu.
 * Kaynak ayracı ("Belgeden", "Genel bilgiden — kaynak gösterilmez") Markdown başlığı olarak üretiliyordu.
 *
 * Tema karşıtlığı (aynı gün): bağlantı rengi temadan; tarayıcının varsayılan bağlantı rengi (#0000ee) hiçbir yüzeyde.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { headingOf, plainMarkdownHeadings, renderMarkdownWith, separateHeadingLines, sourceLabelOf } = await import(
  "@/lib/markdown-core"
);
const { renderMarkdownToHtml } = await import("@/lib/markdown");
const { formatSourceSections, DOC_HEADING, GENERAL_HEADING } = await import("@/lib/ai/source-sections");
const { plainTutorText } = await import("@/lib/learning/tutor-reply");
const { GENERAL_NOTE_TEXT, cleanV3Reply, v3PlainText } = await import("@/lib/teacher/v3-reply");
const { TutorReplyView } = await import("@/components/chat/tutor-reply-view");
const { TeacherV3Reply } = await import("@/components/chat/teacher-v3/teacher-v3-reply");
const { ExamNodeCoach } = await import("@/components/parity/exam-node-coach");
const { SourceBadge } = await import("@/components/chat/source-badge");
const { renderToStaticMarkup } = await import("react-dom/server");

afterEach(() => cleanup());

const html = (text: string) => renderMarkdownWith(text, (tex) => tex);
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
/** Ekrandaki metin satır başında ya da cümleye yapışık başlık işareti taşıyor mu. */
const leaksHash = (text: string) => /(^|\n)\s*#|[^#\s]#{2,}|[.!?:]\s*#\s/.test(text);

describe("başlık seviyeleri (h1–h6)", () => {
  it("blok başında her seviye gerçek başlık; ham '#' kalmaz", () => {
    for (let level = 1; level <= 6; level += 1) {
      const out = html(`${"#".repeat(level)} Konu başlığı`);
      expect(out).toMatch(new RegExp(`^<h${level} class="cp-md-h [^"]*font-semibold">Konu başlığı</h${level}>$`));
      expect(out).not.toContain("#");
    }
    // Görsel ölçek aynı: 1 büyük, 2 orta, 3+ gövdeyle aynı.
    expect(html("# A")).toContain("text-lg");
    expect(html("## A")).toContain("text-base");
    expect(html("#### A")).toContain("text-sm");
  });

  it("paragrafın ortasındaki başlık satırı kendi bloğuna iner", () => {
    for (let level = 1; level <= 6; level += 1) {
      const out = html(`Giriş cümlesi.\n${"#".repeat(level)} Ara başlık\nDevam cümlesi.`);
      expect(out).toBe(
        `<p>Giriş cümlesi.</p><h${level} class="cp-md-h ${level === 1 ? "text-lg" : level === 2 ? "text-base" : "text-sm"} font-semibold">Ara başlık</h${level}><p>Devam cümlesi.</p>`,
      );
    }
  });

  it("boşluksuz başlık (####Başlık) ve kapanış dizisi", () => {
    expect(html("####Başlık")).toContain("<h4");
    expect(html("####Başlık")).toContain(">Başlık</h4>");
    expect(html("##Özet")).toContain(">Özet</h2>");
    expect(html("## Başlık ##")).toContain(">Başlık</h2>");
    expect(html("####### Fazla")).toContain(">Fazla</h6>");
    // Büyük harfle başlayan çok kelimeli tek "#" başlıktır.
    expect(html("#Ders Özeti")).toContain(">Ders Özeti</h1>");
  });

  it("cümleye yapışık başlık ayrılır", () => {
    const glued = html("Konu burada bitiyor.#### Özet\nKısa tekrar.");
    expect(glued).toBe('<p>Konu burada bitiyor.</p><h4 class="cp-md-h text-sm font-semibold">Özet</h4><p>Kısa tekrar.</p>');
    expect(html("Ara not ### Adım 1")).toContain(">Adım 1</h3>");
    expect(html("Ara not.## 2. Adım")).toContain(">2. Adım</h2>");
    expect(html("Bitti.# Yeni Bölüm")).toContain(">Yeni Bölüm</h1>");
    for (const sample of ["Konu bitti.#### Özet", "Ara not ### Adım 1", "Bitti.# Yeni Bölüm"]) {
      expect(leaksHash(html(sample).replace(/<[^>]+>/g, "\n"))).toBe(false);
    }
  });

  it("yalnız işaretten oluşan satır ve satır sonunda kalan dizi çizilmez", () => {
    expect(html("####")).toBe("");
    expect(html("Metin.\n###\nDevam.")).toBe("<p>Metin.<br />Devam.</p>");
    expect(html("Akış yarıda ##")).toBe("<p>Akış yarıda</p>");
  });

  it("'#' başlık olmayan yerde dokunulmaz", () => {
    expect(html("C# ile programlama yapıyoruz.")).toBe("<p>C# ile programlama yapıyoruz.</p>");
    expect(html("#3 numaralı soruya bak.")).toBe("<p>#3 numaralı soruya bak.</p>");
    expect(html("Bugün #motivasyon günü.")).toBe("<p>Bugün #motivasyon günü.</p>");
    expect(html("#etiket")).toBe("<p>#etiket</p>");
    expect(html("#Motivasyon")).toBe("<p>#Motivasyon</p>");
    expect(html("Soru #2 ve C# birlikte.")).toBe("<p>Soru #2 ve C# birlikte.</p>");
    // Kod bloğu, satır içi kod, formül ve bağlantı korunur.
    const code = html("```\n## yorum satırı\nx = 1 ## not\n```");
    expect(code).toContain("## yorum satırı");
    expect(code).not.toContain("<h2");
    expect(html("Bunu `a ## b` diye yaz.")).toContain("a ## b</code>");
    expect(html("Formül $a ##b$ böyle.")).not.toContain("<h2");
    expect(html("[Kaynak](/dokumanlar/x?page=3#belge-onizleme) burada.")).toContain('href="/dokumanlar/x?page=3#belge-onizleme"');
    expect(headingOf("#3 numaralı")).toBeNull();
    expect(headingOf("C# dili")).toBeNull();
  });

  it("başlık içindeki biçim ve formül çizilir; alıntı kutusunun içindeki başlık da başlık", () => {
    expect(html("### **Kalın** başlık")).toContain("<strong>Kalın</strong> başlık</h3>");
    const callout = html("> 📌 Sınav ipucu: Önce şunu bil.\n> ### Alt başlık\n> Sonra bunu.");
    expect(callout).toContain('<aside class="cp-callout cp-callout--exam"');
    expect(callout).toContain(">Alt başlık</h3>");
    expect(callout).not.toMatch(/>\s*###/);
  });

  it("sunucu çizicisi (KaTeX'li) aynı çekirdek", () => {
    expect(renderMarkdownToHtml("Not.#### Özet")).toContain(">Özet</h4>");
  });
});

describe("kaynak ayracı satırı: başlık değil, yapısal rozet", () => {
  const badge = (kind: string, label: string) =>
    `<p class="cx-source-line"><span class="cx-source-badge" data-kind="${kind}">${label}</span></p>`;

  it("her yazımda rozet", () => {
    expect(html("#### Belgeden")).toBe(badge("document", "Belgeden"));
    expect(html("**Belgeden:**")).toBe(badge("document", "Belgeden"));
    expect(html("Belgeden:")).toBe(badge("document", "Belgeden"));
    expect(html("#### Genel bilgiden — kaynak gösterilmez")).toBe(badge("general", "Genel bilgiden — kaynak gösterilmez"));
    expect(html("**Genel bilgiden:**")).toBe(badge("general", "Genel bilgiden — kaynak gösterilmez"));
    expect(html("Materyal dışı:")).toBe(badge("general", "Materyal dışı"));
    expect(html("Kaynaklar:")).toBe(badge("sources", "Kaynaklar"));
  });

  it("cümleye yapışık ve satır içi ayraç ayrılır; metin paragraf olarak kalır", () => {
    expect(html("Belgede bu yok.#### Genel bilgiden\nOsmoz suyun geçişidir.")).toBe(
      `<p>Belgede bu yok.</p>${badge("general", "Genel bilgiden — kaynak gösterilmez")}<p>Osmoz suyun geçişidir.</p>`,
    );
    expect(html("Belgeden: Hücre zarı seçici geçirgendir.")).toBe(
      `${badge("document", "Belgeden")}<p>Hücre zarı seçici geçirgendir.</p>`,
    );
    expect(html("**Genel bilgiden:** **Osmoz** önemlidir.")).toBe(
      `${badge("general", "Genel bilgiden — kaynak gösterilmez")}<p><strong>Osmoz</strong> önemlidir.</p>`,
    );
  });

  it("Kaynaklar listesi rozet + liste; bağlantı tema rengini taşır", () => {
    const out = html("Cevap.\nKaynaklar:\n- [belge.pdf · s.3](/dokumanlar/abc?page=3#belge-onizleme)");
    expect(out).toContain(badge("sources", "Kaynaklar"));
    expect(out).toContain('<a href="/dokumanlar/abc?page=3#belge-onizleme" class="cp-md-link');
    expect(out).toContain("<ul");
  });

  it("cümlenin başındaki aynı kelime ayraç değil", () => {
    expect(sourceLabelOf("Belgeden alınan bilgi şu.")).toBeNull();
    expect(sourceLabelOf("Kaynaklar arasında fark var.")).toBeNull();
    expect(sourceLabelOf("Kaynaklar")).toBeNull();
    expect(html("Belgeden alınan bilgi şu.")).toBe("<p>Belgeden alınan bilgi şu.</p>");
  });

  it("hazırlık sohbetinin ayraçları artık başlık değil; dönüşüm aynı kalır", () => {
    expect(DOC_HEADING).not.toContain("#");
    expect(GENERAL_HEADING).not.toContain("#");
    const out = formatSourceSections("Belgede bu sayı geçmiyor.#### Genel bilgiden — kaynak gösterilmez\nFisher denklemi MV = PY'dir.");
    expect(out).toContain(`\n\n${GENERAL_HEADING}\n\n`);
    expect(out).not.toContain("#");
    expect(formatSourceSections(out)).toBe(out);
  });

  it("React bileşeni çiziciyle aynı biçimi basar", () => {
    expect(renderToStaticMarkup(<SourceBadge kind="document" label="Belgeden" />)).toBe(badge("document", "Belgeden"));
  });
});

describe("sohbet yüzeyleri", () => {
  const ANSWER = [
    "Belgeden: Hücre zarı seçici geçirgendir [1].",
    "### Neden önemli",
    "Madde alışverişini düzenler.#### Genel bilgiden — kaynak gösterilmez",
    "Osmoz suyun yarı geçirgen zardan geçişidir.",
    "",
    "Kaynaklar:",
    "- [1] [not.pdf · s.2](/dokumanlar/d1?page=2#belge-onizleme)",
  ].join("\n");

  it("hazırlık sohbeti (TutorReplyView): başlık rolü, rozetler, ham '#' yok", () => {
    const { container } = render(<TutorReplyView content={ANSWER} />);
    expect(screen.getByRole("heading", { level: 3, name: "Neden önemli" })).toBeTruthy();
    expect(container.querySelector('.cx-source-badge[data-kind="document"]')?.textContent).toBe("Belgeden");
    expect(container.querySelector('.cx-source-badge[data-kind="general"]')?.textContent).toBe(GENERAL_HEADING);
    expect(container.querySelector('.cx-source-badge[data-kind="sources"]')?.textContent).toBe("Kaynaklar");
    expect(screen.queryByRole("heading", { name: /Belgeden|Genel bilgiden/ })).toBeNull();
    expect(leaksHash(container.textContent ?? "")).toBe(false);
    expect(container.querySelector("a.cp-md-link")?.getAttribute("href")).toBe("/dokumanlar/d1?page=2#belge-onizleme");
  });

  it("hazırlık sohbetinin 'Materyal dışı' rozeti de aynı bileşen", () => {
    const { container } = render(<TutorReplyView content={"Bu, belgede yok.#### Materyal dışı\n\nKısa not."} />);
    const chip = container.querySelector(".cx-source-badge");
    expect(chip?.getAttribute("data-kind")).toBe("general");
    expect(chip?.textContent).toBe("Materyal dışı");
    expect(container.querySelector(".cp-tutor-badge")).toBeNull();
    expect(leaksHash(container.textContent ?? "")).toBe(false);
  });

  it("Eğitmene Sor: başlıklar ve ayraçlar aynı çizicide", () => {
    const { container } = render(
      <ExamNodeCoach
        prepId="11111111-1111-4111-8111-111111111111"
        nodeId="22222222-2222-4222-8222-222222222222"
        itemText="Soru 1"
        returnPath="/"
        questionIndex={0}
        onMessagesChange={() => undefined}
        messages={[
          { role: "user", content: "Anlat", q: 0 },
          {
            role: "assistant",
            content: "Önce kavramı hatırla.### Adım 1\nTanımı yaz.\n####Adım 2\nÖrnek kur.\n**Genel bilgiden:** Bu kural her yerde geçerli.",
            q: 0,
          },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Adım 1" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 4, name: "Adım 2" })).toBeTruthy();
    expect(container.querySelector('.cx-source-badge[data-kind="general"]')?.textContent).toBe(GENERAL_HEADING);
    expect(leaksHash(container.textContent ?? "")).toBe(false);
  });

  it("öğretmen v3: yapışık genel bilgi etiketi soluk satıra döner, başlıklar gerçek başlık", () => {
    const content = "Fotosentez ışıkla başlar [1].#### Genel bilgiden — kaynak gösterilmez\nBitkiler glikoz üretir.\n\n## Özet\nIşık enerjisi kimyasal enerjiye döner.";
    const clean = cleanV3Reply(content);
    expect(clean.body).not.toContain("Genel bilgiden");
    const { container } = render(<TeacherV3Reply content={content} streaming={false} animate={false} interactiveCheck={false} />);
    const note = container.querySelector(".cx-v3-general");
    expect(note?.textContent).toBe(GENERAL_NOTE_TEXT);
    expect(note?.querySelector('.cx-source-badge[data-tone="quiet"][data-kind="general"]')).toBeTruthy();
    expect(note?.hasAttribute("data-v3-static")).toBe(true);
    expect(screen.getByRole("heading", { level: 2, name: "Özet" })).toBeTruthy();
    expect(container.textContent).not.toContain("Genel bilgiden");
    expect(leaksHash(container.textContent ?? "")).toBe(false);
  });
});

describe("kopyala ve sesli okuma (düz metin)", () => {
  it("başlık işareti düşer, başlığın metni ve 'C#', '#3' kalır", () => {
    const plain = plainTutorText("#### Giriş\nKonu bitti.## Özet\nC# ve #3 numaralı soru.\n####Son");
    expect(plain).toContain("Giriş");
    expect(plain).toContain("Özet");
    expect(plain).toContain("Son");
    expect(plain).toContain("C# ve #3 numaralı soru.");
    expect(plain).not.toMatch(/##/);
    expect(plain).not.toMatch(/(^|\n)#/);
  });

  it("ayraç düz metinde cümlesiyle kalır; v3 düz metni bölüm etiketi taşımaz", () => {
    expect(plainMarkdownHeadings("Belgeden: Hücre zarı.")).toBe("Belgeden: Hücre zarı.");
    expect(plainTutorText("#### Belgeden\n\nHücre zarı.")).toBe("Belgeden\n\nHücre zarı.");
    const v3 = v3PlainText("Işık [1].#### Genel bilgiden — kaynak gösterilmez\nGlikoz.\n### Özet\nEnerji.");
    expect(v3).not.toContain("#");
    expect(v3).not.toContain("Genel bilgiden");
    expect(v3).toContain("Özet");
  });

  it("başlık ayırma kod bloğunun içine girmez", () => {
    expect(separateHeadingLines("```\n## kod\n```")).toBe("```\n## kod\n```");
    expect(plainMarkdownHeadings("```\n## kod\n```")).toBe("```\n## kod\n```");
  });
});

describe("tema karşıtlığı: tarayıcının varsayılan bağlantı rengi hiçbir yüzeyde", () => {
  it("genel bekçi: her bağlantı temadan renk alır (ziyaret edilmiş dahil), içerik bağlantısı marka belirtecinden", () => {
    const globals = read("src/app/globals.css");
    const base = globals.slice(globals.indexOf("@layer base"), globals.indexOf("\n}\n", globals.indexOf("@layer base")));
    expect(base).toMatch(/:where\(a, a:visited\)\s*\{\s*color:\s*inherit;\s*\}/);
    expect(globals).toMatch(/\.cp-md-link\s*\{\s*color:\s*var\(--cx-text-brand\);\s*\}/);
    // Belirteç iki temada tanımlı.
    const tokens = read("src/styles/tokens.css");
    const light = tokens.slice(tokens.indexOf(":root {"), tokens.indexOf("\n}", tokens.indexOf(":root {")));
    const dark = tokens.slice(tokens.indexOf("\n.dark {"), tokens.indexOf("\n}", tokens.indexOf("\n.dark {")));
    expect(light).toMatch(/--cx-text-brand:\s*#[0-9a-f]{6};/i);
    expect(dark).toMatch(/--cx-text-brand:\s*#[0-9a-f]{6};/i);
  });

  it("Markdown'ın bastığı her bağlantı tema sınıfını taşır", () => {
    const out = html("Bak: [not](/dokumanlar/x). Liste:\n- [a](/b)\n\n> 📌 Sınav ipucu: [c](/d)");
    const anchors = out.match(/<a [^>]*>/g) ?? [];
    expect(anchors.length).toBe(3);
    for (const anchor of anchors) expect(anchor).toContain('class="cp-md-link');
  });

  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path, out);
      else out.push(path);
    }
    return out;
  }

  it("stil dosyaları bağlantıyı tarayıcı rengine geri döndürmez", () => {
    const css = walk(join(process.cwd(), "src")).filter((path) => path.endsWith(".css"));
    for (const path of css) {
      // Açıklama satırları sayılmaz (kural, adını anarak yazılmış olabilir).
      const text = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(text, path).not.toMatch(/#0000ee|#551a8b|\b(?:Visited|Link)Text\b|-webkit-link/i);
      expect(text, path).not.toMatch(/color:\s*(?:revert|initial)\b/i);
      expect(text, path).not.toMatch(/\ball:\s*(?:revert|unset|initial)\b/i);
    }
  });
});
