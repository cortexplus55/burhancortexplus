import { expect, it } from "vitest";
import { readTeacherDialogue } from "@/lib/teacher/dialogue-turn";
import { oralAssessment, qaAction, qaAnswerCount, qaReply, spokenReply } from "@/lib/learning/exam-voice-qa";
import { measuredAttemptScore } from "@/lib/learning/measured-score";
import { lessonScoreForClient, scoreAttempt } from "@/lib/learning/node/score";

const teacher = { role: "assistant", content: "Sabit fiyatta talep artarsa ne olur?" } as const;
const user = (content: string) => ({ role: "user" as const, content });

it("yönlendirme, ipucu ve anlatım istekleri yanıt sayısını artırmaz", () => {
  const history = [" ", "...", "Bana soru sor.", "Tamam, devam et.", "İpucu", "Bir ipucu ver.", "Bilmiyorum.", "Bilmiyorum, sen anlat.", "Pas geç.", "Yeni soru."].flatMap(line => [teacher, user(line)]);
  expect(qaAnswerCount(history)).toBe(0);
  expect(qaAnswerCount([...history, teacher, user("Talep fazlası oluşur.")])).toBe(1);
  expect(qaAnswerCount([{ ...teacher, content: "Şimdi düşün." }, user("Devam et.")])).toBe(0);
});

it("sesli etkinliğe otomatik tam puan vermez, eski 1/1 kayıtları da ilerlemeye katmaz", () => {
  const payload = { type: "voice" };
  for (const answer of ["", "sesli yanıt", "Devam et.", "Talep fazlası oluşur."]) {
    expect(scoreAttempt("qa", payload, { 0: answer }, true)).toEqual({ score: 0, total: 0, retried: 0 });
  }
  expect(measuredAttemptScore({ payload, score: 1, total: 1 })).toBeNull();
  expect(lessonScoreForClient(payload, {}, 1, 1)).toEqual({ score: 0, total: 0, retried: 0 });
  expect(measuredAttemptScore({ payload: { type: "quiz" }, score: 1, total: 1 })).toEqual({ score: 1, total: 1 });
});

it("açılışta konu dışı uzun anlatımı keser, biçim işaretlerini temizler", () => {
  expect(qaReply("Bir örnekle başlayalım. Enflasyon nasıl ölçülür? Şöyle.", "ask", "Enflasyon", false))
    .toBe("Enflasyon nasıl ölçülür?");
  expect(qaReply("1.25 kaç çeyrek eder?", "ask", "Kesir", false)).toBe("1.25 kaç çeyrek eder?");
  expect(qaReply("This is a lesson.", "ask", "Inflation", true)).toMatch(/Inflation.*\?$/);
  expect(spokenReply("Bu ilişki **J-eğrisi** olarak adlandırılır.")).toBe("Bu ilişki J-eğrisi olarak adlandırılır.");
});

it("hitaplı kısa komutlar cevap değildir, cümle içinde geçen sözü cevaptan çıkarmaz", () => {
  const commands = ["Bilge, devam et.", "Sürdür", "Bilge, atla", "Soruyu daha yavaş okur musun?", "Cevap vermeden devam edelim.", "Soruyu tekrarlar mısın?", "Tekrar sorar mısın?"];
  const history = commands.flatMap(text => [teacher, user(text)]);
  expect(qaAnswerCount(history)).toBe(0);
  expect(qaAnswerCount([...history, teacher, user("Üretim devam ettiği için arz artar.")])).toBe(1);
});

it("K013 • sayısal ve senaryolu sorunun verileri korunur, çözüm gösterilmez", () => {
  const task = "Bir araç 2 saatte 90 km gitti. Ortalama hızı kaçtır?";
  expect(qaReply(task + " Hız 45 km/sa.", "ask", "Hız", false)).toBe(task);
  const scenario = "Bir asansör düşün. Yukarı çıkarsa ne olur?";
  expect(qaReply(scenario + " Açıklayayım.", "ask", "İvme", false)).toBe(scenario);
});

it("K013 • beş uygun soru türünü ayırır, yalnız gerçek yanıttan sonra tür değiştirir", async () => {
  const { questionForm, formDirections } = await import("@/lib/learning/exam-voice-qa");
  const topics = [
    ["Kesirlerde toplama","numerical"], ["Bir metnin neden sonuç ilişkisi","written"], ["Hücrenin bölümleri","recall"],
    ["Karar verme senaryosu","scenario"], ["Mitoz ile mayozun farkları","comparison"],
  ] as const;
  for (const [topic, expected] of topics) {
    expect(questionForm(topic, [])).toBe(expected);
    expect(questionForm(topic, [teacher,user("Bilmiyorum.")])).toBe(expected);
    expect(questionForm(topic, [teacher,user("Devam et.")])).toBe(expected);
    expect(formDirections(expected)).toContain("ipucu verme");
    expect(questionForm(topic, [teacher,user("Çünkü talep artar.")])).not.toBe(expected);
  }
});

it.each([
  ["Soruyu bir daha okur musun?", "repeat"],
  ["Bilge, soruyu okuyabilir misin?", "repeat"],
  ["Soru neydi?", "repeat"],
  ["Tekrar eder misin?", "repeat"],
  ["Bu soruyu geçer misin?", "next"],
  ["Başka bir soru sorar mısın?", "next"],
  ["Bilmiyorum, başka soruya geçelim.", "next"],
  ["Beni yokla.", "next"],
  ["Beni test et.", "next"],
  ["Bilmiyorum ki.", "hint"],
  ["Bilge, bir ipucu alabilir miyim?", "hint"],
  ["Bilge, cevap ne?", "explain"],
  ["Cevabı söyleyebilir misin?", "explain"],
  ["Çözümü gösterebilir misiniz?", "explain"],
  ["Devam etme.", "pause"],
  ["Bilge, biraz bekler misin?", "pause"],
  ["Bilmiyorum ama sanırım yedi.", "answer"],
  ["Cevabı yedi olarak buldum.", "answer"],
  ["Soruyu bir daha okudum, cevabım iki.", "answer"],
  ["Bilge bir dakika durur musun?", "pause"],
  ["Biraz düşünmek istiyorum.", "pause"],
  ["Düşünmem için biraz süre verir misiniz?", "pause"],
  ["Bir saniye bekle.", "pause"],
  ["Son soruyu tekrar söyler misin?", "repeat"],
  ["Bu soruyu yeniden okur musunuz?", "repeat"],
  ["Hiçbir fikrim yok.", "hint"],
  ["Hiç bir fikrim yok.", "hint"],
  ["Vazgeçtim, soruyu atla.", "next"],
  ["Tamamdır, hazırım.", "repeat"],
  ["İpucu istemiyorum, cevabım 32.", "answer"],
  ["Bir dakika, cevap otuz iki.", "answer"],
  ["Hiçbir fikrim yoktu ama şimdi cevabım otuz iki.", "answer"],
  ["Tekrar düşündüm, 32 diyorum.", "answer"],
  ["Cevabım otuz iki.", "answer"],
  ["Son soruyu tekrar düşündüm, bence beş.", "answer"],
  ["Biraz düşünmek istiyorum ama 32 olabilir.", "answer"],
  ["Bir dakika.", "answer"],
  ["Hayır.", "answer"],
  ["-7", "answer"],
])("K013 ve 4.5 · %s → %s, iki modda da aynı sayım", (content, action) => {
  const prompt = { ...teacher, content: "Yarış ne kadar sürdü?" };
  const history = [prompt, user(content)];
  const count = Number(action === "answer");
  expect(qaAction(content, readTeacherDialogue(content, [prompt], "voice", true))).toBe(action);
  expect(qaAnswerCount(history)).toBe(count);
  const oral = oralAssessment(history);
  expect(oral.answers).toBe(count);
  expect(oral.transcript.filter(m => m.role === "user")).toEqual(count ? [user(content)] : []);
});
