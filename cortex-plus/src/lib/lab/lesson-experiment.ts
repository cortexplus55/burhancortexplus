export const experiments = {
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
  if (/net kuvvet|newton.{0,16}ikinci|kuvvet.{0,16}ivme/u.test(text) || /^F(?:_\{net\})?=m[×·*]?a$/u.test(formula.replace(/[\s$]/gu, ""))) return "force";
  if (/kütle derişimi|çözelti.{0,14}derişim|derişim.{0,12}hacim/u.test(text) && !/mol|yüzde/u.test(text)) return "solution";
  if (/hücre/u.test(text) && /yüzey.{0,10}hacim/u.test(text)) return "cell";
  return null;
}
export function observe(kind: Experiment, value: number) {
  const exp = experiments[kind];
  if (!Number.isInteger(value) || value < 1 || value > exp.max) throw new RangeError("deney aralığı");
  const result = exp.numerator / value;
  const fmt = (n: number) => n.toLocaleString("tr", {maximumFractionDigits: 2});
  const label = (n:number) => fmt(n) + " " + exp.unitOut;
  const before = exp.numerator / exp.base;
  return {
    before, result, label: label(result), ratio: result / exp.numerator,
    summary: exp.constant + ". " + exp.variable + " " + exp.base + " → " + value + " " + exp.unit +
      ". " + exp.result + " " + label(before) + " → " + label(result) + ".",
  };
}
