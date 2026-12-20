// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ExamVoiceTutor } from "@/components/parity/exam-voice-tutor";

const h = vi.hoisted(() => ({
  fetch: vi.fn(), server: vi.fn(), local: vi.fn(), start: vi.fn(), recognizer: vi.fn(),
}));
vi.mock("@/lib/learning/voice-recorder", () => ({
  isRecordingSupported: () => false,
  speakFromServer: h.server, startRecording: h.start, transcribe: vi.fn(),
}));
vi.mock("@/lib/learning/studio-speech", () => ({
  createRecognizer: h.recognizer, speakTurkish: h.local, stopSpeech: vi.fn(),
}));
vi.mock("@/components/paywall/credit-gate", () => ({ CreditGate: () => null }));

const props = {
  prepId: "11111111-1111-4111-8111-111111111111", nodeId: "22222222-2222-4222-8222-222222222222",
  kind: "qa" as const, topicLabel: "Kesirler", difficulty: "orta" as const,
  returnPath: "/deneme-sinavlari/prep", onFinish: vi.fn(),
};
function send(value: string) {
  fireEvent.change(screen.getByLabelText("Cevabını yaz"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
}
const history = () => JSON.parse(h.fetch.mock.calls.at(-1)![1].body).messages;
beforeEach(() => {
  vi.stubGlobal("fetch", h.fetch);
  h.fetch.mockImplementation(async () => Response.json({ reply: "Soru " + h.fetch.mock.calls.length }));
  h.server.mockResolvedValue(null);
  h.local.mockImplementation((_text: string, options: { onEnd: () => void }) => options.onEnd());
  h.recognizer.mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("Hazırlıkta sözlü ders sınırları", () => {
  it("tek açılış yapar, 20 mesajdan sonra da son cevabı taşır ve geçmişi ekranda tutar", async () => {
    render(<StrictMode><ExamVoiceTutor {...props} /></StrictMode>);
    await screen.findByText("Soru 1");
    for (let i = 1; i <= 11; i++) {
      send("Yanıt " + i);
      await screen.findByText("Soru " + (i + 1));
    }
    expect(h.fetch).toHaveBeenCalledTimes(12);
    expect(history()).toHaveLength(20);
    expect(history().at(-1)).toEqual({ role: "user", content: "Yanıt 11" });
    expect(screen.getByText("Soru 1")).toBeTruthy();
    expect(h.server).toHaveBeenCalledTimes(1);
  });

  it("durdurulan turdan sonra yeniden konuşur, gecikmiş yanıtı göstermez", async () => {
    let resolve!: (response: Response) => void;
    h.fetch.mockImplementationOnce(() => new Promise<Response>(done => { resolve = done; }));
    render(<ExamVoiceTutor {...props} />);
    await waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Durdur" }));
    expect(h.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Konuş" }));
    expect(screen.getByText(/Mikrofon bu tarayıcıda yok/)).toBeTruthy();
    send("Somut örnek");
    await screen.findByText("Soru 2");
    await act(async () => resolve(Response.json({ reply: "Eski yanıt" })));
    expect(screen.queryByText("Eski yanıt")).toBeNull();
    expect(h.local).toHaveBeenCalledTimes(1);
  });

  it("yanıt kesilince taslağı saklar, boş cevap ve çift öğrenci sözü eklemez", async () => {
    render(<ExamVoiceTutor {...props} />);
    await screen.findByText("Soru 1");
    h.fetch.mockResolvedValueOnce(Response.json({ reply: " " }));
    send("İpucu");
    await screen.findByDisplayValue("İpucu");
    fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
    await screen.findByText("Soru 3");
    expect(history()).toHaveLength(2);
  });

  it("güvenlik yanıtı ses açmaz ve engellenen ifadeyi sonraki konuşmaya göndermez", async () => {
    render(<ExamVoiceTutor {...props} />);
    await screen.findByText("Soru 1");
    h.fetch.mockResolvedValueOnce(Response.json({ code: "safety_support", message: "Güvenli yanıt" }, { status: 422 }));
    send("Engellenen ileti");
    await screen.findByText("Güvenli yanıt");
    expect(h.local).toHaveBeenCalledTimes(1);
    send("Devam");
    await screen.findByText("Soru 3");
    expect(JSON.stringify(history())).not.toContain("Engellenen ileti");
  });

  it("sunucu sesi kesilince öğretmeni değiştirmez veya mikrofonu açmaz", async () => {
    h.server.mockImplementationOnce(async (_t: string, _s: string, done: () => void) => {
      window.setTimeout(done, 1);
      return { stop: vi.fn() };
    });
    render(<ExamVoiceTutor {...props} />);
    await screen.findByText(/Mikrofon bu tarayıcıda yok/);
    send("Devam");
    await screen.findByText(/Ses kesildi/);
    expect(h.server).toHaveBeenCalledTimes(2);
    expect(h.local).not.toHaveBeenCalled();
    expect(h.recognizer).not.toHaveBeenCalled();
  });
});
