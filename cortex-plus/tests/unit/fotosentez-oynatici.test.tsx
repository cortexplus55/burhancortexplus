// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import { lesson } from "@/app/e2e/fotosentez/lesson";
import { lessonV3Schema, v3ToV2 } from "@/lib/learning/lesson-v3";
import { gradeLessonSectionCheck, type LessonCheckAnswer, type CheckGradeVariant } from "@/lib/learning/lesson-play";
import { sealLessonV3ForPlay } from "@/lib/learning/lesson-play-v3";

Element.prototype.scrollIntoView = vi.fn();
const key = "cp:lesson:ornek-ders-1:regresyon";
afterEach(() => { cleanup(); sessionStorage.removeItem(key); });

const original = "Beyaz ışıkta yaprak en çok hangi rengi yansıtır?";
const fresh = "Gün ışığında fotoğraf makinesine yapraktan en fazla hangi renk gelir?";
const full = lessonV3Schema.parse({ ...lesson, screens: [...lesson.screens, {
  heading: "Işığı izle", concept: "Klorofil ve ışık", blocks: [{ type: "check", check: {
    type: "mcq", prompt: original, options: ["Yeşil", "Kırmızı", "Mavi", "Mor"], answerIndex: 0,
    explanation: "Göze daha çok yeşil ışık ulaşır.",
    review: { prompt: fresh, options: ["Mavi", "Kırmızı", "Yeşil", "Mor"], answerIndex: 2 },
  } }],
}] });
const play = sealLessonV3ForPlay(full);
const grade = vi.fn(async (index: number, answer: LessonCheckAnswer, variant?: CheckGradeVariant) =>
  gradeLessonSectionCheck(v3ToV2(full), index, answer, variant ?? "primary", "tr")!);
const mount = () => render(<ExamLessonSteps positionKey={key} lesson={play} onFinish={vi.fn()} gradeCheck={grade} />);
const next = () => fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));

it("iki anlatım serbest, kontrol zorunlu, yanlış ve farklı tekrar yenilemede korunur", async () => {
  const first = mount();
  next();
  await screen.findByText(/Sensöre daha çok/);
  next();
  await screen.findByText(original);
  expect(screen.queryByRole("button", { name: /Devam et/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Kırmızı/ }));
  await screen.findByText(/Yanlış/);
  first.unmount();
  const second = mount();
  expect(screen.getByText(/Yanlış/)).toBeTruthy();
  expect(grade).toHaveBeenCalledTimes(1);
  next();
  fireEvent.click(await screen.findByRole("button", { name: /Başla/ }));
  await screen.findByText(fresh);
  second.unmount();
  mount();
  expect(screen.getByText(fresh)).toBeTruthy();
  expect(screen.queryByText(original)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Yeşil/ }));
  await screen.findByText(/Harika/);
  expect(grade).toHaveBeenLastCalledWith(2, { pick: 2 }, "retry");
});
