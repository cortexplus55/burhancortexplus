// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PracticeTools } from "@/components/chat/realtime/practice-tools";
import { clearWords, readWords, rememberWords } from "@/lib/lab/practice-words";
import { languagePractice } from "@/lib/tutor/realtime/language-practice";
import { practiceExample } from "@/lib/tutor/realtime/practice-examples";
import type { TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";

const owner = vi.hoisted(() => ({ draftScope: "student" }));
vi.mock("@/lib/student/student-shell-context", () => ({ useStudentShellAccount: () => owner }));
afterEach(() => {
  cleanup();
  localStorage.clear();
  owner.draftScope = "student";
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const reply = 'İngilizce “cloud”, Türkçede “bulut” demek. İngilizce "rain", Türkçede "yağmur" demek.';

it("K055 ve 7.2 · havalimanı, restoran, üçer ipucu ve serbest konuşma aynı kartları çoğaltmaz", () => {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "on");
  const lines: TranscriptUpdate[] = [];
  const ui = render(<></>);
  const send = vi.fn();
  const next = (text: string, answer?: string) => {
    const sample = practiceExample(lines, text, true);
    const response = answer ?? sample?.map(row => row.text).join(" ");
    if (!response) throw new Error("Diyalog adımı bulunamadı");
    const id = lines.length;
    lines.push({ role: "user", text, final: true, id: "u" + id },
      { role: "assistant", text: response, final: true, id: "a" + id });
    const practice = languagePractice(lines)!;
    ui.rerender(<PracticeTools lines={[...lines]} practice={practice} send={send} />);
    return { sample, practice };
  };
  for (const [command, scene] of [
    ["İngilizce havalimanı diyaloğu yapalım.", "Havalimanı"],
    ["Restoran rolüne geç", "Restoran"],
  ]) {
    expect(next(command).practice.scene).toBe(scene);
    next("Türkçe ipucu ver.");
    next("Bir ipucu daha.");
    expect(next("Biraz daha yardım et.").sample?.map(part => part.speed)).toEqual([0.9, 1]);
  }
  expect(readWords("student").map(item => item.front).sort()).toEqual(["bread", "passport", "soup", "ticket"]);
  expect(next("Serbest sohbete geç", "What should we discuss?").practice.scene).toBe("Serbest sohbet");
  next("Hava durumuyla ilgili iki kelime öğret.", reply);
  next("Tekrar et.", reply);
  expect(readWords("student").map(item => item.front).sort()).toEqual(["bread", "cloud", "passport", "rain", "soup", "ticket"]);
  expect(send).not.toHaveBeenCalled();
  expect(readWords("other")).toHaveLength(0);
});

it("K055 · serbest konuşmada yalnız son kesin öğretmen yanıtından iki kart çıkarır", () => {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "on");
  const start: TranscriptUpdate = { role:"user", text:"İngilizce konuşma pratiği yapalım", id:"u1", final:true };
  const free: TranscriptUpdate = { ...start, text:"Serbest sohbete geç", id:"u2" };
  const practice = languagePractice([start, free])!;
  expect(practice.instruction).toContain("İngilizce “hedef kelime”");
  const answer: TranscriptUpdate = { role:"assistant", text:reply, id:"a2", final:true };
  const send = vi.fn();
  const draw = (...lines: TranscriptUpdate[]) => <PracticeTools practice={practice} lines={[start,...lines]} send={send}/>;
  const ui = render(draw({ ...free, text:reply }));
  ui.rerender(draw(free, { ...answer, final:false }));
  ui.rerender(draw(free, { ...answer, interrupted:true }));
  ui.rerender(draw(free, { ...answer, uncertain:true }));
  ui.rerender(draw({ ...free, uncertain:true }, answer));
  expect(localStorage.length).toBe(0);
  ui.rerender(draw(free, answer));
  ui.rerender(draw(free, { ...answer, id:"a3" }));
  expect(readWords("student")).toMatchObject([
    { language:"İngilizce", front:"cloud", back:"bulut" },
    { language:"İngilizce", front:"rain", back:"yağmur" },
  ]);
  expect(JSON.stringify(localStorage)).not.toMatch(/sohbete|Türkçede|demek|a2/);
  expect(send).not.toHaveBeenCalled();
  owner.draftScope = "other";
  ui.rerender(draw(free, { ...answer, id:"a3" }));
  expect(readWords("other")).toEqual([]);
  expect(clearWords("student")).toBe(true);
  expect(readWords("student")).toEqual([]);
});

it("dil etiketini, yazımı ve eski sözlüğü korur", () => {
  rememberWords("s","İngilizce","İngilizce “ticket”, Türkçede “yol” demek.");
  rememberWords("s","Almanca","Almanca “Straße”, Türkçede “sokak” demek.");
  rememberWords("s","Fransızca","Fransızca “école”, Türkçede “okul” demek.");
  rememberWords("s","İspanyolca","İspanyolca “niño”, Türkçede “çocuk” demek.");
  rememberWords("s","İngilizce","İngilizce “red”, Türkçede “kırmızı” demek.");
  rememberWords("s","İspanyolca","İspanyolca “red”, Türkçede “ağ” demek.");
  expect(readWords("s").map(c=>[c.language,c.front,c.back])).toEqual([
    ["İngilizce","ticket","bilet"], ["Almanca","Straße","sokak"], ["Fransızca","école","okul"],
    ["İspanyolca","niño","çocuk"], ["İngilizce","red","kırmızı"], ["İspanyolca","red","ağ"],
  ]);
});

it.each([
  "Cloud. Rain. Bunu söyleyebilirsin.",
  "Fransızca “nuage”, Türkçede “bulut” demek.",
  "İngilizce “cloud”, Türkçede “bulut” demek mi?",
  "İngilizce “cloud”, Türkçede “bulut” demek değil.",
  "İngilizce “cloud”, Türkçede “bulut” demek. Pardon, yanlış söyledim.",
  "İngilizce “cloud”, Türkçede “bulut” demek. İngilizce “cloud”, Türkçede “masa” demek.",
  "İngilizce “Ada”, Türkçede “ada” demek.",
  "İngilizce “sky”, Türkçede “açık gökyüzü” demek.",
  "İngilizce “private@example.com”, Türkçede “adres” demek.",
  "İngilizce “pin1234”, Türkçede “şifre” demek.",
])("tanım dışı veya belirsiz yanıtı saklamaz · %s", text => {
  expect(rememberWords("s","İngilizce",text)).toBe(0);
  expect(localStorage.length).toBe(0);
});

it("tekrar aynı kartın ömrünü uzatmaz, süresi dolunca cihazdan kaldırılır", () => {
  vi.useFakeTimers();
  const now = Date.now();
  expect(rememberWords("","İngilizce",reply)).toBeNull();
  expect(rememberWords("s","İngilizce",reply)).toBe(2);
  vi.setSystemTime(now + 86400000);
  expect(rememberWords("s","İngilizce",reply)).toBe(2);
  vi.setSystemTime(now + 7 * 86400000);
  expect(readWords("s")).toEqual([]);
  expect(JSON.stringify(localStorage)).not.toContain("cloud");
});

it("cihazdaki bozuk çiftleri eler, önceki sürümün sözlük kartlarını korur", () => {
  const time = Date.now();
  const word = { language:"İngilizce", front:"cloud", back:"bulut", time };
  localStorage.setItem("cp:practice-words:1:s", JSON.stringify({
    "İngilizce-flight": time,
    learned: [null, { ...word, language:"başka" }, { ...word, front:12 }, { ...word, back:"özel metin" },
      { ...word, time:time+86400000 }, { ...word, front:"flight" }],
  }));
  expect(readWords("s")).toMatchObject([{ front:"flight", back:"uçuş" }]);
  expect(JSON.stringify(localStorage)).not.toContain("özel metin");
});

it.each([
  ["İngilizce", "Where is the train station?", "train", "tren", "station", "istasyon"],
  ["Almanca", "Der Zug steht am Bahnhof.", "Zug", "tren", "Bahnhof", "tren istasyonu"],
  ["Fransızca", "Le train arrive à la gare.", "train", "tren", "gare", "tren istasyonu"],
  ["İspanyolca", "El tren llega a la estación.", "tren", "tren", "estación", "istasyon"],
] as const)("K055 · %s serbest konuşmada iki sözcüğü tekrarsız ve doğrulanmış anlamla kaydeder",
(language, text, first, a, second, b) => {
  expect(rememberWords("s", language, text)).toBe(2);
  expect(rememberWords("s", language, text)).toBe(2);
  expect(readWords("s")).toEqual(expect.arrayContaining([
    expect.objectContaining({ language, front: first, back: a }),
    expect.objectContaining({ language, front: second, back: b }),
  ]));
  expect(JSON.stringify(localStorage)).not.toContain(text);
});

it("K055 · uydurma karşılığı ve başka dilin tanımını kartlara almaz", () => {
  const wrong = "İngilizce “cloud”, Türkçede “çorap” demek.";
  expect(rememberWords("s", "İngilizce", wrong)).toBe(0);
  expect(rememberWords("s", "İngilizce", "İspanyolca “menu”, Türkçede “menü” demek.")).toBe(0);
  expect(rememberWords("s", "İngilizce", "İngilizce “zzzzza”, Türkçede “çorap” demek.")).toBe(0);
  expect(rememberWords("s", "İngilizce", "İngilizce “ticket”, Türkçede “yol” demek mi?")).toBe(0);
  expect(rememberWords("s", "İngilizce", "İngilizce “ticket”, Türkçede “yol” demek. Pardon, yanlış söyledim.")).toBe(0);
  expect(rememberWords("s", "İngilizce", reply)).toBe(2);
  expect(readWords("s")[0]).toMatchObject({front:"cloud",back:"bulut"});
});

it("K055 · eski cihaz kaydından yanlış anlamı geri getirmez, tekrar ömrü uzatmaz", () => {
  vi.useFakeTimers();
  const time = Date.now();
  localStorage.setItem("cp:practice-words:1:s", JSON.stringify({
    learned: [{language:"İngilizce", front:"cloud", back:"masa", time},
      {language:"Almanca", front:"Bahnhof", back:"istasyon", time}],
  }));
  expect(readWords("s")).toMatchObject([{language:"Almanca",front:"Bahnhof",back:"tren istasyonu"}]);
  vi.setSystemTime(time + 86400000);
  expect(rememberWords("s", "Almanca", "Bahnhof")).toBe(1);
  vi.setSystemTime(time + 7 * 86400000);
  expect(readWords("s")).toEqual([]);
  expect(JSON.stringify(localStorage)).not.toContain("Bahnhof");
});

it("K055 · cihaz depolamayı reddettiğinde kart yazılmış gibi göstermez ve tekrar ücretli istek göndermez", () => {
  const intro = {role:"user",text:"İngilizce konuşalım",id:"1",final:true} as const;
  const practice = languagePractice([intro])!;
  const send = vi.fn();
  const denied = vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new DOMException("blocked","SecurityError");});
  try {
    const ui = render(<PracticeTools lines={[intro,{role:"assistant",text:reply,id:"2",final:true}]} practice={practice} send={send}/>);
    expect(ui.getByRole("status").textContent).toBe("Kartlar kaydedilemedi");
    expect(readWords("student")).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  } finally { denied.mockRestore(); }
});
