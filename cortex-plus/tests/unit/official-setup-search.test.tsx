// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OfficialSetupFlow } from "@/components/parity/official-setup-flow";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each([["8. sınıf", "LGS"], ["Ortaokul", "LGS"], ["12. sınıf", "YKS"], [null, "YKS"]])(
  "K037 · sınıf %s için önce %s, başka sınavı arayınca tek seçimle dersler", async (grade, first) => {
    const fetchTree = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ subjects: [], exam: "lgs" }) });
    vi.stubGlobal("fetch", fetchTree);
    const { container } = render(<OfficialSetupFlow initialExam={null} gradeLevel={grade} />);
    expect(container.querySelector(".osf-card")?.textContent).toContain(first);
    expect(container.querySelectorAll(".osf-card")).toHaveLength(8);
    const search = screen.getByRole("searchbox", { name: "Sınav ara" });
    fireEvent.change(search, { target: { value: "bulunamayan sınav" } });
    expect(screen.getByRole("link", { name: "Kendi dersimle başla" }).getAttribute("href")).toBe("/deneme-sinavlari/olustur?mod=sinav");
    fireEvent.change(search, { target: { value: "Liselere Gecis" } });
    expect(container.querySelectorAll(".osf-card")).toHaveLength(1);
    expect(fetchTree).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^LGS/ }));
    await screen.findByText("LGS dersleri hazır");
    expect(fetchTree).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/curriculum\/setup\?sinav=lgs/));
  });

it("K037 · cihaz içi dikte sınavı bulur, kendiliğinden seçmez ve aramayı sunucuya göndermez", async () => {
  const net = vi.fn();
  vi.stubGlobal("fetch", net);
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  class Speech {
    static available = vi.fn().mockResolvedValue("available");
    local = false;
    get processLocally() { return this.local; }
    set processLocally(value: boolean) { this.local = value; }
    onresult?: (event: unknown) => void;
    start() {
      expect(this.processLocally).toBe(true);
      this.onresult?.({ results: [[{ transcript: "L G S" }]] });
    }
    abort = vi.fn();
  }
  vi.stubGlobal("SpeechRecognition", Speech);
  const { container } = render(<OfficialSetupFlow initialExam={null} />);
  await act(async () => fireEvent.click(screen.getByText("Sesle ara · cihazda")));
  expect(container.querySelectorAll(".osf-card")).toHaveLength(1);
  expect(screen.getByRole("button", { name: /^LGS/ })).toBeTruthy();
  expect(net).not.toHaveBeenCalled();
});

it("mikrofon yoksa konuşma hizmetini çağırmaz, yazılı arama çalışır", async () => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  class Speech {
    static available = vi.fn().mockResolvedValue("available");
    get processLocally() { return true; }
    start = vi.fn();
    abort = vi.fn();
  }
  vi.stubGlobal("SpeechRecognition", Speech);
  const enumerateDevices = vi.fn().mockResolvedValue([{ kind: "audiooutput" }]);
  vi.stubGlobal("navigator", { mediaDevices: { enumerateDevices } });
  render(<OfficialSetupFlow initialExam={null} />);
  await act(async () => fireEvent.click(screen.getByText("Sesle ara · cihazda")));
  expect(enumerateDevices).toHaveBeenCalledOnce();
  expect(Speech.available).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toContain("Sınav adını yazabilirsin");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "LGS" } });
  expect(screen.getByRole("button", { name: /^LGS/ })).toBeTruthy();
});
