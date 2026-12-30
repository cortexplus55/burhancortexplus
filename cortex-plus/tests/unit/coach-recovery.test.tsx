// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExamNodeCoach, type CoachMessage } from "@/components/parity/exam-node-coach";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/paywall/credit-gate", () => ({ CreditGate: () => null }));
vi.mock("@/components/markdown", () => ({ Markdown: ({ content }: { content: string }) => <p>{content}</p> }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Coach({ index = 0, used }: { index?: number; used: () => void }) {
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  return <ExamNodeCoach prepId="p" nodeId="n" itemText="Örnek soru" returnPath="/"
    questionIndex={index} onUsed={used} messages={messages} onMessagesChange={setMessages} />;
}
function ask(text: string) {
  const input = screen.getByRole("textbox") as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
  return input;
}

it.each([402, 503, 200])("başarısız istek hayalet bir tur veya ipucu oluşturmaz (%i)", async status => {
  const send = vi.fn().mockResolvedValueOnce(Response.json({}, { status }))
    .mockResolvedValueOnce(Response.json({ reply: "İlk adımı düşün." }));
  vi.stubGlobal("fetch", send);
  const used = vi.fn();
  render(<Coach used={used} />);
  const input = ask("Tek ipucu ver");
  await waitFor(() => expect(input.value).toBe("Tek ipucu ver"));
  expect(used).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
  await screen.findByText("İlk adımı düşün.");
  expect(JSON.parse(send.mock.calls[1][1].body).messages).toEqual([{ role: "user", content: "Tek ipucu ver" }]);
  expect(used).toHaveBeenCalledTimes(1);
});

it("ilk soru beklerken ikincisi yanıt alır ve koruyucu mesaj ipucu sayılmaz", async () => {
  let finish!: (response: Response) => void;
  const send = vi.fn().mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({ reply: "Destek yanıtı", safety: "support" }));
  vi.stubGlobal("fetch", send);
  const used = vi.fn();
  const { rerender } = render(<Coach index={0} used={used} />);
  ask("Birinci yardım");
  rerender(<Coach index={1} used={used} />);
  ask("İkinci yardım");
  await screen.findByText("Destek yanıtı");
  expect(used).not.toHaveBeenCalled();
  await act(async () => finish(Response.json({ reply: "Birinci ipucu" })));
  expect(screen.queryByText("Birinci ipucu")).toBeNull();
  rerender(<Coach index={0} used={used} />);
  await screen.findByText("Birinci ipucu");
  expect(used).toHaveBeenCalledTimes(1);
});

it("ağ kesildiğinde yeni yazıyı korur ve klavye sözcük seçerken göndermez", async () => {
  let fail!: () => void;
  const send = vi.fn(() => new Promise<Response>((_, reject) => { fail = () => reject(new Error("ağ")); }));
  vi.stubGlobal("fetch", send);
  render(<Coach used={vi.fn()} />);
  const input = ask("Soru");
  fireEvent.change(input, { target: { value: "Yeni taslak" } });
  await act(async () => fail());
  expect(input.value).toBe("Yeni taslak");
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(send).toHaveBeenCalledTimes(1);
});

it("K029 · önceki sayfa açılınca en yeni mesajın altında kalmaz, taslak korunur", () => {
  const latest: CoachMessage = {role:"assistant",content:"Son açıklama"};
  const view = (messages:CoachMessage[]) => <ExamNodeCoach prepId="p" embedded
    review={{examId:"e",reviewId:"r",questionId:"q"}} returnPath="/" questionIndex={0}
    messages={messages} onMessagesChange={vi.fn()} />;
  const {rerender} = render(view([latest]));
  const log = screen.getByRole("list");
  const input = screen.getByRole("textbox") as HTMLTextAreaElement;
  fireEvent.change(input,{target:{value:"Bir de şunu soracağım"}});
  Object.defineProperties(log,{scrollHeight:{value:500},clientHeight:{value:100}});
  log.scrollTop=400;
  rerender(view([{role:"user",content:"İlk soru"},latest]));
  expect(log.scrollTop).toBe(0);
  expect(input.value).toBe("Bir de şunu soracağım");
});
