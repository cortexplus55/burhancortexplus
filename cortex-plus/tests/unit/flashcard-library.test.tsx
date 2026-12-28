// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FlashcardLibrary } from "@/components/learning/flashcard-deck";

afterEach(cleanup);

const decks = [
  { id: "a", title: "Hücre", cards: [{ id: "1", front: "Mitokondri", back: "Enerji" }] },
  { id: "b", title: "Doku", cards: [{ id: "2", front: "Epitel", back: "Örtü" }] },
];

describe("çalışma kartları kütüphanesi", () => {
  it("desteleri ızgarada tutar; seçilince iki değerlendirme seçeneği gösterir", () => {
    render(<FlashcardLibrary decks={decks} />);
    expect(screen.queryByText("Tekrar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Hücre/ }));
    expect(screen.getByRole("button", { name: "Tekrar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hatırladım" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Çok Kolaydı" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kartı cevaba çevir" }));
    fireEvent.click(screen.getByRole("button", { name: "Hatırladım" }));
    expect(screen.getByText(/Deste kapandı/)).toBeTruthy();
    expect(screen.getByText(/Hatırladım: 1/)).toBeTruthy();
  });
});

it("K050 · iki kart sonra tekrar eder, yeniden gösterilen kartı ikinci kez saymaz", () => {
  const cards = Array.from({length:4}, (_, i) => ({id:String(i), front:"Soru " + i, back:"Cevap " + i}));
  render(<FlashcardLibrary decks={[{id:"d", title:"Fizik", cards}]} />);
  const flip = () => fireEvent.click(screen.getByRole("button", {name:"Kartı cevaba çevir"}));
  function grade(right: boolean) {
    flip();
    const back = screen.getByRole("button", {name:"Kartı soruya çevir"});
    fireEvent.touchStart(back, {touches:[{clientX:100,clientY:100}]});
    fireEvent.touchEnd(back, {touches:[],changedTouches:[{clientX:right ? 180 : 20,clientY:105}]});
  }
  expect(screen.getByRole("button", {name:/Dinle/})).toBeTruthy();
  grade(false); grade(true); grade(true);
  expect(screen.getByText("Soru 0")).toBeTruthy();
  grade(true);
  expect(screen.getByText("Soru 3")).toBeTruthy();
  grade(true);
  expect(screen.getByText(/Tekrar: 1 · Hatırladım: 3/)).toBeTruthy();
});

it("6.10 · yalnız seçilen kartı önizler, cevapları açık seçimle ekler", () => {
  render(<FlashcardLibrary decks={[{id:"d",title:"Fizik",cards:decks.flatMap(row => row.cards)}]} />);
  fireEvent.click(screen.getByText("PDF için seç"));
  expect(screen.queryByTitle("PDF önizlemesi")).toBeNull();
  fireEvent.click(screen.getByLabelText(/Kart 2/));
  const frame = screen.getByTitle("PDF önizlemesi") as HTMLIFrameElement;
  fireEvent.load(frame);
  const contents = () => frame.contentDocument!.body.textContent;
  expect(contents()).toContain("Epitel");
  expect(contents()).not.toMatch(/Örtü|Mitokondri|Enerji/);
  fireEvent.click(screen.getByLabelText("Cevapları ekle"));
  expect(contents()).toContain("Örtü");
  fireEvent.click(screen.getByLabelText("Cevapları ekle"));
  expect(contents()).not.toContain("Örtü");
});
