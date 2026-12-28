import { describe, expect, it } from "vitest";
import { assessPracticeResponse, practiceSchema } from "@/lib/learning/local-practice/contract";
import { explainEvidence, methodHint } from "@/lib/learning/response-evidence";
import cases from "../fixtures/lesson-practice.json";

const transfer = practiceSchema.shape.transfer.parse(cases[2].transfer);
describe("Tarihî kaynaklar · 24 saat sonra", () => {
  it.each(["O dönemde tutulmuştur.", "O dönemde tutuldu.", "o dönemde tutulmuştur."])(
    "öğrencinin cümle başındaki işaret sıfatını tanır · %s", answer => {
      expect(assessPracticeResponse(transfer, answer)).toMatchObject({ correct: true });
    },
  );
  it.each(["O dönemde tutulmamıştır.", "O dönemde tutuldu ama emin değilim.", "O dönemde tutuldu veya yeni bir yorum.",
    "O dönemde.", "O dönemden 30 yıl sonra tutuldu."])("zamanı atlamaz ve ters anlamı geçirmez · %s", answer => {
    expect(assessPracticeResponse(transfer, answer).correct).toBe(false);
  });
  it("başka zaman ifadelerinde de geçerli, kimya ve cebir sembolleri büyük-küçük harfe duyarlı", () => {
    expect(explainEvidence("O gün çekildi.", ["o gün çekildi"]).kind).toBe("correct");
    expect(explainEvidence("o", ["O"]).kind).not.toBe("correct");
    expect(explainEvidence("o atomu", ["O atomu"]).kind).not.toBe("correct");
    expect(explainEvidence("o = 4", ["O = 4"]).kind).not.toBe("correct");
  });
  it("yardım isteğinde kaynakla olayın ilişkisini sorar, olayları sıralatmaz", () => {
    const hint = methodHint(transfer.check.prompt);
    expect(hint).toMatch(/belge|kayıt/iu);
    expect(hint).not.toMatch(/kartlara|tutulmuştur|ikinci olay/i);
    expect(methodHint("İki olaydan hangisi önce gerçekleşti?")).toMatch(/kartlara/);
  });
});
