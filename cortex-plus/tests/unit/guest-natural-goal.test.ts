import { expect, it } from "vitest";
import { parseGuestGoal } from "@/lib/platform/guest-goal";
import { samplePlan, sampleSetup, sampleStartHref } from "@/lib/platform/guest-plan-transfer";
import type { GuestDraft } from "@/lib/platform/guest-lesson";

it.each([
  ["10. sınıf fizik yazılıma çalışıyorum","s10","physics","10. sınıf"],
  ["Onuncu sınıf fizik yazılıma çalışıyorum","s10","physics","10. sınıf"],
  ["On birinci sınıf matematik yazılısı","s11","math","11. sınıf"],
  ["Yedinci sınıf İngilizce yazılısı","s7","english","7. sınıf"],
  ["8'inci sınıf matematik yazılısı","s8","math","8. sınıf"],
])("K004 · %s", (text, detail, sample, gradeLevel) => {
  const target = parseGuestGoal(text);
  expect(target).toEqual({goal:"okul",detail,sample});
  const state = samplePlan(target as GuestDraft);
  expect(sampleSetup(state.status,"hazir")).toMatchObject({gradeLevel,profileGoal:"Okul sınavları",curriculum:true});
});

it("belirgin sınavsız hedefte sınıf ve PDF sınav yolu açmaz", () => {
  for (const text of ["10. sınıf fizik PDF'imle sınavsız çalışacağım","Sınavım yok, fizik notlarımı yükleyeceğim"]) {
    const target = parseGuestGoal(text) as GuestDraft;
    expect(target).toEqual({goal:"genel",detail:"",sample:"physics"});
    expect(sampleStartHref(target,"notlar")).toMatch(/^\/ogretmen\?.*gonder=dosya/);
    expect(sampleSetup(samplePlan(target).status,"hazir")).toBeNull();
  }
});

it("birbiriyle uyumlu sınav adlarında dersi korur, çelişkili sınıfları tahmin etmez", () => {
  expect(parseGuestGoal("YKS TYT fizik")).toMatchObject({goal:"yks",detail:"tyt",sample:"physics"});
  expect(parseGuestGoal("TYT ve AYT fizik")).toMatchObject({goal:"yks",detail:"yks",sample:"physics"});
  expect(parseGuestGoal("9. sınıf veya 10. sınıf fizik yazılısı")).toMatchObject({goal:"okul",detail:"",sample:"physics"});
});
