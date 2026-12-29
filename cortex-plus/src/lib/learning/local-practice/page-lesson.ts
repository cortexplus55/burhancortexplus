import "server-only";
import { fromStudySheet } from "./generic-page";
import { extractText } from "@/lib/documents/extract-text";
import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import { teacherLessonPipeline } from "@/lib/learning/teacher-lesson-run";

// Local, conservative writer for narrowly verified notes. It has no client, key, billing or OCR.
// The facts must occur together on the selected page. Never look up a lesson by filename.
function numberTask(prompt: string, answer: number, explanation: string) {
  return { check: { type: "numerical", prompt, answer: String(answer), explanation } };
}
function board(title: string, text: string, line: string) {
  return { title, steps: [{ type: "say", text }, { type: "write", text: line }] };
}
function ratios(text: string) {
  const fact = text.match(/İlk düzenekte ([1-9]\d{0,2}) birim giriş başına ([1-9]\d{0,2}) birim sonuç var\. Giriş ikiye katlandığında aynı oran korunursa sonuç ne olur\?/u);
  const key = text.match(/Sabit oran altında (\d+) birim giriş, (\d+) birim sonuç verir\./u);
  const intro = text.match(/Oran, iki çokluğun [^.]{12,120}\. [^.]{12,200}\./u)?.[0];
  if (!fact || !key || !intro || text.split("İlk düzenekte").length !== 2 || text.split("Sabit oran altında").length !== 2) return;
  const x = Number(fact[1]), y = Number(fact[2]);
  if (Number(key[1]) !== x * 2 || Number(key[2]) !== y * 2 || x === y) return;
  const solution = "İki eş grup düşün. Her grupta " + y + " sonuç varsa " + (2*x) + " girişte toplam " + y + " + " + y + " = " + (2*y) + " sonuç olur.";
  const repair = "Bu kez katsayıyı bulalım. Yeni girişi ilk girişe böl. Örnekte " + (2*x) + " ÷ " + x + " = 2. Sonucu da aynı sayıyla çarp. " + y + " × 2 = " + (2*y) + ".";
  return {
    method: "scale" as const, conceptId: "direct-proportion", concept: "Sabit oran", teacherBoard: true,
    intro, problem: fact[0], solution,
    board: board("İki eş grup", solution, x + " → " + y + "   |   " + (2*x) + " → " + (2*y)),
    repairs: [{ text: repair, board: board("Katsayı", repair, "Yeni giriş ÷ eski giriş → katsayı") }],
    apply: numberTask(x + " ölçü meyveye " + y + " ölçü su katılıyor. Aynı tat için " + (3*x) + " ölçü meyveye kaç ölçü su gerekir?", 3*y, "Tarifte her iki miktar da üç katına çıkar."),
    retry: numberTask("Aynı fiyatla " + x + " kaleme " + y + " TL ödendi. " + (4*x) + " kalem kaç TL tutar?", 4*y, "Kalem sayısı dört katına çıktığı için tutar da dört katına çıkar."),
    transfer: numberTask("Sabit hızla çalışan bir yazıcı " + (5*x) + " dakikada " + (5*y) + " sayfa basıyor. " + (7*y) + " sayfayı kaç dakikada basar?", 7*x, "Bir sayfanın süresini bul. Bu süreyi istenen sayfa sayısıyla çarp."),
  };
}

// A worked example can also be derived from an explicit definition and
// balanced equation on the same page. Use only the verified sentence as
// source copy. Neither a chapter heading nor the formula alone is enough.
function energyFromEquation(text: string) {
  const definitions = [...text.matchAll(/(?:^| )(Fotosentez,? (?:klorofil taşıyan canlıların|bitkilerin) (?:ışık|güneş) enerjisini kullanarak (?:inorganik maddelerden|su ve karbondioksitten) (?:organik besin|glikoz) (?:ürettiği|oluşturduğu) (?:olaydır|süreçtir)\.)/gu)];
  if (definitions.length !== 1) return;
  const claim = definitions[0][1];
  // Accept equivalent typography, but never infer missing terms, products
  // or the direction of a reaction from a table, graph or nearby page.
  const formula = /(?:^|\s)6\s*CO2\s*\+\s*6\s*H2O\s*(?:→|->)\s*\(ışık(?:, klorofil)?\)\s*(?:→|->)\s*C6H12O6\s*\+\s*6\s*O2(?=\s|[.]|$)/u;
  const normalized = text.normalize("NFKC");
  const equation = formula.exec(normalized);
  if (!equation || /(?:→|->)/u.test(normalized.replace(equation[0], ""))) return;
  const gap = equation.index - (normalized.indexOf(claim) + claim.length);
  if (gap < 0 || gap > 300) return;
  const conflicting = /yanlış|hatalı|çeldirici|kullanmaz|kullanılma[zy]|sağlamaz|enerji vermez|enerji kaynağı değildir|şekere dönüşür/u;
  if (conflicting.test(text.toLocaleLowerCase("tr"))) return;
  return {
    intro: claim,
    problem: "Denklemde karbondioksit ve su solda, ışık ise okların arasında. Işığı neden malzemelerin yanına yazmıyoruz?",
    solution: "Önce okun solundaki maddeleri ayır. Su ve karbondioksit glikoz yapımında kullanılır. Işık bu dönüşüm için enerji sağlar.",
  };
}

function energy(text: string) {
  const note = text.match(/Bitki, ışığın taşıdığı enerjiyi fotosentezde kullanır\. Işık, şekerin yapıldığı maddelerden biri değildir\. Bitki suyu ve karbondioksiti kullanarak şeker üretir\./u)?.[0];
  const example = text.match(/Çözümlü örnek (Bir bitkiye su vermek tek başına yeterli değildir\.) (Bitki uzun süre karanlıkta kalırsa [^.]{20,125}\. Su malzemedir; ışık enerji sağlar\.)/u);
  const evidence = note && example
    ? { intro: note, problem: example[1] + " Neden?", solution: example[2] }
    : energyFromEquation(text);
  if (!evidence) return;
  const { intro, problem, solution } = evidence;
  const task = (prompt: string) => ({
    check: { type: "explain", prompt, expectedPoints: ["enerji sağlar"], explanation: intro },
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
  });
  const repair = "Bir fırında un malzemedir. Fırını çalıştıran elektrik ise enerji verir. Bitkide su ve karbondioksit malzeme, ışık enerji kaynağıdır.";
  return {
    method: "contrast" as const, conceptId: "light-as-energy", concept: "Işık ve fotosentez", teacherBoard: false,
    intro, problem, solution,
    board: { title: "Işık ne sağlar?", steps: [
      { type: "say", text: "Şekerin yapımında su ve karbondioksit kullanılır." },
      { type: "write", text: "Malzeme • Su ve karbondioksit" },
      { type: "say", text: "Işık ise fotosentez için enerji verir." },
      { type: "write", text: "Enerji • Işık" },
    ] },
    repairs: ["", "Su besinin yapımına katılır. Enerjiyi ışık verir. ",
      "Karbondioksit besinin yapımına katılır. Enerji ışıktan gelir. ",
      "Işık şekerin yapımına enerji verir. Şekerin maddesi su ve karbondioksitten gelir. "]
      .map(lead => ({ text: lead + repair, board: board("Fırın örneği", repair, "Un → malzeme    Elektrik → enerji") })),
    apply: task("Bir okul serasında bitkilere lamba tutuluyor. Işık fotosentez için ne sağlar?"),
    retry: task("Bir fideyi karanlık dolaptan pencereye aldın. Güneş ışığının besin üretimindeki görevi ne?"),
    transfer: task("Özdeş iki su bitkisinden biri ışık alırken diğeri örtülü. Işık alan bitkinin fotosentez yapmasına ışık nasıl katkı verir?"),
  };
}

function testimony(text: string) {
  const intro = text.match(/Olayı yaşayan kişinin o gün tuttuğu kayıt birinci el kaynaktır\. Daha sonra bu kaydı inceleyen bir yazı yorum içerir\./u)?.[0];
  const example = text.match(/Çözümlü örnek (Okul şenliğinde yaşananları öğrenmek için günlüğe mi, yıllar sonra yazılan incelemeye mi bakarız\?) (Şenliğe katılan öğrencinin o gün tuttuğu günlük doğrudan tanıklık sunar\. Sonraki yazı bu tanıklığı yorumlar\.)/u);
  if (!intro || !example) return;
  const task = (prompt: string, answer: string, wrong: string, equivalents: string[]) => ({
    alternatives: [equivalents],
    check: { type: "explain", prompt, expectedPoints: [answer], explanation: intro },
    misconceptions: [{ phrase: wrong, point: 0 }, { phrase: answer + " ikinci eldir", point: 0 }],
  });
  const repair = "Bir zaman çizgisi düşün. Önce olay ve tanığın kaydı, yıllar sonra o kaydı okuyan kişinin yorumu var. İlk kaydı kimin yaptığına bak.";
  return {
    method: "narrative" as const, conceptId: "direct-testimony", concept: "Tarihî kaynaklar", teacherBoard: false,
    intro, problem: example[1], solution: example[2],
    board: board("Tanık ve yorum", intro, "Olayı yaşayan • Sonradan inceleyen"),
    repairs: [{ text: repair, board: board("Zaman çizgisi", repair, "Olay günü • Sonraki inceleme") }],
    apply: task("Bir geziye katılan kişinin mektubu ile yıllar sonraki inceleme arasında hangisi doğrudan tanıklıktır?", "mektup", "inceleme", [
      "geziye katılan kişinin mektubu", "geziye katılan kişinin yazdığı mektup", "geziye katılan kişinin yazdığı mektubu",
      "mektup çünkü geziye katılan kişi yazmış", "olayı yaşayan kişinin yazdığı belge",
    ]),
    retry: task("Maçta çekilen fotoğraf ve daha sonra yazılan kitap arasından o günün doğrudan kaydını seç.", "fotoğraf", "kitap", ["maçta çekilen fotoğraf", "o gün çekilen fotoğraf"]),
    transfer: task("Bir fabrikanın açılışındaki konuşma kaydı ve onu inceleyen makaleden hangisi orada söylenenleri doğrudan gösterir?", "konuşma kaydı", "makale", ["açılıştaki konuşma kaydı", "konuşmanın kaydı"]),
  };
}

export function pageFacts(source: string) {
  const text = source.normalize("NFC").replace(/\s+/gu, " ").trim();
  const matches = [ratios(text), energy(text), testimony(text)].filter(Boolean);
  // A structured sheet must stand alone. Never fall through to a familiar example in a broken sheet.
  if (/^Konu *:|(?:^| )Soru 1 *:/u.test(text)) return matches.length ? undefined : fromStudySheet(text);
  return matches.length === 1 ? matches[0] : undefined;
}

export async function pageLesson(bytes: Buffer, file: string, page: number) {
  if (!/%%EOF\s*$/.test(bytes.subarray(-64).toString("latin1"))) return "unsupported";
  const result = await extractText(bytes, "application/pdf", page, 1).catch(() => null);
  if (!result) return "unsupported";
  if (page > result.total) return "page_missing";
  const [text] = result.pages;
  if (!text || text.trim().length < 40) return "no_text";
  if (text.length > 6000) return "too_dense";
  const facts = pageFacts(text);
  if (!facts) return "insufficient";
  const { intro, problem, solution, teacherBoard, method, ...definition } = facts;
  const common = { concept: facts.concept, source: { file, page } };
  const candidate = lessonV3Schema.safeParse({ format: 3, title: facts.concept, screens: [
    { ...common, heading: "Kısa anlatım", blocks: [{ type: "text", text: intro }] },
    { ...common, heading: "Çözümlü örnek", blocks: [{ type: "example", example: { prompt: problem, solution } }] },
  ] });
  if (!candidate.success) return "insufficient";
  const draft = candidate.data;
  // Use the ordinary stream/parser/correction guards. One synthetic draft only. Decline
  // optional diagram and embedded-test completions. The protected turn owns the open check.
  let written = false;
  const run = await teacherLessonPipeline({
    async write(_system, _prompt, emit) {
      if (written) return { text: "{}", finish: "stop" };
      written = true;
      const text = JSON.stringify(draft);
      emit(text);
      return { text, finish: "stop" };
    },
  }, { topicLabel: facts.concept, prepTitle: facts.concept, pages: [{ page, text, label: file }],
    upcomingTopics: [], express: true, sanity: false, rhythm: false, visualScene: false });
  const lesson = run.lesson;
  if (!lesson || !run.done || run.failure.length || run.dropped.length || lesson.screens.length !== 2 ||
    lesson.screens.some(s => s.concept !== facts.concept || s.source?.page !== page || s.source.file !== file || s.blocks.length !== 1) ||
    lesson.screens[0].blocks[0].type !== "text" || lesson.screens[1].blocks[0].type !== "example") return "insufficient";
  return { definition: { ...definition, version: 1, page, general: { teacherBoard, method } }, lesson };
}
