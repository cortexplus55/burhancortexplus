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
