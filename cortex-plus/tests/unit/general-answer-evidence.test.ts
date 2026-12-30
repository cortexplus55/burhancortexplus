import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { pageFacts } from "@/lib/learning/local-practice/page-lesson";
import { DAY, advance, initialCheckpoint, practiceSchema, view, type Checkpoint } from "@/lib/learning/local-practice/contract";

const now = 1800000000000;
const example = [
  "Bitki, ışığın taşıdığı enerjiyi fotosentezde kullanır. Işık, şekerin yapıldığı maddelerden biri değildir.",
  "Bitki suyu ve karbondioksiti kullanarak şeker üretir. Çözümlü örnek Bir bitkiye su vermek tek başına yeterli değildir.",
  "Bitki uzun süre karanlıkta kalırsa fotosentez için gereken ışığı alamaz. Su malzemedir; ışık enerji sağlar.",
].join(" ");
function sample(source: string) {
  const facts = pageFacts(source)!;
  return practiceSchema.parse({ ...facts, general: { method: facts.method, teacherBoard: facts.teacherBoard },
    prepId: randomUUID(), documentId: randomUUID(), userId: randomUUID(), generationId: randomUUID(),
    topicId: randomUUID(), attemptId: randomUUID(), nodeId: randomUUID(), file: "Deneme.pdf", version: 1,
    page: 1, upload: { requestId: randomUUID(), sha256: "a".repeat(64) } });
}

const application: Checkpoint = { ...initialCheckpoint, phase: "apply", revision: 2 };
const answer = (text: string, revision = 2) => ({ action: "submit" as const, revision, requestId: randomUUID(), text });
describe("Sınavsız dersin gerçek kayıt geçişleri", () => {
  it.each(["Su enerji sağlar.", "Karbondioksit enerji verir."])("yanlış özneyi ilk gün veya tekrarda ödüllendirmez • %s", text => {
    const p = sample(example);
    const repair = advance(p, application, answer(text), now);
    expect(repair).toMatchObject({ phase: "repair", answers: { apply: { correct: false } } });
    const done = advance(p, application, answer("Bitki enerjiyi ışıktan alır."), now) as Checkpoint;
    expect(view(p, done, now + DAY - 1).evidence).toBe("initial");
    const report = advance(p, done, answer(text, 3), now + DAY) as Checkpoint;
    expect(view(p, report, now + DAY).evidence).toBe("review");
  });
  it("kanıtın ötesinde kalan yanıtı ezbere doğru veya yanlış saymaz", () => {
    const p = sample(example);
    for (const text of ["Enerji sağlamaz.", "Işık su sağlar mı?", "Belki ışık enerji verir", "Daha basit anlatır mısın?"]) {
      expect(advance(p, application, answer(text), now)).toBe("unclear");
    }
  });
  it("doğru sayıyla hatalı işlem bir aradaysa bağımsız başarı vermez", () => {
    const p = sample("Oran, iki çokluğun birbirine göre büyüklüğünü ifade eder. Miktarlar aynı katla çarpılırsa oran korunur. İlk düzenekte 4 birim giriş başına 5 birim sonuç var. Giriş ikiye katlandığında aynı oran korunursa sonuç ne olur? Sabit oran altında 8 birim giriş, 10 birim sonuç verir.");
    expect(advance(p, application, answer("15 çünkü 12 ile 3'ü topladım"), now)).toBe("unclear");
    expect(advance(p, application, answer("On beş ölçü su gerekir."), now)).toMatchObject({ answers: { apply: { correct: true } } });
  });
  it("kısa yanıt doğru olsa da ters sınıflandırma başarı değildir", () => {
    const p = sample("Olayı yaşayan kişinin o gün tuttuğu kayıt birinci el kaynaktır. Daha sonra bu kaydı inceleyen bir yazı yorum içerir. Çözümlü örnek Okul şenliğinde yaşananları öğrenmek için günlüğe mi, yıllar sonra yazılan incelemeye mi bakarız? Şenliğe katılan öğrencinin o gün tuttuğu günlük doğrudan tanıklık sunar. Sonraki yazı bu tanıklığı yorumlar.");
    expect(advance(p, application, answer("Mektup ikinci eldir."), now)).toMatchObject({ phase: "repair" });
    expect(advance(p, application, answer("Mektup."), now)).toMatchObject({ answers: { apply: { correct: true } } });
  });
});

it("ışığın görevi için karışan rolü tanır, başka cümleye yanlış yazmaz",()=>{
  const p=sample(example);
  for (const [text, clue] of [["Bence enerjiyi su veriyor.","Su"],["Işık şekere dönüşüyor diye düşündüm.","şeker"]]){
    const miss=advance(p,application,answer(text),now) as Checkpoint;
    expect(miss).toMatchObject({phase:"repair",answers:{apply:{correct:false}}});
    const feedback=view(p,miss,now).feedback;
    expect(feedback).toContain(clue);
    expect(feedback).toContain("Bir fırında");
  }
  for(const text of ["Bence enerjiyi güneş ışığı veriyor.","Bitki enerjisini ışıktan alıyor."])
    expect(advance(p,application,answer(text),now)).toMatchObject({answers:{apply:{correct:true}}});
  for(const text of ["Benim için su enerji sağlar yazan soru zor.", "Hangi kitapta ışık şekere dönüşüyor yazıyor", "Su enerji sağlar demedim","Işık su sağlar mı?", "Su enerji sağlar ama emin değilim"])
    expect(advance(p,application,answer(text),now)).toBe("unclear");
});

it("K014 • ikinci hatada örneği değiştirir, ertesi gün yardım ve önceki cevap görünmez", () => {
  const p = sample(example);
  const first = advance(p, application, answer("Su enerji sağlar."), now) as Checkpoint;
  expect(view(p, first, now).feedback).toContain("fırında");
  const retry = advance(p, first, { action: "next", revision: 3, requestId: randomUUID() }, now) as Checkpoint;
  const done = advance(p, retry, answer("Karbondioksit enerji sağlar.", 4), now) as Checkpoint;
  const result = view(p, JSON.parse(JSON.stringify(done)), now + DAY - 1);
  expect(result).toMatchObject({ phase: "result", outcomes: { apply: false, retry: false }, evidence: "none" });
  expect(result.feedback).toMatch(/Karbondioksit.*oyuncak/iu);
  expect(result.feedback).not.toContain("fırında");
  const later = view(p, done, now + DAY);
  expect(later.prompt).toBe(p.transfer.check.prompt);
  expect(later.feedback).toBeUndefined();
  expect(later.outcomes).toBeUndefined();
});

it("K013 • kaynakla eş anlamlı enerji cümlelerini tanır, ters veya çelişkili yargılara puan yazmaz", () => {
  const p = sample(example);
  for (const text of ["Bitki ışığı enerji kaynağı olarak kullanır.", "Enerji kaynağı ışıktır.", "Bence ışık bitkiye enerji veriyor."]) {
    expect(advance(p, application, answer(text), now)).toMatchObject({ answers: { apply: { correct: true } } });
  }
  for (const text of ["Işık enerji sağlar çünkü ışık şekere dönüşür.", "Bitki ışığı enerji kaynağı olarak kullanmaz.",
    "Işık bitkiyi enerji kaynağı olarak kullanır.", "Enerji kaynağı ışıktır ama emin değilim."]) {
    expect(advance(p, application, answer(text), now)).toBe("unclear");
  }
});
