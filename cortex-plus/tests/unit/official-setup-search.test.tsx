// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { buildSetupTree } from "@/lib/curriculum/official-setup";
import { OfficialSetupFlow, type OfficialSetupBody } from "@/components/parity/official-setup-flow";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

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

it.each(["8. sınıf", "12. sınıf", null])("K037 · %s için yanlış dikteyi düzeltip tek seçimle altı LGS dersine ulaşır", async grade => {
  const tree = buildSetupTree("lgs");
  expect(tree.subjects).toHaveLength(6);
  const net = vi.fn<(url: string) => Promise<Response>>(async () => Response.json(tree));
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
      this.onresult?.({ results: [[{ transcript: "Y K S" }]] });
    }
    abort = vi.fn();
  }
  vi.stubGlobal("SpeechRecognition", Speech);
  const { container } = render(<OfficialSetupFlow initialExam={null} gradeLevel={grade} />);
  await act(async () => fireEvent.click(screen.getByText("Sesle ara · cihazda")));
  expect(container.querySelectorAll(".osf-card")).toHaveLength(1);
  expect(screen.getByRole("button", { name: /^YKS/ })).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "L G S" } });
  expect(screen.queryByRole("button", { name: /^YKS/ })).toBeNull();
  expect(net).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /^LGS/ }));
  await screen.findByText("LGS dersleri hazır");
  expect(net).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^\/api\/curriculum\/setup\?sinav=lgs/));
  expect(Array.from(container.querySelectorAll(".osf-subject strong"), x => x.textContent)).toEqual(tree.subjects.map(s => s.label));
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

const goalTitle = "Bölüm ve sıralama hedefi";
const medicine = "Bursa Uludağ Üniversitesi · Tıp";

async function startYks(enabled = true) {
  vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", enabled ? "1" : "0");
  const subjects = ["tyt-turkce", "ayt-fizik"].map((key) => ({
    key, label: key, part: key === "tyt-turkce" ? "TYT" : "AYT",
    units: [{ id: key, programId: key, title: "Ünite", outcomes: [{ code: "1", text: "Kazanım" }] }],
  }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ subjects })));
  const submit = vi.fn<(body: OfficialSetupBody) => Promise<{ prepId: string }>>(async () => ({ prepId: "created" }));
  render(<OfficialSetupFlow initialExam={null} submit={submit} onCreated={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /^YKS/ }));
  fireEvent.click(await screen.findByRole("radio", { name: /Sayısal/ }));
  return async () => {
    fireEvent.click(screen.getByText("Konuları gör"));
    fireEvent.click(screen.getByText("Bu konularla devam et"));
    fireEvent.change(screen.getByLabelText("Başka bir tarih"), { target: { value: "2099-06-01" } });
    await act(async () => { fireEvent.click(screen.getByText("Planımı Oluştur")); });
    expect(submit).toHaveBeenCalledOnce();
    return submit.mock.calls[0][0];
  };
}

function chooseMedicine() {
  const summary = screen.getByText(goalTitle);
  expect(summary.closest("details")?.open).toBe(false);
  fireEvent.click(summary);
  expect(screen.queryByRole("radio", { name: /Hukuk/ })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: medicine }));
  return screen.getByLabelText("Hedef sıralaman") as HTMLInputElement;
}

it("K039 · geçmiş sıra ve kaynağı gösterir, dersleri korur, yalnız program kimliği ve hedefi iletir", async () => {
  const finish = await startYks();
  const input = chooseMedicine();
  expect(input.value).toBe("8920");
  expect(screen.getByText(/2026 taban sıralaması 8\.920/).textContent).toContain("yerleşme garantisi vermez");
  const source = screen.getByRole("link", { name: /Resmî kaynağı aç/ });
  expect(source.getAttribute("href")).toMatch(/^https:.*uludag\.edu\.tr/);
  expect(source.getAttribute("target")).toBe("_blank");
  for (const rank of ["", "0", "-2", "2.5", "1e3", "10000000"]) {
    fireEvent.change(input, { target: { value: rank } });
    expect(screen.getByRole("alert").textContent).toContain("1 ile 9.999.999");
    expect(screen.getByText("Konuları gör").hasAttribute("disabled")).toBe(true);
  }
  for (const rank of ["1", "9999999", "7500"]) {
    fireEvent.change(input, { target: { value: rank } });
    expect(screen.getByText("Konuları gör").hasAttribute("disabled")).toBe(false);
  }
  const body = await finish();
  expect(body.topics).toEqual(["tyt-turkce · Ünite", "ayt-fizik · Ünite"]);
  expect(body.learningPreferences.programGoal).toEqual({ programId: "buu-2026-tip", targetRank: 7500 });
});

it("K039 · anahtar kapalıysa bölüm adımı ve hedefi yok", async () => {
  const finish = await startYks(false);
  expect(screen.queryByText(goalTitle)).toBeNull();
  expect((await finish()).learningPreferences).not.toHaveProperty("programGoal");
});

it("K039 · geçersiz sıralamayı Kararsızım ile kaldırıp devam edebilir", async () => {
  const finish = await startYks();
  fireEvent.change(chooseMedicine(), { target: { value: "" } });
  fireEvent.click(screen.getByRole("radio", { name: "Kararsızım" }));
  expect(screen.queryByLabelText("Hedef sıralaman")).toBeNull();
  expect((await finish()).learningPreferences).not.toHaveProperty("programGoal");
});

it.each(["alan", "tek ders", "ders"])("K039 · %s değişince eski hedef geri gelmez", async change => {
  const finish = await startYks();
  chooseMedicine();
  if (change === "alan") {
    fireEvent.click(screen.getByRole("radio", { name: /Eşit Ağırlık/ }));
    expect(screen.queryByRole("radio", { name: medicine })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Sayısal/ }));
  } else if (change === "tek ders") {
    fireEvent.click(screen.getByRole("switch", { name: "Yalnızca Tek Ders Seç" }));
  } else {
    fireEvent.click(screen.getByRole("checkbox", { name: /ayt-fizik/ }));
  }
  expect(screen.queryByLabelText("Hedef sıralaman")).toBeNull();
  expect((await finish()).learningPreferences).not.toHaveProperty("programGoal");
});

it.each(["LGS", "DGS", "YDS", "DUS"])("K039 · %s kendi sınav koduyla ve YKS hedefi olmadan gönderilir", async exam => {
  const finish = await startYks();
  chooseMedicine();
  fireEvent.click(screen.getByText("Geri"));
  fireEvent.click(screen.getByRole("button", { name: new RegExp("^" + exam) }));
  await screen.findByText(exam + " dersleri hazır");
  expect(screen.queryByText(goalTitle)).toBeNull();
  const { learningPreferences } = await finish();
  expect(learningPreferences.examTrack).toBe(exam.toLowerCase());
  expect(learningPreferences).not.toHaveProperty("programGoal");
});

it("K039 · bölüm adını yerelde bulur, TYT seçince yalnız ön lisans sırası kalır", async () => {
  const finish = await startYks();
  fireEvent.click(screen.getByText(goalTitle));
  const search = screen.getByRole("searchbox", { name: "Üniversite veya bölüm ara" });
  fireEvent.change(search, { target: { value: "yazilim kalyoncu" } });
  fireEvent.click(screen.getByRole("radio", { name: /Hasan Kalyoncu Üniversitesi · Yazılım/ }));
  expect(screen.getByText(/2026 taban sıralaması 109\.543/)).toBeTruthy();
  expect(screen.getByRole("link", { name: /Resmî kaynağı aç/ }).getAttribute("href")).toContain("aday.hku.edu.tr");
  fireEvent.click(screen.getByRole("radio", { name: /Sadece TYT/ }));
  expect(screen.queryByLabelText("Hedef sıralaman")).toBeNull();
  expect(screen.getByRole("searchbox", { name: "Üniversite veya bölüm ara" })).toHaveProperty("value", "");
  fireEvent.click(screen.getByRole("radio", { name: /^Bursa Uludağ Üniversitesi · Anestezi/ }));
  expect(screen.getByText(/2026 taban sıralaması 237\.491/)).toBeTruthy();
  expect(screen.getByRole("link", { name: /Resmî kaynağı aç/ }).getAttribute("href")).toContain("%C3%96nlisans");
  expect(fetch).toHaveBeenCalledTimes(1);
  const body = await finish();
  expect(body.learningPreferences).toMatchObject({
    examTrack: "tyt", programGoal: { programId: "buu-2026-anestezi", targetRank: 237491 },
  });
});

it.each([
  ["LGS", "puan", "453,5", 453.5, "99"],
  ["ALES", "puan", "78.25", 78.25, "115"],
  ["YDS", "puan", "80", 80, "95,555"],
  ["KPSS", "puan", "90", 90, "101"],
  ["DGS", "sıralama", "1500", 1500, "1.5"],
  ["TUS", "sıralama", "300", 300, "0"],
  ["DUS", "sıralama", "75", 75, "-1"],
] as const)("K039 · %s hedefini doğrular, geçmiş YKS seçimini ve ustalık yüzdesini taşımaz",
  async (exam, kind, entry, value, invalid) => {
    const finish = await startYks();
    chooseMedicine();
    fireEvent.click(screen.getByText("Geri"));
    fireEvent.click(screen.getByRole("button", { name: new RegExp("^" + exam) }));
    fireEvent.click(await screen.findByText(exam + " " + kind + " hedefi"));
    const input = screen.getByLabelText(kind === "puan" ? "Hedef puanın" : "Hedef sıralaman");
    fireEvent.change(input, { target: { value: invalid } });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Konuları gör").hasAttribute("disabled")).toBe(true);
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByText("Konuları gör").hasAttribute("disabled")).toBe(false);
    fireEvent.change(input, { target: { value: entry } });
    const body = await finish();
    const track = exam.toLowerCase();
    expect(body.learningPreferences.examGoal).toEqual({ exam: track, value });
    expect(body.learningPreferences).not.toHaveProperty("programGoal");
    expect(body).not.toHaveProperty("targetScore");
  });
