// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import { gradeSectionCheck, sealLessonForPlay, type LessonCheckAnswer } from "@/lib/learning/lesson-play";
import type { LessonV2 } from "@/lib/learning/teaching-standards";

Element.prototype.scrollIntoView = vi.fn();
afterEach(cleanup);

it("ara soruda öğrenci taslağını korur, anahtarı açmadan yeniden yanıta izin verir", async () => {
  const check = { type: "explain" as const, prompt: "Yükseldikçe hava basıncı nasıl değişir?",
    expectedPoints: ["Azalır"], explanation: "Üstteki hava sütununun ağırlığı azalır." };
  const lesson: LessonV2 = { title: "Yükselti ve basınç", overview: "Dağdaki havayı deniz seviyesi ile karşılaştıralım.",
    sections: [{ heading: "Yükselti", body: "Bir dağın zirvesinde olduğumuzu düşünelim.", check }],
    summary: ["İlk nokta", "İkinci nokta", "Üçüncü nokta"] };
  const gradeCheck = vi.fn(async (_index: number, answer: LessonCheckAnswer) => gradeSectionCheck(check, answer));
  render(<ExamLessonSteps lesson={sealLessonForPlay(lesson)} gradeCheck={gradeCheck} onFinish={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Devam et/i }));
  const field = await screen.findByRole("textbox", { name: "Kendi cümlen" });
  const send = () => fireEvent.click(screen.getByRole("button", { name: "Yanıtı kontrol et" }));
  fireEvent.change(field, { target: { value: "İpucu verir misin?" } });
  send();
  expect(await screen.findByText(/Bunu puanlamadım/)).toBeTruthy();
  expect(screen.queryByText(/Üstteki hava/)).toBeNull();
  expect(screen.queryByText(/Yanlış/)).toBeNull();
  expect(screen.getByDisplayValue("İpucu verir misin?")).toBe(field);
  fireEvent.change(field, { target: { value: "Azalır" } });
  send();
  expect(await screen.findByText(/Harika/)).toBeTruthy();
  expect(gradeCheck).toHaveBeenCalledTimes(2);
});

it("yenileme aynı taslağı ve son notu korur, başka üretime taşımaz", async () => {
  const check = { type: "explain" as const, prompt: "Sıcaklık ve basınç nasıl değişir?",
    expectedPoints: ["Sıcaklık artar", "Basınç azalır"], explanation: "Isıtılan kapta iki değişimi ayrı ayrı düşün." };
  const lesson: LessonV2 = { title: "Kapalı kaptaki gaz", overview: "Kabın hacmini hızla büyütürken sıcaklığını artıralım.",
    sections: [{ heading: "Ölçüm", body: "İki ölçü aletini gözlemle.", check }],
    summary: ["İlk nokta", "İkinci nokta", "Üçüncü nokta"] };
  const grade = vi.fn(async (_: number, a: LessonCheckAnswer) => gradeSectionCheck(check, a));
  const mount = (key = "lesson:g1") => render(<ExamLessonSteps positionKey={key} lesson={sealLessonForPlay(lesson)}
    gradeCheck={grade} onFinish={vi.fn()} />);
  const first = mount();
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  const field = () => screen.getByRole("textbox", { name: "Kendi cümlen" });
  const send = () => fireEvent.click(screen.getByRole("button", { name: "Yanıtı kontrol et" }));
  fireEvent.change(field(), { target: { value: "Sıcaklık artar" } });
  send();
  await screen.findByText(/Peki basınç/);
  first.unmount();
  const second = mount();
  expect(screen.getByDisplayValue("Sıcaklık artar")).toBe(field());
  expect(screen.queryByText(/Yanlış/)).toBeNull();
  fireEvent.change(field(), { target: { value: "Sıcaklık artar ve basınç azalır" } });
  send();
  await screen.findByText(/Harika/);
  second.unmount();
  const last = mount();
  expect(screen.getByText(/Harika/)).toBeTruthy();
  expect(grade).toHaveBeenCalledTimes(2);
  last.unmount();
  sessionStorage.setItem("lesson:g2", "bozuk");
  mount("lesson:g2");
  expect(screen.queryByText(/Harika/)).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  sessionStorage.removeItem("lesson:g1");
  sessionStorage.removeItem("lesson:g2");
});
