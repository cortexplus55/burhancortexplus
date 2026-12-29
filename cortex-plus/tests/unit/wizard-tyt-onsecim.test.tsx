// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { listProgramSummaries, getProgram, programSources } from "@/lib/curriculum/registry";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/deneme-sinavlari/olustur",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/student/student-shell-context", () => ({
  useStudentShellAccount: () => ({ audience: "plus" }),
  useDocumentLimits: () => ({ isAdmin: false }),
  useIsFounder: () => true,
}));

import {
  parseExamWizardDraft,
  readExamWizardDraft,
  setExamWizardDraftOwner,
  writeExamWizardDraft,
} from "@/lib/learning/exam-wizard-draft";
import { ExamCreateWizard } from "@/components/parity/exam-create-wizard";

beforeEach(() => {
  localStorage.clear();
  setExamWizardDraftOwner("wizard-user");
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url.endsWith("/api/curriculum")) return json({ programs: listProgramSummaries() });
    const m = /\/api\/curriculum\/([^/?]+)$/.exec(url);
    if (m) {
      const program = getProgram(decodeURIComponent(m[1]!))!;
      return json({ program, sources: programSources(program) });
    }
    return json({});
  }));
});

afterEach(() => {
  cleanup();
  setExamWizardDraftOwner(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sihirbaz: sınav türü profil sınıfını yener", () => {
  it("TYT → Matematik → tarih → hedef → resmî müfredat: YKS + Matematik seçili (profil 10. sınıf)", async () => {
    render(<ExamCreateWizard gradeLevel="10. sınıf" onUseChat={() => undefined} />);
    fireEvent.click(within(screen.getByRole("group", { name: "Sınav türü" })).getByRole("button", { name: "TYT" }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Matematik$/ })[0]!);
    const tyt = await screen.findAllByRole("button", { name: /TYT/ });
    fireEvent.click(tyt[0]!);
    const next = screen.queryAllByRole("button", { name: /Devam/ });
    if (next.length) fireEvent.click(next[0]!);
    fireEvent.click(await screen.findByRole("button", { name: /Devam/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Dosyam yok/i }));
    // 2 Kasım 2026: sınav seçildiyse diğer düzeyler gizli; "Başka sınıf/sınav" ile açılır.
    await screen.findByRole("radio", { name: /^YKS/ });
    expect(screen.queryByRole("radio", { name: "10. sınıf" })).toBeNull();
    await waitFor(() => expect(screen.getByRole("radio", { name: /^YKS/ }).getAttribute("aria-checked")).toBe("true"));
    await waitFor(() => expect(screen.getByRole("radio", { name: "Matematik" }).getAttribute("aria-checked")).toBe("true"));
    fireEvent.click(screen.getByTestId("official-other-levels"));
    expect(screen.getByRole("radio", { name: "10. sınıf" }).getAttribute("aria-checked")).toBe("false");
  });
});

it.each([400, 1700])("yerel kayıt sonrası %i ms anında çıkışta bir sunucu kaydı kalır", async (elapsed) => {
  vi.useFakeTimers();
  const panel = render(<ExamCreateWizard gradeLevel="10. sınıf" onUseChat={() => undefined} />);
  fireEvent.click(within(screen.getByRole("group", { name: "Sınav türü" })).getByRole("button", { name: "TYT" }));
  fireEvent.click(screen.getAllByRole("button", { name: /^Matematik$/ })[0]!);
  const writes = () => vi.mocked(globalThis.fetch).mock.calls.filter(
    ([url, init]) => String(url).endsWith("/api/learning/exam-prep/draft") && init?.method === "PUT",
  );
  await act(async () => { await vi.advanceTimersByTimeAsync(elapsed); });
  expect(writes()).toHaveLength(elapsed < 1500 ? 0 : 1);
  panel.unmount();
  expect(writes()).toHaveLength(1);
  expect(JSON.parse(String(writes()[0]![1]?.body)).draft.subject).toBe("Matematik");
  await vi.advanceTimersByTimeAsync(2000);
  expect(writes()).toHaveLength(1);
});

describe("Özel sınavın günlük süresi", () => {
  const wizard = () => render(<ExamCreateWizard gradeLevel="10. sınıf" onUseChat={vi.fn()} />);
  const duration = () => within(screen.getByRole("group", { name: "Günlük çalışma süresi" }));
  const pick30 = () => fireEvent.click(duration().getByRole("button", { name: "30 dk" }));
  const selectMath = () => fireEvent.click(screen.getAllByRole("button", { name: "Matematik" })[0]!);

  it("30 dk seçimini sekme kapanırken bir kez yazar, geri yükler, sıfırlayınca 45 dk seçer", () => {
    const panel = wizard();
    selectMath();
    expect(duration().getAllByRole("button").map(button => button.textContent)).toEqual([
      "25 dk", "30 dk", "45 dk", "60 dk", "90 dk",
    ]);
    pick30();
    window.dispatchEvent(new Event("pagehide"));
    panel.unmount();
    const writes = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0]![1]?.body)).draft).toMatchObject({ subject: "Matematik", dailyMinutes: 30 });
    expect(readExamWizardDraft()?.dailyMinutes).toBe(30);

    wizard();
    expect(duration().getByRole("button", { pressed: true }).textContent).toBe("30 dk");
    fireEvent.click(screen.getByRole("button", { name: "Baştan başla" }));
    fireEvent.click(screen.getByRole("button", { name: "Evet, baştan başla" }));
    expect(readExamWizardDraft()).toBeNull();
    selectMath();
    expect(duration().getByRole("button", { pressed: true }).textContent).toBe("45 dk");
  });

  it.each([30, 35])("uzak taslaktaki %i dakikayı aynı değerle gösterir", async dailyMinutes => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ draft: {
      v: 1, step: "modality", updatedAt: new Date().toISOString(), subject: "Fizik", dailyMinutes,
    } }));
    wizard();
    const minutes = await screen.findByRole<HTMLSelectElement>("combobox", { name: "Günlük süre" });
    expect(minutes.value).toBe(String(dailyMinutes));
  });

  it("dokunulmayan sekme kapanırken başka sekmenin yeni süresini ezmez", () => {
    const draft = parseExamWizardDraft({
      v: 1, step: "date", updatedAt: new Date().toISOString(), subject: "Fizik", dailyMinutes: 45,
    })!;
    writeExamWizardDraft(draft);
    const panel = wizard();
    writeExamWizardDraft({ ...draft, dailyMinutes: 30 });
    panel.unmount();
    expect(readExamWizardDraft()?.dailyMinutes).toBe(30);
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
  });

  it("geciken uzak taslak öğrencinin yeni 30 dk seçimini ezmez", async () => {
    vi.useFakeTimers();
    let resolve!: (response: Response) => void;
    const remote = new Promise<Response>(done => { resolve = done; });
    vi.mocked(fetch).mockReturnValueOnce(remote);
    wizard();
    selectMath();
    pick30();
    await act(async () => {
      resolve(Response.json({ draft: {
        v: 1, step: "date", updatedAt: new Date().toISOString(), subject: "Eski ders", dailyMinutes: 90,
      } }));
      await vi.advanceTimersByTimeAsync(1600);
    });
    expect(duration().getByRole("button", { pressed: true }).textContent).toBe("30 dk");
    expect(readExamWizardDraft()).toMatchObject({ subject: "Matematik", dailyMinutes: 30 });
    const writes = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0]![1]?.body)).draft.dailyMinutes).toBe(30);
  });

  it("hesap değişirse çıkışta önceki öğrencinin 30 dk seçimini yazmaz", () => {
    const panel = wizard();
    selectMath();
    pick30();
    setExamWizardDraftOwner("another-user");
    panel.unmount();
    expect(readExamWizardDraft()).toBeNull();
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
  });

  it("analiz biterken değiştirilen süre hem planda hem oluşturma isteğinde kalır", async () => {
    vi.useFakeTimers();
    const examDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    writeExamWizardDraft(parseExamWizardDraft({
      v: 1, step: "language", updatedAt: new Date().toISOString(), subject: "Fizik", examDate,
      materials: [{ id: "document", fileName: "Fizik.pdf", pageCount: 12 }],
    })!);
    let ready!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { ready = resolve; });
    const net = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/exam-prep/intake")) return pending;
      if (String(input).endsWith("/documents/process")) return Response.json({ status: "completed" });
      if (String(input).endsWith("/exam-prep/create") && init?.method === "POST") return Response.json({ prepId: "plan" });
      return Response.json({});
    });
    vi.stubGlobal("fetch", net);
    wizard();
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(net.mock.calls.some(([url]) => String(url).endsWith("/exam-prep/intake"))).toBe(true);
    const next = () => fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    next();
    const minutes = screen.getByRole<HTMLSelectElement>("combobox", { name: "Günlük süre" });
    expect(minutes.value).toBe("45");
    await act(async () => {
      fireEvent.change(minutes, { target: { value: "30" } });
      ready(Response.json({ draft: { topics: ["Basınç"] } }));
    });
    expect(minutes.value).toBe("30");
    next();
    fireEvent.click(screen.getAllByRole("radio")[0]!);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    next();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByTestId("plan-summary")).toBeTruthy();
    expect(screen.getByText(/Günde 30 dakika/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hadi öğrenmeye başlayalım" }));
    const creates = () => net.mock.calls.filter(([url]) => String(url).endsWith("/exam-prep/create"));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(creates()).toHaveLength(1);
    expect(JSON.parse(String(creates()[0]![1]?.body))).toMatchObject({
      dailyMinutes: 30, documentIds: ["document"], examDate, topics: ["Basınç"],
    });
  });
});
