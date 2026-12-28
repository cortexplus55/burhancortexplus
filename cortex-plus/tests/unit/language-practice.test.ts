import { expect, it } from "vitest";
import { languagePractice } from "@/lib/tutor/realtime/language-practice";
import { buildVoiceMessages } from "@/lib/tutor/realtime-instructions";
const user = (text: string) => ({ role: "user" as const, text });
const start = user("İngilizce konuşma pratiği yapalım.");
const help = user("İpucu ver.");

it("öğrenci istemeden açılmaz, yeni cümlede sıfırlanır", () => {
  expect(languagePractice([{ ...start, role:"assistant" }, help])).toBeNull();
  expect(languagePractice([user("İngilizce konuşma pratiği istemiyorum")])).toBeNull();
  expect(languagePractice([start, help, help, user("I have a ticket")])?.chips[0]).toBe("Anahtar kelimeler");
  expect(languagePractice([start, help, user("Derse dön")])).toBeNull();
});

it("ilk istekte tam yanıtı vermez, üçüncü istekte telaffuz eder", () => {
  const message = (history: typeof start[]) => buildVoiceMessages({
    instructions:"Ders", seedHistory:[], history, userText:"İpucu ver",
  })[0].content;
  expect(message([start])).toContain("anahtar kelime");
  expect(message([start, help])).toContain("yalnız başlangıcını");
  expect(message([start, help, help])).toContain("doğal hızda");
  expect(languagePractice([start,user("Cümleyi seslendir")])?.instruction).toContain("anahtar kelime");
});

it("7.3 · konuşma bağlamını, düzeltme zamanını ve doğrulanmış kapanış özetini ayırır", () => {
  const sentence = user("Sıkıldım demek istedim. I'm boring.");
  const defer = user("Düzeltmeleri sona bırak");
  expect(languagePractice([start, sentence])?.instruction).toContain("I’m bored");
  expect(languagePractice([start, defer, sentence])?.instruction).toContain("Şimdi düzeltme yapmadan");
  expect(languagePractice([start, defer, sentence])?.chips).toContain("Cümle bitince düzelt");
  expect(languagePractice([start, defer, user("Cümle bitince düzelt"), sentence])?.instruction).toContain("anlamı değiştiren");
  expect(languagePractice([start, defer, sentence, user("Pratiği bitir")])?.instruction).toContain("doğrulanmış hataları");
  expect(languagePractice([start, user("Pratiği bitir"), user("Ders anlat")])).toBeNull();
  const uncertain = buildVoiceMessages({ instructions:"Ders", seedHistory:[], history:[start],
    userText:sentence.text, uncertain:["boring"] });
  expect(uncertain[0].content).not.toContain("I’m bored");
});
