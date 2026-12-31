import { expect, it } from "vitest";
import { languagePractice, practiceHistory } from "@/lib/tutor/realtime/language-practice";
import { VOICE_HISTORY_TURNS } from "@/lib/tutor/realtime/config";
import { buildVoiceMessages } from "@/lib/tutor/realtime-instructions";
const user = (text: string) => ({ role: "user" as const, text });
const start = user("İngilizce konuşma pratiği yapalım.");
const help = user("İpucu ver.");

it("K055 · konuşmak istemek ile rolü reddetmeyi ayırır", () => {
  expect(languagePractice([user("İngilizce konuşma pratiği yapmak istiyorum")])?.active).toBe(true);
  expect(languagePractice([user("İngilizce konuşma pratiği yapmak istemiyorum")])).toBeNull();
  expect(languagePractice([user("İngilizce havalimanı diyaloğu yapmak istemiyorum")])).toBeNull();
  expect(languagePractice([start, user("Pratik yapma")])).toBeNull();
});

it("K055 · uzun görüşmede etkin rolü korur, çıkış ya da konu değişiminden sonra geri getirmez", () => {
  const turns = [user("Önceki özel ders"), user("İngilizce havalimanı diyaloğu yapalım"),
    user("A2 seviyesinde konuşalım"), user("Düzeltmeleri sona bırak"), user("Restoran rolüne geç"),
    ...Array.from({length:15}, () => [user("One coffee please."), {role:"assistant" as const,text:"Of course."}]).flat()];
  const history = practiceHistory(turns, VOICE_HISTORY_TURNS);
  expect(history).toHaveLength(VOICE_HISTORY_TURNS);
  expect(history).not.toContain(turns[0]);
  expect(history.at(-1)).toBe(turns.at(-1));
  const ask = (userText:string) => buildVoiceMessages({instructions:"Ders",seedHistory:[],history,userText})[0].content;
  expect(ask("Türkçe ipucu ver")).toContain("anahtar kelime");
  expect(ask("Türkçe ipucu ver")).toContain("garsonsun");
  expect(ask("Serbest sohbete geç")).toContain("A2");
  expect(ask("Serbest sohbete geç")).toContain("Şimdi düzeltme yapmadan");
  expect(ask("Pratiği bitir")).toContain("doğrulanmış hataları");
  for (const command of ["Pratiği bitir","Python anlat"]) {
    const ended = [...turns,user(command),user("Devam et")];
    expect(practiceHistory(ended,VOICE_HISTORY_TURNS)).toEqual(ended.slice(-VOICE_HISTORY_TURNS));
    expect(languagePractice(practiceHistory(ended,VOICE_HISTORY_TURNS))).toBeNull();
  }
});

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

it("7.2 · konuşma dilindeki ardışık ipuçları, aradaki belirsiz ses ve yeni öğrenci cümlesi", () => {
  const turns = [user("İngilizce havalimanı diyaloğu yapalım."), user("Bilge, bana Türkçe bir ipucu verir misin?"),
    { ...user("Ticket"), uncertain:true }, user("Biraz daha yardım eder misin?")];
  expect(languagePractice(turns)?.instruction).toContain("yalnız başlangıcını");
  expect(languagePractice([...turns, user("Bir ipucu daha, lütfen.")])?.instruction).toContain("doğal hızda");
  expect(languagePractice([...turns, user("My ticket"), help])?.instruction).toContain("anahtar kelime");
  expect(languagePractice([...turns, user("İpucu verme")])?.chips[0]).toBe("Anahtar kelimeler");
});

it("7.3 · başka dildeki sohbeti İngilizce düzeltme örneğiyle yönlendirmez", () => {
  for (const language of ["Almanca", "Fransızca", "İspanyolca"]) {
    const response = languagePractice([user(language + " konuşalım"), user("Hemen düzelt")]);
    expect(response?.instruction).toContain("anlamı değiştiren");
    expect(response?.instruction).not.toContain("I’m bored");
  }
});

it("K054 · ara verilen pratiğe açık dönüşte rol ve seviye kalır, bitirilen veya farklı dildeki seçim taşınmaz", () => {
  const history = [start,user("Restoran rolüne geç"),user("A2 seviyesinde konuşalım"),user("Düzeltmeleri sona bırak")];
  const resume = user("İngilizce pratiğine dön");
  const pause = user("Faiz artarsa ne olur?");
  expect(languagePractice([...history,pause])).toBeNull();
  expect(languagePractice([...history,pause,resume])).toMatchObject({active:true,scene:"Restoran",level:"A2",defer:true});
  for (const next of [[pause,user("Almanca pratiğine dön")],[pause,start],[user("Pratiği bitir"),pause,resume],[pause,user("Pratik yapmak istemiyorum"),resume]]) {
    expect(languagePractice([...history,...next])).toMatchObject({scene:null,level:"",defer:false});
  }
});
