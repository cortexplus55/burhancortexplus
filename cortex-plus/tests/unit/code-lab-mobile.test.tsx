// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/components/chat/realtime/code-lab";
import { RealtimeCallBoard } from "@/components/chat/realtime/realtime-call-board";
import { examples, runLesson, type Language } from "@/lib/lab/code-lab";
import { readProject } from "@/lib/lab/code-draft";

const account = vi.hoisted(() => ({draftScope: "a"}));
vi.mock("@/lib/student/student-shell-context", () => ({useStudentShellAccount: () => account}));
beforeEach(() => vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "on"));
afterEach(() => {
  cleanup();
  localStorage.clear();
  account.draftScope = "a";
  vi.unstubAllEnvs();
});

const input = () => screen.getByRole("textbox", {name: "Kod"}) as HTMLTextAreaElement;
const select = (language: Language) => fireEvent.change(screen.getByLabelText("Dil"), {target: {value: language}});
const edit = (value: string) => fireEvent.change(input(), {target: {value}});
const run = () => fireEvent.click(screen.getByText("Çalıştır"));
function board(prepId = "bir", point = vi.fn()) {
  return <RealtimeCallBoard prepId={prepId}
    board={{key: "same", question: "Python anlat", spoken: "Örneği incele.", card: null, complete: true, automatic: true}}
    onPoint={point} open waiting={false} toggleRef={null} onToggle={vi.fn()} />;
}

const cases = [
  ["Python", "x = 18\nprint(x/0)", "x = 18\nprint(x/3)", "Sıfıra", "6"],
  ["JavaScript", "const x = 5;\nx = 7;", "let x = 5;\nconsole.log(x*3);", "Sabit", "15"],
  ["HTML", "<p>İlk</p>\n<h2>İkinci</p>", "<p>İlk</p>\n<h2>İkinci</h2>", "kapanış", "İkinci"],
  ["CSS", "p {\ncolor: hatalı;\n}", "p {\ncolor: teal;\nfont-size: 17px;\n}", "color", "İlk sayfam"],
] as const;

it("K058 · dört dilde satır, ipucu ve sonuç eşleşir. Düzeltilen dosyalar yalnız kendi hesabı ve dersinde açılır", async () => {
  const point = vi.fn();
  const host = render(board("bir", point));
  await screen.findByLabelText("Kod");
  for (const [language, wrong, fixed, hint, expected] of cases) {
    select(language);
    edit(wrong);
    run();
    const button = screen.getByRole("button", {name: /2\. satır/});
    expect(button.textContent).toContain(hint);
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(input().getAttribute("aria-describedby")).toBe(button.id);
    fireEvent.click(button);
    const field = input();
    expect(document.activeElement).toBe(field);
    expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe(wrong.split("\n")[1]);
    edit(fixed);
    expect(field.hasAttribute("aria-invalid")).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
    run();
    expect(screen.getByRole("status").textContent).toContain(expected);
    if (language === "HTML") expect(screen.getByRole("heading", {name: "İkinci"})).toBeTruthy();
    if (language === "CSS") expect(screen.getByText("İlk sayfam").style.fontSize).toBe("17px");
    expect(point.mock.lastCall![0]).toContain(language + " alıştırması. Örnek çalıştı");
    expect(JSON.stringify(point.mock.calls)).not.toContain(fixed.split("\n")[1]);
  }
  account.draftScope = "b";
  host.rerender(board("bir", point));
  expect((await screen.findByLabelText("Kod") as HTMLTextAreaElement).value).toBe(examples.Python);
  for (const [language] of cases) {
    select(language);
    expect(input().value).toBe(examples[language]);
  }
  account.draftScope = "a";
  host.rerender(board("iki", point));
  expect((await screen.findByLabelText("Kod") as HTMLTextAreaElement).value).toBe(examples.Python);
  expect(readProject("a:iki", "Python")).toBeNull();
  host.unmount();
  render(board("bir", point));
  expect((await screen.findByLabelText("Dil") as HTMLSelectElement).value).toBe("CSS");
  for (const [language, , fixed, , expected] of cases) {
    select(language);
    expect(input().value).toBe(fixed);
    run();
    expect(screen.getByRole("status").textContent).toContain(expected);
  }
  expect(point).toHaveBeenCalledTimes(12);
});

it("7.5 · kapatılmış sonuç, yeniden çalıştırmada güncel ipucuyla açılır", async () => {
  render(board());
  await screen.findByLabelText("Kod");
  edit("# satır\n".repeat(48) + "print(x)");
  run();
  const output = screen.getByText("Sonuç").closest("details")!;
  output.open = false;
  run();
  expect(output.open).toBe(true);
  const error = screen.getByRole("button", {name: /49\. satır/});
  fireEvent.click(error);
  expect(input().value.slice(input().selectionStart, input().selectionEnd)).toBe("print(x)");
});

it("7.5 · sınırı aşan ilk satırı ve kapanmamış CSS bloğunun başladığı satırı işaretler", () => {
  expect(runLesson("Python", "# örnek\n".repeat(80) + "print(1)")).toMatchObject({ok: false, line: 81});
  expect(runLesson("CSS", "p {\ncolor: red;\n}\nh2 {\ncolor: teal;\n\n")).toMatchObject({ok: false, line: 4});
});
