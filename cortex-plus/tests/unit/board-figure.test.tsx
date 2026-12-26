// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BoardFigure } from "@/components/chat/realtime/board-figure";
import type { LessonBoard } from "@/lib/tutor/realtime/live-board";

afterEach(cleanup);

const example: LessonBoard = {
  key: "q",
  question: "Pisagor bağıntısını anlatır mısın?",
  spoken: "Dik kenarlar a ve b. Hipotenüs c.",
  automatic: true,
  card: null,
};

function draw(body: string, title = "Pisagor bağıntısı") {
  render(<BoardFigure board={{ ...example, card: { kind: body.includes("\n") ? "summary" : "formula", id: "1", title, body } }} />);
  return screen.queryByRole("img");
}

describe("Bilge ders tahtasındaki çizim", () => {
  it("görüşmedeki özeti dik açı ve hipotenüsle eşler", () => {
    const figure = draw("Dik kenarlar a ve b\nHipotenüs c\n$a^2+b^2=c^2$");
    expect(figure?.getAttribute("aria-label")).toContain("Dik kenarlar a ve b, hipotenüs c.");
    expect(figure?.textContent).toContain("90°");
  });

  it.each(["$z^{2} = x^{2} + y^{2}$", "x² + y² = z²"])("görünen eşitliğin adlarını kullanır (%s)", formula => {
    const figure = draw(formula, "Pisagor teoremi");
    expect(Array.from(figure!.querySelectorAll("text"), node => node.textContent).slice(0, 3)).toEqual(["x", "y", "z"]);
  });

  it("yalnız sorudan veya konuşmadan çizim uydurmaz", () => {
    render(<BoardFigure board={example} />);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("konu farklıysa aynı ifadeyi üçgen olarak göstermez", () => {
    expect(draw("a²+b²=c²", "Çember denklemi")).toBeNull();
  });

  it.each(["a²+b²=a²", "a²−b²=c²", "a²+b²=c²=1", "Hipotenüs a\na²+b²=c²", "Dik kenarlar x ve y\na²+b²=c²"])(
    "çelişkili veya eksik bir gösterimi çizmez (%s)", formula => expect(draw(formula)).toBeNull(),
  );
});
