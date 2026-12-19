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
