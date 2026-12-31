// Real anonymous source pages, exam pipeline and grading. The five original
// candidates replace the writer. The blind verifier calculates from the stem.
import { readFile } from "node:fs/promises";
import { expect, it, vi } from "vitest";
import { teacherQuizLoop } from "@/lib/learning/teacher-quiz-run";
import { mockQuestionRows } from "@/lib/learning/mock-exam/create";
import { scoreQuizAnswers } from "@/lib/learning/exam-quiz";
import { hasFalseArithmetic } from "@/lib/learning/answer-key-consistency";

vi.mock("server-only", () => ({}));

async function sources() {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = await readFile("tests/fixtures/feature-audit/Fizik-Newtonun-Hareket-Yasalari.pdf");
  const task = getDocument({ data: new Uint8Array(data), useSystemFonts: true });
  try {
    const pdf = await task.promise;
    expect(pdf.numPages).toBe(6);
    return await Promise.all([1,3].map(async page => {
      const layer = await (await pdf.getPage(page)).getTextContent();
      const text = layer.items.map(i => "str" in i ? i.str : "").join(" ").replace(/\s+/gu," ");
      expect(text).toContain(page === 1 ? "zıt yönde olanlar çıkarılır" : "kütlesi ile ivmesinin çarpımına eşittir");
      return { page, text };
    }));
  } finally { await task.destroy(); }
}

// Every accepted task requires two operations. This is not a measurement
// of a student's observed difficulty or of a live model's writing quality.
const bank = [
  {
    text:"Sürtünmesiz yatay zeminde 5 kg kütleli arabayı sağa 35 N ve sola 15 N kuvvet çekiyor. İvmenin büyüklüğü kaç m/s² olur?",
    options:["4","7","10","20"], correct:"4",
    explanation:"Zıt kuvvetleri çıkarırız. 35 − 15 = 20 N. Net kuvveti kütleye böleriz. 20 / 5 = 4 m/s².",
    optionWhy:["Net kuvveti kütleye böldün.","Sola çeken kuvveti atladın.","Zıt kuvvetleri topladın.","İvme yerine net kuvveti buldun."],
  },
  {
    text:"Bir görevli 6 kg kütleli kızağı yatay olarak çekiyor. Harekete karşı 8 N sürtünme varken kızak ileri yönde 3 m/s² ivmeleniyor. Çekme kuvveti kaç N olur?",
    options:["10","18","26","48"], correct:"26",
    explanation:"Önce net kuvveti hesaplarız. 6 × 3 = 18 N. Çekme kuvveti sürtünmeyi de karşılar. 18 + 8 = 26 N.",
    optionWhy:["Sürtünmeyi ters işaretle kullandın.","Bu yalnızca net kuvvet.","Net kuvvet ile sürtünme büyüklüğünü topladın.","Kütleyi sürtünme ile çarptın."],
  },
  {
    text:"Bir sandığı ileri yönde 64 N çeken bantta geriye doğru 16 N direnç vardır. Sandık yatayda 8 m/s² ivme kazanıyor. Sandığın kütlesi kaç kg olur?",
    options:["8","48","6","4"], correct:"6",
    explanation:"Direnci çıkarınca 64 − 16 = 48 N kalır. Kuvveti ivmeye böleriz. 48 / 8 = 6 kg.",
    optionWhy:["İvmeyi kütle sandın.","Yalnızca net kuvveti hesapladın.","Net kuvveti ivmeye böldün.","Çekme kuvvetini dirence böldün."],
  },
];

function solve(text: string) {
  const nums = Array.from(text.matchAll(/(\d+)\s*(?:kg|N|m\/s)/gu), m => Number(m[1]));
  expect(nums).toHaveLength(3);
  const [a,b,c] = nums;
  if (text.includes("İvmenin büyüklüğü")) return (b-c)/a;
  if (text.includes("Çekme kuvveti")) return a*c+b;
  if (text.includes("kütlesi kaç")) return (a-b)/c;
  throw Error("Bilinmeyen sınama kökü");
}

it("K042 · iki gerçek PDF sayfasından üç ileri soru, kör hesap, tek anahtar ve açıklama", async () => {
  const pages = await sources();
  const candidates = [
    {...bank[0], correct:"7"},
    {...bank[1], options:["26","18","26,0","48"]},
    ...bank,
  ].map(q => ({...q, multi:false}));
  const seen: string[] = [];
  const result = await teacherQuizLoop(async (_system, user, role) => {
    seen.push(role ?? "");
    if (role === "draft") {
      expect(user).toContain("ZORLUK: ileri");
      expect(user).toContain("SORU SAYISI: 5");
      for (const fragment of ["zıt yönde olanlar çıkarılır","kütlesi ile ivmesinin çarpımına eşittir"]) expect(user).toContain(fragment);
      return {questions:candidates};
    }
    if (role !== "verify") throw Error("Beklenmeyen tur");
    const {rows} = JSON.parse(user) as {rows: {index:number; text:string; options:string[]}[]};
    return {rows:rows.map(row => {
      expect(Object.keys(row).sort()).toEqual(["index","options","text"]);
      const expected = solve(row.text);
      const verdicts = row.options.map(o => Number(o.replace(",","."))===expected ? "1" : "0").join("");
      return {index:row.index,verdicts};
    })};
  },{topicLabel:"Newton yasaları",prepTitle:"Fizik",pages,count:3,difficulty:"ileri",rephrase:true,optionCount:4});
  expect(seen).toEqual(["draft","verify"]);
  expect(result.rejected,JSON.stringify(result.rejected.map(r=>[r.question.correct,r.problems]))).toHaveLength(2);
  expect(result.rejected.every(row=>row.problems.some(issue=>issue.includes("Bağımsız çözüm")))).toBe(true);
  expect(result.questions,JSON.stringify(result.rejected.map(r=>r.problems))).toHaveLength(3);
  expect(new Set(result.questions.map(q=>q.text)).size).toBe(3);
  const published = mockQuestionRows("local", result.questions.map(q => ({
    type:"mcq", text:q.text, options:q.options, correctAnswers:q.correct, explanation:q.explanation ?? "",
    optionWhy:q.optionWhy ?? [], points:1, topicId:"t", topicLabel:"Kuvvet ve ivme", difficulty:"hard",
    rubric:[], modelAnswer:"", source:{documentId:null,page:3,label:"Newton yasaları"}, examReview:q.examReview,
  })));
  expect(published).toHaveLength(3);
  const answers: Record<string,string[]> = {};
  for (const [i,q] of result.questions.entries()) {
    const correct = String(solve(q.text));
    expect(q.correct).toEqual([correct]);
    expect(q.options.filter(o=>Number(o.replace(",","."))===Number(correct))).toHaveLength(1);
    expect(q.explanation).toContain("= "+correct+" ");
    expect(hasFalseArithmetic(q.explanation ?? "")).toBe(false);
    const original = bank.find(item=>item.text===q.text)!;
    expect(q.optionWhy).toEqual(q.options.map(o=>original.optionWhy[original.options.indexOf(o)]));
    answers[i]=[correct];
  }
  expect(scoreQuizAnswers(result.questions,answers)).toEqual({score:3,total:3});
  answers[1]=["18"];
  expect(scoreQuizAnswers(result.questions,answers)).toEqual({score:2,total:3});
},20000);

it("K042 · 7 N verisi, 7 kg sonucunu ele vermez, aynı birim veya çıplak cevap hâlâ reddedilir", async () => {
  const { quizStructureIssues } = await import("@/lib/learning/teacher-quiz");
  const text = "Bir sandığı ileri yönde 63 N çeken bantta geriye doğru 7 N direnç vardır. Sandık yatayda 8 m/s² ivme kazanıyor. Sandığın kütlesi kaç kg olur?";
  const inspect = (stem: string) => quizStructureIssues({
    ...bank[2],text:stem,multi:false,correct:["7"],options:["8","56","7","9"],
    explanation:"Direnci çıkarınca 63 − 7 = 56 N kalır. Kuvveti ivmeye böleriz. 56 / 8 = 7 kg.",
  });
  expect(solve(text)).toBe(7);
  expect(inspect(text)).toEqual([]);
  for (const variant of ["7 kg","7","7 N (sonuç 7)","7 N/kg"]) {
    expect(inspect(text.replace("7 N",variant)).join(" ")).toMatch(/ele veren|sızıntı/iu);
  }
});

it("K042 · net kuvvet ara sonuçtur, yanlış kütle anahtarını desteklemez", async () => {
  const { mcqAnswerMismatch } = await import("@/lib/learning/answer-consistency");
  const q = bank[2];
  const check = {prompt:q.text, options:q.options, explanation:q.explanation};
  expect(mcqAnswerMismatch({...check,answerIndex:2})).toBeNull();
  expect(mcqAnswerMismatch({...check,answerIndex:1})).toMatchObject({expected:"6",expectedIndex:2});
});

it("K042 · kaydedilmiş soruyu açınca kütle yerine net kuvveti işaretlemez", async () => {
  const { normalizeQuizQuestion } = await import("@/lib/learning/exam-quiz");
  for (const key of ["6", "48"]) {
    const { text, options, explanation } = bank[2];
    const restored = normalizeQuizQuestion({ text, options, explanation, correct: [key] });
    expect(restored?.correct).toEqual(["6"]);
  }
});
