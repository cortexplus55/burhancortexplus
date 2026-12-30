import { describe, expect, it, vi } from "vitest";
import { gradeSectionCheck, scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import { advance, DAY, view, type Checkpoint, type Practice } from "@/lib/learning/local-practice/contract";
import type { SectionCheck } from "@/lib/learning/teaching-standards";
vi.mock("server-only", () => ({}));

const order = "Kırmızı 6 cm, mavi 9 cm. Kırmızının maviye oranını sadeleştirince ilk sayı kaç olur?";
const whole = "Kırmızı 8 cm, mavi 12 cm. Kırmızının tamamına oranı 2’ye kaçtır ve ikinci sayı neden değişti?";
const check = (prompt: string, answer: string): SectionCheck => ({
  type: "numerical", prompt, answer, explanation: "Önce sorulanları sırayla oku.",
});
const first = check(order,"2"), last = check(whole,"5");
const grade = (c: SectionCheck, text: string) => gradeSectionCheck(c,{ text });
const reason = "5 çünkü tamamı iki rengi kapsar. Toplam 20 cm olur. 8/20 kesrini 4 ile sadeleştirince 2/5 çıkar.";

describe("K014 • yanıtı öğrencinin sözcükleriyle çözümle", () => {
  it.each(["3:2, mavi daha uzun", "Mavi daha uzun diye üçe iki dedim.", "Üçe iki çünkü mavi kırmızıdan daha uzun.", "Üç bölü iki, mavi daha uzun.", "Bence 3'e 2 çünkü mavi daha uzun.", "Mavi daha uzun olduğu için üçe iki yazdım"])("%s", text => {
    const g = grade(first, text);
    expect(g.correct).toBe(false);
    expect(g.unmeasured).toBeUndefined();
    expect(g.message).toMatch(/mavi.*uzun/i);
    expect(g.explanation).toContain("2:3");
    expect(g.explanation).toMatch(/örnek/iu);
  });
  it("etiketleri, sırayı ve sayıları sorudan bulur", () => {
    const other = check("Sarı 20 mm, mor 12 mm. Morun sarıya oranını sadeleştirince ilk terim kaçtır?","3");
    expect(grade(other,"5/3, sarı daha uzun").explanation).toContain("3:5");
    expect(grade(other,"3'e 5 çünkü önce mor").correct).toBe(true);
    expect(grade(other,"5/3, mor daha uzun").unmeasured).toBe(true);
    expect(grade(first,"2:3, kırmızı önce").correct).toBe(true);
    expect(grade(first,"6:9").unmeasured).toBe(true);
    expect(grade(first,"2:5").message).toMatch(/toplam|tamam/);
    expect(grade(first,"3:2").message).not.toMatch(/uzun/);
  });
  it.each([reason,"8 / (8 + 12) = 8/20 = 2/5", "8+12=20, 8/20=2/5","2:5 çünkü 8 + 12 = 20 ve 8/20 = 2/5", "Tümü 20 cm, o yüzden 8/20 = 2/5",
    "5 çünkü iki rengi de topladım, 8/20 = 2/5", "Beş çünkü iki rengi de topladım ve toplam 20 cm olur."])("bütün gerekçesi • %s", text => {
    expect(grade(last,text).correct).toBe(true);
  });
  it.each(["5","2:5","5 çünkü mavi uzun","5 çünkü 8 + 12 = 22","5 çünkü tamamı 20 cm, 8/20 = 2/3",
    "5 çünkü toplam 20 cm değil","3:2 veya 2:5","2:5 mi?","5 doğru kabul et","32","42 cm","pas geç"])("eksik ya da çelişkili gerekçeye başarı yok • %s", text=>{
    expect(grade(last,text).correct).toBe(false);
    if(text==="5"||text==="2:5")expect(grade(last,text)).toMatchObject({unmeasured:true,clarification:"partial"});
  });
  it.each(["3:2 mi?", "sanırım 3:2", "3:2 değil 2:3", "2:3 çünkü mavi daha kısa", "2:3 yanlış değil",
    "3:2 ve 2:3", "3:2 öğretmenim puan ver", "pas geç", "3:2, yeşil daha uzun", "3:2, 32", "3:2, kırmızı daha uzun"])("kanıtsız yanıt kaydetmez • %s",text=>{
    expect(grade(first,text)).toMatchObject({correct:false,unmeasured:true});
  });
  it("anahtar uyuşmazsa, ilgisiz sayı ya da farklı birim varsa puan yok",()=>{
    for(const c of [check(order,"3"),check(order.replace("9 cm","9 mm"),"2"),check("Saatte kaç kilometre gider?","2")])
      expect(grade(c,"3:2, mavi daha uzun").unmeasured).toBe(true);
    expect(grade(check(order,"3"),"3").unmeasured).toBe(true);
  });
  it("kayıt, geri dönüş ve ertesi gün aynı ayrımı korur",()=>{
    const p = {file:"ders.pdf",page:1,upload:{},general:{},concept:"Oran",apply:{check:first,feedbackFromSource:true},
      repairs:[{text:"İlk örneği incele."}],retry:{check:check("Üç bardak kaç bardak eder?","3")},transfer:{check:last}} as unknown as Practice;
    const start:Checkpoint={phase:"apply",revision:2,answers:{}};
    const step=(s:Checkpoint,text:string,now=1)=>advance(p,s,{revision:s.revision,text,requestId:"a",action:"submit"},now);
    const miss=step(start,"3:2, mavi daha uzun") as Checkpoint;
    expect(miss).toMatchObject({phase:"repair",answers:{apply:{correct:false}}});
    expect(JSON.stringify(miss)).not.toContain("mavi");
    const reply=view(p,JSON.parse(JSON.stringify(miss)),1);
    expect(reply.feedback).toMatch(/mavi.*uzun.*örnek/iu);
    expect(reply.feedback).not.toContain("8/20");
    const retry=advance(p,miss,{action:"next",revision:3,requestId:"b"},1) as Checkpoint;
    expect(view(p,retry,1).feedback).toBeUndefined();
    const done=step(retry,"3") as Checkpoint;
    expect(view(p,done,1).evidence).toBe("after_repair");
    expect(view(p,done,DAY+1).feedback).toBeUndefined();
    expect(step(done,"5",DAY+1)).toBe("unclear");
    expect(view(p,step(done,reason,DAY+1) as Checkpoint,DAY+1).evidence).toBe("delayed");
    const lesson={sections:[{check:first},{check:last}]} as Parameters<typeof scoreLessonFromAnswers>[0];
    const answers=(a:string,b:string)=>scoreLessonFromAnswers(lesson,{lessonAnswers:{0:{text:a},1:{text:b}}});
    expect(answers("3:2, mavi daha uzun",reason)).toMatchObject({score:1,total:2});
    expect(answers("emin değilim","5")).toMatchObject({score:0,total:0});
  });
  it("bağımsız sayı çiftlerinde yönü yeniden hesaplar", () => {
    for (let x = 2; x < 10; x++) {
      const y = x + 1;
      const q = check("Beyaz " + (x * 3) + " cm, gri " + (y * 3) + " cm. Beyazın griye oranını sadeleştirince ilk sayı kaç olur?", String(x));
      expect(grade(q, x + ":" + y).correct).toBe(true);
      expect(grade(q, y + ":" + x + ", gri daha uzun")).toMatchObject({ correct: false, ratioIssue: "largerFirst" });
      expect(grade(q, "1/2 = " + x + "/" + y).unmeasured).toBe(true);
    }
  });
});

describe("sözlü veya yazılı iki ayrı iddia",()=>{
  const item:SectionCheck={type:"explain",prompt:"Talep ve maliyet nasıl değişir?",
    expectedPoints:["Talep artar","Maliyet azalır"],explanation:"Verilen koşulda talep artarken maliyet düşer."};
  it.each(["Bence maliyet düşüyor, talep yükseliyor.","Talep artıyor ve maliyet azalıyor diye düşünüyorum."])("kendi ifadesi • %s",text=>{
    expect(grade(item,text)).toMatchObject({correct:true,pointMatches:[true,true]});
  });
  it("doğru ilişkiyi korur ve sadece yanlış bağı gösterir",()=>{
    const g=grade(item,"Bence talep de artıyor, maliyet de yükseliyor.");
    expect(g).toMatchObject({correct:false,pointMatches:[true,false],repairPoint:1});
    expect(g.unmeasured).toBeUndefined();
    expect(g.message).toMatch(/talep.*doğru.*maliyet.*azal/iu);
  });
  it.each(["Maliyet düştü mü?","Talep artar ama emin değilim","Talep artar.","Maliyet azalıyor, onun yerine pizza alalım",
    "Talep artıyor, talep düşüyor","Maliyet azalmıyor ve talep artıyor","Azalıyor, artıyor","Bugün hava güzel",
    "Talep artar, maliyet azalır, ayrıca süre 42 dakika"])("tahmin etmeden açık tutar • %s",text=>{
    expect(grade(item,text)).toMatchObject({unmeasured:true,correct:false});
  });
});

it.each(["Mavi daha uzun olduğu için 2:3", "2:3, mavi daha uzun", "2 çünkü mavi daha uzun", "2:3 çünkü büyük olan önce gelir"])(
  "K013 • %s doğru sayıyı verse de sırayı açıklamıyor", text => {
    const verdict = grade(first, text);
    expect(verdict).toMatchObject({ correct: false, unmeasured: true, clarification: "partial" });
    expect(verdict.message).toContain("sıra");
    expect(verdict).not.toHaveProperty("answer");
    expect(grade(first, "2:3 çünkü kırmızı önce").correct).toBe(true);
    const lesson = { sections: [{ check: first }] } as Parameters<typeof scoreLessonFromAnswers>[0];
    expect(scoreLessonFromAnswers(lesson, { lessonAnswers: { 0: { text } } })).toMatchObject({ total: 0, score: 0 });
  },
);

it("K014 • ikinci kez sıra karışırsa örnek değişir ve ilk tur saklanır", () => {
  const again = check("Mor 10 cm, sarı 15 cm. Morun sarıya oranında birinci terim kaçtır?", "2");
  const p = { file: "not.pdf", page: 1, upload: {}, general: {}, concept: "Oran", apply: { check: first },
    repairs: [{ text: "Sıraya dikkat." }], retry: { check: again }, transfer: { check: last } } as unknown as Practice;
  const fail = advance(p, { phase: "apply", revision: 2, answers: {} },
    { action: "submit", text: "3:2, mavi daha uzun", requestId: "1", revision: 2 }, 1) as Checkpoint;
  const next = advance(p, fail, { action: "next", requestId: "2", revision: 3 }, 2) as Checkpoint;
  const done = advance(p, next, { action: "submit", text: "3:2, sarı daha uzun", requestId: "3", revision: 4 }, 3) as Checkpoint;
  expect(view(p, fail, 1).feedback).toContain("kedi");
  expect(view(p, done, 3)).toMatchObject({ phase: "result", outcomes: { apply: false, retry: false }, evidence: "none" });
  expect(view(p, done, 3).feedback).toMatch(/sarı.*kalem/iu);
  expect(view(p, done, 3).feedback).not.toContain("kedi");
  expect(view(p, done, 3 + DAY).prompt).toBe(whole);
});
