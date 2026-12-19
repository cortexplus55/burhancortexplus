import "server-only";
import { extractText } from "@/lib/documents/extract-text";
import { lessonV3Schema } from "@/lib/learning/lesson-v3";
import { teacherLessonPipeline } from "@/lib/learning/teacher-lesson-run";

// Local, conservative writer for two kinds of notes. It has no client, key, billing or OCR.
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
    conceptId: "direct-proportion", concept: "Sabit oran", teacherBoard: true,
    intro, problem: fact[0], solution,
    board: board("İki eş grup", solution, x + " → " + y + "   |   " + (2*x) + " → " + (2*y)),
    repairs: [{ text: repair, board: board("Katsayı", repair, "Yeni giriş ÷ eski giriş → katsayı") }],
    apply: numberTask(x + " ölçü meyveye " + y + " ölçü su katılıyor. Aynı tat için " + (3*x) + " ölçü meyveye kaç ölçü su gerekir?", 3*y, "Tarifte her iki miktar da üç katına çıkar."),
    retry: numberTask("Bir yazıcı aynı hızla " + x + " dakikada " + y + " sayfa basıyor. " + (4*x) + " dakikada kaç sayfa basar?", 4*y, "Süre dört katına çıktığı için sayfa sayısı da dört katına çıkar."),
    transfer: numberTask("Eşit fiyatlı " + (5*x) + " kaleme " + (5*y) + " TL ödendi. " + (7*y) + " TL ile kaç kalem alınır?", 7*x, "Toplam tutarı kalem sayısına böl. Bütçeyi bulduğun birim fiyata böl."),
  };
}

function energy(text: string) {
  const intro = text.match(/Bitki, ışığın taşıdığı enerjiyi fotosentezde kullanır\. Işık, şekerin yapıldığı maddelerden biri değildir\. Bitki suyu ve karbondioksiti kullanarak şeker üretir\./u)?.[0];
  const example = text.match(/Çözümlü örnek (Bir bitkiye su vermek tek başına yeterli değildir\.) (Bitki uzun süre karanlıkta kalırsa [^.]{20,125}\. Su malzemedir; ışık enerji sağlar\.)/u);
  if (!intro || !example) return;
  const task = (prompt: string) => ({
    check: { type: "explain", prompt, expectedPoints: ["enerji sağlar"], explanation: intro },
    alternatives: [["enerji verir", "enerji kaynağıdır", "gereken enerjiyi sağlar", "enerjisini sağlar"]],
    misconceptions: [{ phrase: "su sağlar", point: 0 }, { phrase: "şekere dönüşür", point: 0 }],
  });
  const repair = "Bir fırında un malzemedir. Fırını çalıştıran elektrik ise enerji verir. Bitkide su ve karbondioksit malzeme, ışık enerji kaynağıdır.";
  return {
    conceptId: "light-as-energy", concept: "Işık ve fotosentez", teacherBoard: false,
    intro, problem: example[1] + " Neden?", solution: example[2],
    board: board("Işık ne sağlar?", intro, "Işık → enerji"),
    repairs: [{ text: repair, board: board("Fırın örneği", repair, "Un → malzeme    Elektrik → enerji") }],
    apply: task("Bir okul serasında bitkilere lamba tutuluyor. Işık fotosentez için ne sağlar?"),
    retry: task("Bir fideyi karanlık dolaptan pencereye aldın. Güneş ışığının besin üretimindeki görevi ne?"),
    transfer: task("Özdeş iki su bitkisinden biri ışık alırken diğeri örtülü. Işık alan bitkinin fotosentez yapmasına ışık nasıl katkı verir?"),
  };
}

export function pageFacts(source: string) {
  const text = source.normalize("NFC").replace(/\s+/gu, " ").trim();
  const math = ratios(text), science = energy(text);
  return math && science ? undefined : math ?? science;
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
  const { intro, problem, solution, teacherBoard, ...definition } = facts;
  const common = { concept: facts.concept, source: { file, page } };
  const draft = lessonV3Schema.parse({ format: 3, title: facts.concept, screens: [
    { ...common, heading: "Kısa anlatım", blocks: [{ type: "text", text: intro }] },
    { ...common, heading: "Çözümlü örnek", blocks: [{ type: "example", example: { prompt: problem, solution } }] },
  ] });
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
  return { definition: { ...definition, version: 1, page, general: { teacherBoard } }, lesson };
}
