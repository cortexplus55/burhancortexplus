import { describe, expect, it } from "vitest";
import { bareMathSegments, hasBareMath } from "@/lib/text/bare-math";
import { texToReadableHtml, texToReadableText } from "@/lib/text/tex-readable";
import { hasMath, plainMath, splitMath } from "@/lib/learning/math-split";
import { renderMath } from "@/lib/learning/math-text";
import { academicPlainText, academicSegments } from "@/lib/learning/academic-text";
import { renderMarkdownToHtml } from "@/lib/markdown";

/**
 * Ortak matematik / alt simge katmanı (1 Aralık 2026). Örnekler fizik, kimya, matematik ve iktisattan; hiçbir ders
 * sözcüğü üretim koduna yazılmadı. Olumlu örnekler formüle yükselir, olumsuzlar (yazılım adı, adres, kod, vurgu,
 * boşluk doldurma, sayı ayracı) düz metin kalır.
 */

const math = (text: string) =>
  bareMathSegments(text)
    .filter((piece) => piece.type === "math")
    .map((piece) => piece.value);

const untouched = (text: string) => {
  const pieces = bareMathSegments(text);
  expect(pieces.every((piece) => piece.type === "text")).toBe(true);
  expect(pieces.map((piece) => piece.value).join("")).toBe(text);
};

/** Parçalar `$…$` ile sarılınca anlam aynı: metin kaybolmaz, yalnız formül işaretlenir. */
const rejoined = (text: string) =>
  bareMathSegments(text)
    .map((piece) => (piece.type === "math" ? `«${piece.value}»` : piece.value))
    .join("");

describe("bareMathSegments: sınırlayıcısız formül yükselir", () => {
  it("fizik: indisli büyüklükler", () => {
    expect(math("F_1 ve F_2 kuvvetleri")).toEqual(["F_{1}", "F_{2}"]);
    expect(math("İlk hız v_0 = 12 m/s")).toEqual(["v_{0}"]);
    expect(math("Basınç P_{atm} değerindedir.")).toEqual(["P_{\\text{atm}}"]);
    expect(math("Hız v_{max} olur")).toEqual(["v_{\\text{max}}"]);
    expect(math("ivme m/s^2 birimindedir")).toEqual(["m/s^{2}"]);
  });

  it("kimya: element formülü dik yazı, iyon yükü", () => {
    expect(math("Su (H_2O) ve karbondioksit (CO_2)")).toEqual(["\\mathrm{H_2O}", "\\mathrm{CO_2}"]);
    expect(math("H_2SO_4 çözeltisi")).toEqual(["\\mathrm{H_2SO_4}"]);
    expect(math("Ca(OH)_2 bazı")).toEqual(["\\mathrm{Ca(OH)_2}"]);
    expect(math("Ca^{2+} ve SO_4^{2-} iyonları")).toEqual(["\\mathrm{Ca^{2+}}", "\\mathrm{SO_4^{2-}}"]);
    expect(math("Na^+ iyonu")).toEqual(["\\mathrm{Na^+}"]);
  });

  it("matematik: üs, dizi, parantez, işlem zinciri", () => {
    expect(math("x^2+y^2=r^2 çemberdir")).toEqual(["x^{2}+y^{2}=r^{2}"]);
    expect(math("a_{n+1} = a_n + d")).toEqual(["a_{n+1}", "a_{n}"]);
    expect(math("(a+b)^2 açılımı")).toEqual(["(a+b)^{2}"]);
    expect(math("10^{-3} katsayısı")).toEqual(["10^{-3}"]);
    expect(math("e^x türevi")).toEqual(["e^{x}"]);
    expect(math("log_2 8 = 3")).toEqual(["\\log _{2}"]);
  });

  it("iktisat: indisli değişkenler ve kesir", () => {
    expect(math("Talep Q_d ile arz Q_s eşitlenir.")).toEqual(["Q_{d}", "Q_{s}"]);
    expect(math("Esneklik \\frac{\\Delta Q}{\\Delta P} oranıdır")).toEqual(["\\frac{\\Delta Q}{\\Delta P}"]);
  });

  it("Türkçe ek, noktalama ve vurgu formülün dışında kalır", () => {
    expect(rejoined("F_1'in yönü")).toBe("«F_{1}»'in yönü");
    expect(rejoined("Sonuç x^2.")).toBe("Sonuç «x^{2}».");
    expect(rejoined("**F_1** kuvveti")).toBe("**«F_{1}»** kuvveti");
    expect(rejoined("(v_0)")).toBe("(«v_{0}»)");
    expect(rejoined("hız=v_0+at")).toBe("hız=«v_{0}»+at");
  });

  it("çıplak TeX komutu formül olur; bilinmeyen komut ancak süslü ayraçla", () => {
    expect(math("\\Delta x değişimi")).toEqual(["\\Delta"]);
    expect(math("v=\\sqrt{2gh} bulunur")).toEqual(["v=\\sqrt{2gh}"]);
    expect(math("\\frac{a + b}{c} ifadesi")).toEqual(["\\frac{a + b}{c}"]);
    expect(math("\\ce{H2O} molekülü")).toEqual(["\\ce{H2O}"]);
  });
});

describe("bareMathSegments: olumsuz örnekler dokunulmaz", () => {
  it("yazılım adları ve snake_case", () => {
    untouched("file_name ve created_at alanları");
    untouched("my_var değişkeni");
    untouched("max_value sınırı");
    untouched("__init__ yöntemi");
    untouched("snake_case yazımı");
  });

  it("adres, e-posta, kod ve Windows yolu", () => {
    untouched("Kaynak: https://ornek.com/ders_1?x=a_b");
    untouched("Bize ogrenci_1@okul.edu.tr adresinden yaz");
    untouched("Kodda `x_1 = 5` yazılır");
    untouched("```\nmax_val = x_1 ** 2\n```");
    untouched("Dosya C:\\Users\\ali\\not_1.pdf konumunda");
  });

  it("vurgu, boşluk doldurma, sayı ayracı ve gülen yüz", () => {
    untouched("Bu _önemli_ bir nokta");
    untouched("Boşluğu doldur: x = ____");
    untouched("Nüfus 5_000 kişidir");
    untouched("Harika ^_^ oldu");
    untouched("C++ ^ işleci");
    untouched("Satır sonu \\n karakteri");
  });

  it("yükseltilecek bir şey yoksa metin tek parça", () => {
    expect(bareMathSegments("Düz Türkçe cümle.")).toEqual([{ type: "text", value: "Düz Türkçe cümle." }]);
    expect(hasBareMath("Düz Türkçe cümle.")).toBe(false);
    expect(hasBareMath("x^2 değeri")).toBe(true);
  });
});

describe("splitMath ve hasMath", () => {
  it("sınırlayıcılı formül eskisi gibi, aradaki düz metindeki çıplak formül de ayrılır", () => {
    const segments = splitMath("$E = mc^2$ ve F_1 kuvveti");
    expect(segments.filter((segment) => segment.type === "math").map((segment) => segment.value)).toEqual([
      "E = mc^2",
      "F_{1}",
    ]);
  });

  it("kod dersinde yükseltme kapatılabilir", () => {
    expect(splitMath("x_1 = 5", { promote: false })).toEqual([{ type: "text", value: "x_1 = 5" }]);
  });

  it("hasMath çıplak formülü görür", () => {
    expect(hasMath("H_2O")).toBe(true);
    expect(hasMath("düz metin")).toBe(false);
  });
});

describe("okunur yedek: çizilemeyen TeX ham basılmaz", () => {
  const raw = /[\\_^{}]/;
  const textOf = (html: string) => html.replace(/<[^>]+>/g, "");

  it("Unicode'a çevrilebilen formül", () => {
    expect(texToReadableText("F_1")).toBe("F₁");
    expect(texToReadableText("x^{2}+y^{2}")).toBe("x²+y²");
    expect(texToReadableText("\\mathrm{H_2O}")).toBe("H₂O");
    expect(texToReadableText("\\frac{a}{b}")).toBe("a/b");
  });

  it("bozuk TeX ve bilinmeyen komut", () => {
    for (const tex of ["\\frac{", "P_{atm", "\\foo{x}^{q}", "\\sqrt", "x^'", "\\begin{matrix}a&b\\end{matrix}"]) {
      const html = texToReadableHtml(tex);
      expect(textOf(html)).not.toMatch(raw);
    }
    expect(texToReadableText("P_{b}")).toBe("P(b)");
  });

  it("renderMath hatada okunur yedeğe düşer, çökmez", () => {
    const html = renderMath("\\frac{a", false);
    expect(html).toContain("cp-math-fallback");
    expect(textOf(html)).not.toMatch(raw);
    expect(renderMath("x^2", false)).toContain("katex");
  });

  it("plainMath ham TeX değil", () => {
    expect(textOf(plainMath("v_{0}"))).toBe("v₀");
  });
});

describe("akademik hat", () => {
  it("öğrenci süzgeci, değişken adı ve yükseltme tek sırada", () => {
    const segments = academicSegments("Kuvvet F_1 ve basınç P_{atm}, su H_2O");
    const text = segments.map((segment) => (segment.type === "math" ? "" : segment.value)).join("");
    expect(text).not.toContain("_");
    expect(segments.some((segment) => segment.type === "math")).toBe(true);
  });

  it("programlama dersinde tanımlayıcı aynen kalır", () => {
    const segments = academicSegments("x_1 değişkeni", "Python programlama");
    expect(segments).toEqual([{ type: "text", value: "x_1 değişkeni" }]);
  });

  it("düz metin hâli: data-label ve aria için", () => {
    expect(academicPlainText("Kuvvet (F_1)")).toBe("Kuvvet (F₁)");
    expect(academicPlainText("**Su** H_2O")).toBe("Su H₂O");
    expect(academicPlainText("Alan x^2")).toBe("Alan x²");
  });
});

describe("sohbet markdown da aynı katmandan geçer", () => {
  it("çıplak alt simge KaTeX olur, ham _ kalmaz", () => {
    const html = renderMarkdownToHtml("Kuvvet F_1 ile su H_2O.");
    expect(html).toContain("katex");
    expect(html.replace(/<[^>]+>/g, "")).not.toMatch(/F_1|H_2O/);
  });

  it("kod parçası ve adres dokunulmaz", () => {
    const html = renderMarkdownToHtml("Bak: `my_var` ve https://ornek.com/a_b");
    expect(html).not.toContain("katex");
    expect(html).toContain("my_var");
  });
});
