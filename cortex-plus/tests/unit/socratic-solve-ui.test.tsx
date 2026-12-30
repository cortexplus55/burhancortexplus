// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SolutionView } from "@/components/learning/question-solver";
import type { SolveDone } from "@/lib/solve/solve-client";
import { parseSolution, solutionIssues } from "@/lib/solve/question-solver";
import { passQuestion, takeQuestion } from "@/lib/solve/solve-handoff";

afterEach(cleanup);

const done: SolveDone = {
  kind: "done",
  solution: {
    readable: true,
    subject: "Matematik",
    question: "2x + 6 = 14 ise x kaçtır?",
    options: [],
    kind: "open",
    intro: "Denklemi sadeleştir.",
    given: ["2x + 6 = 14"],
    asked: "x",
    steps: [
      { math: "2x = 8", say: "6'yı karşıya geçirdik." },
      { math: "x = 4", say: "İki tarafı 2'ye böldük." },
    ],
    answer: { value: "4", text: "x = 4" },
    optionsWhy: [],
    trap: "",
    tip: "",
    check: "",
  },
  status: "checked",
  verifying: false,
  agreed: true,
  ms: 8000,
};

describe("fotoğraftan çözüm Sokratik kalkan", () => {
  it("hints_first ile ipucu açık, cevap ve adımlar kapalı başlar", () => {
    render(<SolutionView phase={done} initialTutorStyle="hints_first" />);
    expect(screen.getByRole("tab", { name: /Sokratik/ })).toBeTruthy();
    // Canlı Defter (30 Kasım 2026): ipucu satırı kelime kelime yazıldığı için metin satırın bütününden okunur.
    expect(document.querySelector(".cp-solver-hintline")?.textContent).toContain("Denklemi sadeleştir");
    expect(screen.getByRole("button", { name: "Çözüm Adımlarını Göster" })).toBeTruthy();
    expect(document.querySelector(".cp-solver-answer--locked")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Çözüm Adımlarını Göster" }));
    expect(screen.getByText(/Mantığı/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sonraki adım" }));
    expect(document.querySelector(".cp-solver-answer--locked")).toBeNull();
  });

  it("doğrudan çözümde tam görünüm açılır; tartışma öğretmen sohbetine gider", () => {
    render(<SolutionView phase={done} initialTutorStyle="direct_solve" />);
    expect(screen.queryByRole("button", { name: "Çözüm Adımlarını Göster" })).toBeNull();
    expect(screen.getByText("Doğru cevap")).toBeTruthy();
    // 30 Kasım 2026: "Çift AI Sağlaması Yapıldı" yerine sade ad.
    expect(screen.getByText(/Çift Kontrollü Çözüm/)).toBeTruthy();
    expect(screen.queryByText(/Çift AI/)).toBeNull();
    expect(screen.getByRole("link", { name: /Öğretmene Sor/ }).getAttribute("href")).toBe("/ogretmen");
  });
});

it("K045 · kilitliyken yalnız soru ve öğrencinin düşüncesi, açık çözümde adımlar gider", () => {
  let prompt = "";
  render(<SolutionView phase={done} initialTutorStyle="hints_first" studentNote="Neden çıkardık?"
    onDiscuss={value => { prompt = value; }} />);
  const ask = () => fireEvent.click(screen.getByRole("button", {name: /Öğretmene Sor/}));
  ask();
  expect(prompt).toContain("Neden çıkardık?");
  expect(prompt).toContain(done.solution.question);
  expect(prompt).not.toContain("x = 4");
  expect(prompt).not.toContain("2x = 8");
  fireEvent.click(screen.getByRole("button", { name: "Çözüm Adımlarını Göster" }));
  ask();
  expect(prompt).not.toContain("x = 4");
  fireEvent.click(screen.getByRole("button", { name: "Sonraki adım" }));
  ask();
  expect(prompt).toContain("x = 4");
});

it("K045 · geçerli ama adımı olmayan çözüm açık istek olmadan yanıtı göstermez", () => {
  const solution = parseSolution({
    readable:true, subject:"Türkçe", question:"Eş anlamlı sözcüğü seç.", steps:[],
    options:[{letter:"A",text:"kısa"},{letter:"B",text:"dar"}], answer:{letter:"B",text:"dar"},
  });
  expect(solution?.readable).toBe(true);
  expect(solutionIssues(solution!)).toEqual([]);
  render(<SolutionView phase={{...done,solution:solution!}} initialTutorStyle="hints_first" />);
  expect(document.querySelector(".cp-solver-answer-value")?.textContent).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Cevabı göster" }));
  expect(document.querySelector(".cp-solver-answer-value")?.textContent).toContain("B");
});

it("K045 · tahta ve öğretmen aktarımı doğru hesap ve dersle yalnız bir kez okunur", () => {
  const turn = {to:"board",account:"a",prepId:"p",text:"soru",solution:"çözüm"} as const;
  passQuestion(turn);
  expect(takeQuestion("board","b","p")).toBeNull();
  expect(takeQuestion("board","a","p")).toBeNull();
  passQuestion(turn);
  expect(takeQuestion("teacher","a","p")).toBeNull();
  passQuestion(turn);
  expect(takeQuestion("board","a","başka")).toBeNull();
  passQuestion(turn);
  expect(takeQuestion("board","a","p")).toMatchObject(turn);
  expect(takeQuestion("board","a","p")).toBeNull();
});

vi.mock("@/lib/student/student-shell-context", () => ({ useStudentShellAccount: () => ({ draftScope:"scope" }) }));
vi.mock("@/lib/board/audio-loader", () => ({ primeBoardAudio: vi.fn() }));

it("K045 · iki gerçek düğme kilitte sonucu taşımaz, açık çözüm tahtaya tam aktarılır", () => {
  render(<SolutionView phase={done} studentNote="Neyi çıkarmalıyım?" initialTutorStyle="hints_first" />);
  const transfer = (to: "board" | "teacher") => {
    fireEvent.click(document.querySelector(to === "board" ? "[data-board-solution]" : ".cp-solver-discuss")!);
    return takeQuestion(to,"scope");
  };
  for (const destination of ["board","teacher"] as const) {
    const draft = transfer(destination);
    expect(draft?.text).toContain(done.solution.question);
    expect(draft?.text).toContain("Neyi çıkarmalıyım?");
    expect(draft?.solution).toBeUndefined();
    expect(draft?.text).not.toMatch(/2x = 8|x = 4/);
  }
  fireEvent.click(screen.getByRole("button", {name:"Çözüm Adımlarını Göster"}));
  fireEvent.click(screen.getByRole("button", {name:"Sonraki adım"}));
  expect(transfer("board")?.solution).toMatch(/2x = 8[\s\S]*x = 4/);
});
