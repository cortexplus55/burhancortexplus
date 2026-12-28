export const experiments = {
  quadratic: {
    title: "Kare fonksiyonu", variable: "x", unit: "", base: 2, max: 6, constant: "Örnek · x pozitif",
    result: "f(x)", unitOut: "", formula: "f(x) = x²", numerator: 36,
    reason: "Pozitif x iki katına çıkınca karesi dört katına çıkar.",
  },
  // https://www.webvision.pitt.edu/book/part-viii-psychophysics-of-vision/psychophysics-of-vision/
  light: {
    title: "Noktasal kaynak", variable: "Uzaklık", unit: "m", base: 1, max: 6, constant: "Noktasal kaynak 36 cd · Dik ışın",
    result: "Aydınlanma", unitOut: "lx", formula: "E = I / d²", numerator: 36,
    reason: "Işık yüzeye dik geliyor. Uzaklık iki katına çıkınca aydınlanma dörtte bire iner.",
  },
  // https://openstax.org/books/physics/pages/19-key-equations
  circuit: {
    title: "Ohm yasası", variable: "Direnç", unit: "Ω", base: 2, max: 6, constant: "Sabit gerilim 12 V",
    result: "Akım", unitOut: "A", formula: "I = V / R", numerator: 12,
    reason: "Tek bir omik dirençte uçlar arası gerilim sabitken direnç arttıkça akım azalır.",
  },
  force: {
    title: "Kuvvet ve ivme", variable: "Kütle", unit: "kg", base: 2, max: 6, constant: "Net kuvvet 12 N",
    result: "İvme", unitOut: "m/s²", formula: "a = F / m", numerator: 12,
    reason: "Net kuvvet sabitken kütle arttıkça ivme azalır.",
  },
  solution: {
    title: "Çözelti derişimi", variable: "Çözelti hacmi", unit: "L", base: 1, max: 5, constant: "Çözünmüş şeker 12 g",
    result: "Derişim", unitOut: "g/L", formula: "c = m / V", numerator: 12,
    reason: "Şeker miktarı sabitken toplam hacim arttıkça litre başına daha az şeker düşer.",
  },
  cell: {
    title: "Küp biçimli hücre modeli", variable: "Kenar", unit: "µm", base: 1, max: 6, constant: "6 eş kare yüz",
    result: "Yüzey / hacim", unitOut: "µm⁻¹", formula: "6a² / a³ = 6 / a", numerator: 6,
    reason: "Kenar iki katına çıkınca yüzey dört, hacim sekiz katına çıkar. Oran yarıya düşer.",
  },
} as const;
export type Experiment = keyof typeof experiments;
export function experimentFor(question: string, title: string, formula: string): Experiment | null {
  const text = (question + " " + title).toLocaleLowerCase("tr");
  if (/cevabı (?:verme|söyleme)|ipucu|ben çözeyim/u.test(text)) return null;
  const intro = question.toLocaleLowerCase("tr").trim().replace(/^(?:bilge|hocam)[ ,]+/u,"")
    .replace(/[.!?… ]+$/u,"");
  // A general introduction may show an example. Specific requests such as
  // cell division and magnetism must never silently pick those examples.
  if (/^(?:bana )?kuvveti (?:anlat|göster|öğret)$/u.test(intro)) return "force";
  if (/^(?:bana )?hücreyi (?:anlat|göster|öğret)$/u.test(intro)) return "cell";
  if (/noktasal (?:ışık )?kayna|aydınlanma.{0,15}(?:şiddeti|uzaklık)|ışık.{0,20}ters kare/u.test(text) &&
    !/eğik|yansıma|kırılma/u.test(text)) return "light";
  if (/ohm (?:kanun|yasa)|(?:gerilim|akım).{0,15}direnç|direnç.{0,15}(?:gerilim|akım)/u.test(text) &&
    !/seri|paralel|alternatif/u.test(text)) return "circuit";
  if (/net kuvvet|newton.{0,16}ikinci|kuvvet.{0,16}ivme/u.test(text) || /^F(?:_\{net\})?=m[×·*]?a$/u.test(formula.replace(/[\s$]/gu, ""))) return "force";
  if (/kütle derişimi|çözelti.{0,14}derişim|derişim.{0,12}hacim/u.test(text) && !/mol|yüzde/u.test(text)) return "solution";
  if (/hücre/u.test(text) && /yüzey.{0,10}hacim/u.test(text)) return "cell";
  const math = (text + " " + formula).replace(/[\s$]/gu,"").toLowerCase();
  if (/^(?:f\(x\)|y)=x(?:²|\^2|\^\{2\})$/u.test(formula.replace(/[\s$]/gu,"")) ||
      (!/[=<>]|sinüs|kosinüs|tersfonksiyon|birleşke|bileşke|doğrusal|üstel|logaritm|programlama|kod/u.test(math) &&
       /kare fonksiyonu|fonksiyon(?:u|lar[ı]?)? (?:nedir|anlat|göster|deneyi|örnek|çalış)/u.test(text))) return "quadratic";
  return null;
}
export function observe(kind: Experiment, value: number) {
  const exp = experiments[kind];
  if (!Number.isInteger(value) || value < 1 || value > exp.max) throw new RangeError("deney aralığı");
  const calculate = (x:number) => kind === "quadratic" ? x*x : exp.numerator / (kind === "light" ? x*x : x);
  const result = calculate(value);
  const fmt = (n: number) => n.toLocaleString("tr", {maximumFractionDigits: 2});
  const label = (n:number) => (fmt(n) + " " + exp.unitOut).trim();
  const before = calculate(exp.base);
  return {
    before, result, label: label(result), ratio: result / exp.numerator,
    summary: exp.constant + ". " + exp.variable + " " + exp.base + " → " + value + (exp.unit ? " " + exp.unit : "") +
      ". " + exp.result + " " + label(before) + " → " + label(result) + ".",
  };
}
