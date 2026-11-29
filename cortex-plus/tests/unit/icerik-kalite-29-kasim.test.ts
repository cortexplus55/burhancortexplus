import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { quizSystem, quizVerifySystem, TOPIC_TEST_RULE } from "@/lib/learning/teacher-quiz";
import { CARD_REASON_RULE, cardsFixSystem, cardsSystem, cardsVerifySystem } from "@/lib/learning/teacher-cards";
import {
  FINAL_CHECK_MIN,
  finalCheckPerTopic,
  finalCheckSelection,
} from "@/lib/learning/final-block";
import {
  restoreSourceExpressions,
  restoreSourceExpressionsDeep,
  sourceAlgebraicExpressions,
} from "@/lib/learning/source-expression-guard";
import { studentOutputText } from "@/lib/learning/student-output-firewall";
import { SOURCE_NUMBER_PRIORITY, STUDENT_LEAK_BAN } from "@/lib/learning/teaching-rubric";
import type { QuizQuestion } from "@/lib/learning/exam-quiz";

/*
  29 Kasım 2026 canlı denetim, içerik kalitesi: konu testi düz tanım ezberiydi; kart arka yüzü çıplak sonuçtu;
  "Son Kontrol" tek soruyla bitti; notun cebirsel genel terim ifadesi derste "<sayı>%" oldu; ders "kaynakta … ayrıca
  belirtilmemiştir" diye iç yorum yazdı. Örnekler yapay ve canlı notun dersinden farklı.
*/

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("konu testi: 5 sorudan en az 2-3'ü uygulama / koşul / karşılaştırma", () => {
  it("kural yazar, düzeltici ve denetçide aynı metin", () => {
    expect(TOPIC_TEST_RULE).toMatch(/DÜZEY: 5 sorudan en az 2'si \(tercihen 3'ü\)/);
    expect(TOPIC_TEST_RULE).toMatch(/mini uygulama/);
    expect(TOPIC_TEST_RULE).toMatch(/koşul analizi/);
    expect(TOPIC_TEST_RULE).toMatch(/karşılaştırma/);
    expect(TOPIC_TEST_RULE).toMatch(/kaynakta olmayan sayı, kural ya da\s+durum eklenmez/);
    expect(quizSystem("document", "practice", false, "topic_test")).toContain(TOPIC_TEST_RULE);
    expect(quizVerifySystem("document", "topic_test")).toContain(TOPIC_TEST_RULE);
  });
});

describe("kart arka yüzü: sayısal/kurallı kartta 1 satır formül ya da neden", () => {
  it("kural yazar, düzeltici ve denetçide aynı metin", () => {
    expect(CARD_REASON_RULE).toMatch(/formülü ya da kuralın nedenini/);
    expect(CARD_REASON_RULE).toMatch(/kritik istisnasını/);
    expect(CARD_REASON_RULE).toMatch(/neden uydurulmaz/);
    expect(cardsSystem("document")).toContain(CARD_REASON_RULE);
    expect(cardsFixSystem("document")).toContain(CARD_REASON_RULE);
    expect(cardsVerifySystem("document")).toContain(CARD_REASON_RULE);
  });
});

const q = (topic: string, text: string): QuizQuestion =>
  ({ topic, text, options: ["a", "b", "c", "d"], answer: "a", explanation: "e" }) as unknown as QuizQuestion;

describe("Son Kontrol en az 5 soru (karma)", () => {
  it(`tek konulu hazırlıkta havuz 1 soru verirse eksik ${FINAL_CHECK_MIN - 1} soru üretime düşer`, () => {
    const picked = finalCheckSelection(["Tek konu"], [q("Tek konu", "Birinci soru kökü burada yazılıdır.")]);
    expect(picked.questions).toHaveLength(1);
    expect(picked.missingTopics).toEqual([]);
    expect(picked.shortBy).toBe(FINAL_CHECK_MIN - 1);
    expect(finalCheckPerTopic(picked.shortBy, 1)).toBe(FINAL_CHECK_MIN - 1);
  });

  it("havuzda yeterli soru varsa konular sırayla ikinci, üçüncü soruyu alır", () => {
    const pool = [
      q("A", "Kanıt zinciri birinci adımda kurulur."),
      q("A", "Gözlem ve çıkarım arasındaki fark nedir?"),
      q("A", "Değişken kontrolü deneyin güvenilirliğini artırır."),
      q("B", "Ölçüm hatası tekrarlı ölçümle azaltılır."),
      q("B", "Örneklem büyüklüğü genellemeyi etkiler."),
      q("B", "Bağımlı değişken sonuçta ölçülür."),
    ];
    const picked = finalCheckSelection(["A", "B"], pool);
    expect(picked.questions).toHaveLength(FINAL_CHECK_MIN);
    expect(picked.questions.map((item) => item.topic)).toEqual(["A", "B", "A", "B", "A"]);
    expect(picked.shortBy).toBe(0);
  });

  it("çok konuda konu başına bir soru kuralı ve 12 sınırı aynen", () => {
    const topics = Array.from({ length: 8 }, (_, i) => `Konu ${i + 1}`);
    const picked = finalCheckSelection(topics, topics.map((topic) => q(topic, `${topic} için ayrı bir soru kökü.`)));
    expect(picked.questions).toHaveLength(8);
    expect(picked.shortBy).toBe(0);
  });

  it("oturum kurucusu en azı kullanır; dolum her konu en az bir soru alınca tamam sayılır", () => {
    const session = read("src/lib/learning/exam-local-session.ts");
    expect(session).toMatch(/!selection\.shortBy/);
    expect(session).toMatch(/finalCheckPerTopic\(/);
    expect(session).not.toMatch(/perTopic: selection\.missingTopics\.length \? 1 : 5/);
    expect(read("src/lib/learning/prep-topic-fill.ts")).toMatch(/>= Math\.min\(1, input\.perTopic\)/);
  });
});

describe("kaynaktaki cebirsel ifade '%'ye dönmez", () => {
  const source = "Kural: halkadaki elektron sayısı 2k+1 biçiminde olmalıdır. Örnek olarak k = 1 alınır.";

  it("kaynağın ifadeleri baştaki sayıyla bulunur", () => {
    expect([...(sourceAlgebraicExpressions(source).get("2") ?? [])]).toEqual(["2k+1"]);
  });

  it("derste 'N%' ya da '%N' bozulması kaynağın yazımına döner", () => {
    expect(restoreSourceExpressions("Elektron sayısı 2% kuralına uymalıdır.", source)).toBe(
      "Elektron sayısı 2k+1 kuralına uymalıdır.",
    );
    expect(restoreSourceExpressions("Elektron sayısı %2 kuralına uymalıdır.", source)).toBe(
      "Elektron sayısı 2k+1 kuralına uymalıdır.",
    );
  });

  it("kaynakta gerçekten yüzde olan değere, ifadesiz kaynağa ve iki farklı ifadeye dokunulmaz", () => {
    expect(restoreSourceExpressions("Verim %2 arttı.", `${source} Verim %2 arttı.`)).toBe("Verim %2 arttı.");
    expect(restoreSourceExpressions("Verim %2 arttı.", "Verim yüzde iki arttı.")).toBe("Verim %2 arttı.");
    expect(restoreSourceExpressions("Değer 2% oldu.", "İfadeler 2k+1 ve 2m-3 biçimindedir.")).toBe("Değer 2% oldu.");
  });

  it("ders nesnesinin bütün metin alanlarında çalışır; değişiklik yoksa aynı nesne döner", () => {
    const lesson = { screens: [{ blocks: [{ type: "text", text: "Kural 2% der." }, { type: "formula", latex: "x" }] }] };
    const out = restoreSourceExpressionsDeep(lesson, source);
    expect(out.screens[0]!.blocks[0]).toEqual({ type: "text", text: "Kural 2k+1 der." });
    const clean = { screens: [{ blocks: [{ type: "text", text: "Temiz metin." }] }] };
    expect(restoreSourceExpressionsDeep(clean, source)).toBe(clean);
  });

  it("yazar ve denetçinin ortak sayı kuralı ifadeyi korumayı söyler; ders yayını ve kapanışı bekçiden geçer", () => {
    expect(SOURCE_NUMBER_PRIORITY).toMatch(/cebirsel ifade ve genel terim/);
    expect(SOURCE_NUMBER_PRIORITY).toMatch(/'%'\s+işaretine çevrilmez/);
    const run = read("src/lib/learning/teacher-lesson-run.ts");
    expect(run.match(/restoreSourceExpressionsDeep\(/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("'kaynakta … belirtilmemiştir' iç yorumu öğrenciye gitmez", () => {
  it("üçüncü kişili kaynak yorumu silinir", () => {
    const text = "Terimin anlamı bağlama göre değişir. Kaynakta bunun için ayrı bir anlam belirtilmemiştir. Örnek aşağıda.";
    expect(studentOutputText(text)).toBe("Terimin anlamı bağlama göre değişir. Örnek aşağıda.");
    expect(studentOutputText("Metinde bu ayrım açıklanmamıştır.")).toBe("");
    expect(studentOutputText("Kaynakta bu sınıflama yer almıyor.")).toBe("");
  });

  it("öğrenciye dönük 'belgende/notunda geçmiyor' etiketine ve içerik cümlesine dokunulmaz", () => {
    expect(studentOutputText("Bu bilgi notunda geçmiyor, genel bilgiden anlatıyorum.")).toBe(
      "Bu bilgi notunda geçmiyor, genel bilgiden anlatıyorum.",
    );
    expect(studentOutputText("Kaynakta verilen formül sabit sıcaklıkta geçerlidir.")).toBe(
      "Kaynakta verilen formül sabit sıcaklıkta geçerlidir.",
    );
  });

  it("yazar istemleri ve kart kuralı aynı yasağı okur", () => {
    expect(STUDENT_LEAK_BAN).toMatch(/kaynakta neyin belirtilmediğini yazma/);
    expect(CARD_REASON_RULE).toMatch(/kaynakta … belirtilmemiştir/);
  });
});
