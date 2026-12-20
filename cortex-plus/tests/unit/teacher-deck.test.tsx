// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TeacherDeck } from "@/components/chat/realtime/teacher-deck";
import type { DeckState } from "@/lib/tutor/deck-types";

afterEach(cleanup);

const quiz: Extract<DeckState, { status: "ready" }> = {
  status: "ready",
  deck: {
    kind: "true_false", topic: "Kesirler", credits: 3, setId: "set-1",
    cards: [
      { front: "İki çeyrek bir bütündür.", correct: false, back: "Dört çeyrek bir bütün eder." },
      { front: "Bir yarım iki çeyrektir.", correct: true, back: "İki eş parçanın biri yarımdır." },
    ],
  },
};
const button = (name: string) => screen.getByRole("button", { name });

it("hazırlanırken fiyat uydurmaz, hatayı gösterir ve kapatılabilir", () => {
  const dismiss = vi.fn();
  const view = render(<TeacherDeck onDismiss={dismiss} state={{
    status: "loading", kind: "true_false", count: 2, topic: "Kesirler",
  }} />);
  expect(screen.getByRole("status").textContent).toContain("2 kart");
  expect(view.container.textContent).not.toContain("Kredi");
  view.rerender(<TeacherDeck onDismiss={dismiss} state={{ status: "error", message: "Kredin yetersiz." }} />);
  expect(screen.getByRole("alert").textContent).toContain("Kredin yetersiz.");
  fireEvent.click(button("Kartları kapat"));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it("seçimden önce yanıtı ve sonraki soruyu açmaz, klavyeyle ilerler, puanı sıfırlar", () => {
  const { container } = render(<TeacherDeck state={quiz} />);
  expect(screen.getByText("3 Kredi")).toBeTruthy();
  expect(container.textContent).not.toContain("Dört çeyrek");
  fireEvent.keyDown(button("Doğru"), { key: "ArrowRight" });
  expect(container.textContent).not.toContain("Bir yarım");
  fireEvent.click(button("Doğru"));
  expect(document.activeElement?.textContent).toContain("Bu ifade yanlış");
  expect(document.activeElement?.textContent).toContain("Dört çeyrek");
  expect(screen.queryByRole("button", { name: "Yanlış" })).toBeNull();
  fireEvent.keyDown(button("Sonraki kart"), { key: "ArrowRight" });
  expect(document.activeElement?.textContent).toContain("Kart 2 / 2");
  expect(container.textContent).not.toContain("İki eş parçanın");
  fireEvent.click(button("Doğru"));
  expect(screen.getByText("Doğru bildin")).toBeTruthy();
  expect(screen.getByText("2 kartta 1 doğru")).toBeTruthy();
  fireEvent.click(button("Baştan çalış"));
  expect(screen.getByText("Kart 1 / 2")).toBeTruthy();
  fireEvent.click(button("Yanlış"));
  fireEvent.click(button("Sonraki kart"));
  fireEvent.click(button("Doğru"));
  expect(screen.getByText("2 kartta 2 doğru")).toBeTruthy();
});

it("küçük ekranda tek kart sunar, yazı güncellemelerinde yüzünü korur, yeni sette kapatır", () => {
  const cards: DeckState = { status: "ready", deck: {
    ...quiz.deck, setId: "bilgi-1", credits: 0, kind: "flashcards",
    cards: [{ front: "Pay nedir?", back: "Alınan parça sayısı." }],
  } };
  const view = render(<TeacherDeck state={cards} />);
  expect(screen.getByText("0 Kredi")).toBeTruthy();
  expect(view.container.textContent).not.toContain("Alınan parça");
  fireEvent.click(button("Yanıtı göster"));
  view.rerender(<TeacherDeck state={{ ...cards }} />);
  expect(view.container.textContent).toContain("Alınan parça");
  fireEvent.click(button("Gizle"));
  expect(view.container.textContent).not.toContain("Alınan parça");
  fireEvent.click(button("Yanıtı göster"));
  view.rerender(<TeacherDeck state={{ ...cards, deck: { ...cards.deck, setId: "bilgi-2" } }} />);
  expect(view.container.textContent).not.toContain("Alınan parça");
  expect(button("Yanıtı göster").getAttribute("type")).toBe("button");
});

it("boş bir sette yanlış puan veya ölü düğme göstermez", () => {
  render(<TeacherDeck state={{ ...quiz, deck: { ...quiz.deck, cards: [] } }} />);
  expect(screen.getByRole("alert").textContent).toContain("eksik");
  expect(screen.queryByRole("button")).toBeNull();
});
