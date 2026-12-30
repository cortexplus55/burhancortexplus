import type { Practice } from "./contract";

// Keep the same subject/role pairs for a newly read page and for an already
// authored lesson. Never infer a topic from a file name, lesson id or user text.
export const lightAnswers = {
  alternatives: [["enerji verir", "enerji kaynağıdır", "gereken enerjiyi sağlar", "enerjisini sağlar",
    "ışık enerji sağlar", "güneş ışığı enerji sağlar", "enerjiyi güneş ışığı veriyor",
    "enerjiyi ışık sağlar", "bitki enerjisini ışıktan alıyor", "şeker üretmek için enerji veriyor", "fotosentez için enerji sağlar"]],
  misconceptions: [
    ...["su", "karbondioksit"].flatMap((material, index) => [
      material + " enerji sağlar", material + " enerji verir", material + " enerji kaynağıdır",
      "enerjiyi " + material + " verir", "enerjiyi " + material + " sağlar",
    ].map(phrase => ({ phrase, point: index + 1 }))),
    { phrase: "su sağlar", point: 0 }, { phrase: "ışık su sağlar", point: 0 },
    { phrase: "şekere dönüşür", point: 3 }, { phrase: "ışık şekere dönüşür", point: 3 },
    { phrase: "şekere dönüşüyor", point: 3 }, { phrase: "ışık şekere dönüşüyor", point: 3 }],
};

export const oven = "Bir fırında un malzemedir. Fırını çalıştıran elektrik ise enerji verir. Bitkide su ve karbondioksit malzeme, ışık enerji kaynağıdır.";
const leads = [
  "",
  "Su besinin yapımına katılır. Enerjiyi ışık verir. ",
  "Karbondioksit besinin yapımına katılır. Enerji ışıktan gelir. ",
  "Işık şekerin yapımına enerji verir. Şekerin maddesi su ve karbondioksitten gelir. ",
];
export const lightFeedback = leads.map(lead => lead + oven);
export const lightRetry = leads.map(lead => lead +
  "Bir oyuncak arabayı güneş paneliyle çalıştırdığını düşün. Işık arabaya güç verir ama tekerleğin parçası olmaz. Bitki de ışığın enerjisini kullanarak su ve karbondioksitten besin üretir.");

// A previous one-criterion rubric can be supplemented only if its explanation
// and its own teaching notes establish both sides of the contrast. The authored
// order, contract hash, repair indices and any existing grades stay untouched.
export function lightContext(p: Practice, item: Practice["apply"]) {
  const { check } = item;
  if (!p.general || check.type !== "explain" || check.expectedPoints?.length !== 1 ||
      check.expectedPoints[0] !== "enerji sağlar") return false;
  const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr").replace(/\s+/gu, " ").trim();
  const question = fold(check.prompt).split(/[.!] +/u).at(-1) ?? "";
  if (!/^(?:fotosentezde (?:ışığın|lambanın)|(?:ışığın|lambanın) fotosentezdeki) (?:görevi nedir|rolünü (?:tek cümleyle )?açıkla)[?.]?$/u.test(question)) return false;
  const role = /^(?:ışık|lambanın ışığı|güneş ışığı),? fotosentez için (?:enerji (?:verir|sağlar)|gereken enerjiyi (?:verir|sağlar))\.?$/u;
  const materials = /^(?:su ve karbondioksit|karbondioksit ve su) (?:ham ?maddedir|malzemedir)\. ışık (?:ise )?(?:bu maddelerden besin üretmek için )?(?:gereken enerjiyi|enerji) (?:sağlar|verir)\.?$/u;
  return role.test(fold(check.explanation)) && p.repairs.some(r => materials.test(fold(r.text)));
}
