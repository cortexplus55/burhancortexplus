// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/*
  Sor ekranı stres testi (30 Kasım 2026), arayüz:
  - Yazma alanının altı aracı ipuçlu; "Yanıt modu" ve "Ruh hali ve ayarlar" menüleri yana kayan araç kutusunun DIŞINDA
    (içerideyken kutunun taşma kırpması menüyü görünmez yapıyordu); Esc ve dışarı dokunuş kapatır.
  - Yalnız boşluk + Enter hiçbir şey açmaz ve göndermez.
  - Telefondan (QR) gelen fotoğraf sohbete "dosyayı özetle" diye değil, soru çözücüye belge kimliğiyle gider; görsel
    eklenince "Soruyu çöz" seçimleri çıkar.
  - Durdur ■ ile "Konuş" aynı anda çizilmez.
  - Yükleme penceresinde QR yuvası baştan yerinde (iskelet; kopyala düğmesi hazır olana kadar kapalı).
  - Soru Çöz: görünüm formda seçilir ve kalır; çözüm F5'te geri gelir (yeniden yazılmaz), "Yeni Soru Yükle" siler;
    rozet "Çift Kontrollü Çözüm"; kısa "Mantığı" satır içi; çözüm gelince tanıtım başlığı gizlenir.
*/

vi.mock("next/navigation", () => ({
  usePathname: () => "/ogretmen",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

Element.prototype.scrollIntoView = vi.fn();
window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;

const { ChatPanel } = await import("@/components/chat/chat-panel");
const { dispatchComposerAttach } = await import("@/lib/student/composer-bridge");
const { TeacherV3Composer } = await import("@/components/chat/teacher-v3/teacher-v3-composer");
const { UploadModal } = await import("@/components/parity/upload-modal");
const { QuestionSolver, SolutionView } = await import("@/components/learning/question-solver");
const { SOLVE_MODE_KEY } = await import("@/lib/solve/solve-mode-pref");
const { SOLVE_SESSION_KEY, saveActiveSolution } = await import("@/lib/solve/solve-session");

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function fetchLog() {
  const calls: { url: string; body: unknown }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: init?.body });
    // Kredisiz sayım (Merkezi Kredi): tek soru → fotoğraf doğrudan çözücüye.
    if (String(input).includes("/api/ai/solve/detect")) {
      return new Response(JSON.stringify({ state: "ready", numbers: ["1"], count: 1 }), { status: 200 });
    }
    if (String(input).includes("/api/ai/")) return new Promise<Response>(() => {});
    return new Response(JSON.stringify({}), { status: 200 });
  });
  return calls;
}

function renderChat() {
  return render(
    <ChatPanel
      variant="parity"
      composerMode="parity"
      hasDocuments={false}
      showSubjectPicker={false}
      greetingLine="Selam!"
      placeholder="Sor, konuş veya dosya gönder"
      initialConversationId="c1"
      initialMessages={[
        { role: "user", content: "Merhaba" },
        { role: "assistant", content: "Merhaba, bugün ne çalışalım?" },
      ]}
    />,
  );
}

describe("sohbet yazma alanı", () => {
  it("altı aracın her birinde Türkçe ad ve ipucu var", () => {
    fetchLog();
    renderChat();
    const tools = [...document.querySelectorAll(".cp-sor-composer-tools .cp-sor-tool")];
    expect(tools.length).toBe(6);
    for (const tool of tools) {
      expect(tool.getAttribute("aria-label")?.length).toBeGreaterThan(3);
      expect(tool.getAttribute("title")?.length).toBeGreaterThan(3);
    }
    expect(tools.map((tool) => tool.getAttribute("aria-label"))).toEqual([
      "Görsel ekle",
      "Çizim tahtası",
      "Matematik simgeleri",
      "Periyodik tablo",
      "Yanıt modu seç",
      "Ruh hali ve ayarlar",
    ]);
  });

  it("yanıt modu menüsü kaydırma kutusunun dışında açılır; seçilen mod düğmede görünür; Esc kapatır, odak düğmeye döner", () => {
    fetchLog();
    renderChat();
    const toggle = screen.getByRole("button", { name: "Yanıt modu seç" });
    fireEvent.click(toggle);
    const menu = screen.getByRole("menu", { name: "Yanıt modu" });
    expect(menu.closest(".cp-sor-composer-tools")).toBeNull();
    expect(menu.closest(".cp-sor-composer-toolbar")).toBeTruthy();
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: /Öneriler/ }));
    expect(screen.queryByRole("menu")).toBeNull();
    const active = screen.getByRole("button", { name: "Yanıt modu: Öneriler" });
    expect(active.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(active);
    expect(screen.getByRole("menu", { name: "Yanıt modu" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Yanıt modu: Öneriler" }));
  });

  it("ruh hali menüsü de dışarıda açılır; dışarı dokunuş kapatır", () => {
    fetchLog();
    renderChat();
    fireEvent.click(screen.getByRole("button", { name: "Ruh hali ve ayarlar" }));
    const menu = screen.getByRole("menu", { name: "Bugünkü ruh hali" });
    expect(menu.closest(".cp-sor-composer-tools")).toBeNull();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("yalnız boşluk + Enter: istek yok, 'Bugün ne çalışıyoruz?' açılmaz", async () => {
    const calls = fetchLog();
    renderChat();
    const box = screen.getByPlaceholderText("Sor, konuş veya dosya gönder");
    fireEvent.change(box, { target: { value: "    " } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(calls.filter((call) => call.url.includes("/api/ai/"))).toEqual([]);
    expect(screen.queryByText(/Bugün ne çalışıyoruz/)).toBeNull();
    expect((box as HTMLTextAreaElement).value).toBe("");
  });

  it("telefondan gelen fotoğraf soru çözücüye belge kimliğiyle gider (sohbete 'özetle' gitmez)", async () => {
    const calls = fetchLog();
    renderChat();
    await act(async () => {
      dispatchComposerAttach({ type: "remote", doc: { documentId: "11111111-2222-4333-8444-555555555555", fileName: "IMG_0042.jpg" } });
    });
    const box = screen.getByPlaceholderText("Sor, konuş veya dosya gönder");
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    // Merkezi Kredi (3 Aralık 2026): önce kredisiz sayım (aynı belge kimliğiyle), tek soruysa çözücü.
    await waitFor(() => expect(calls.filter((call) => call.url.includes("/api/ai/")).map((call) => call.url)).toEqual(["/api/ai/solve/detect", "/api/ai/solve"]));
    const ai = calls.filter((call) => call.url.includes("/api/ai/"));
    expect((ai[0]!.body as FormData).get("documentId")).toBe("11111111-2222-4333-8444-555555555555");
    const form = ai[1]!.body as FormData;
    expect(form.get("documentId")).toBe("11111111-2222-4333-8444-555555555555");
    expect(form.get("file")).toBeNull();
    expect(form.get("chat")).toBe("1");
  });

  it("telefondan gelen PDF eskisi gibi belge sohbetine gider", async () => {
    const calls = fetchLog();
    renderChat();
    await act(async () => {
      dispatchComposerAttach({ type: "remote", doc: { documentId: "11111111-2222-4333-8444-555555555555", fileName: "notlar.pdf" } });
    });
    await act(async () => {
      fireEvent.keyDown(screen.getByPlaceholderText("Sor, konuş veya dosya gönder"), { key: "Enter" });
    });
    expect(calls.filter((call) => call.url.includes("/api/ai/")).map((call) => call.url)).toEqual(["/api/ai/chat"]);
  });

  it("Öğretmen v2: telefondan gelen görselde de 'Soruyu çöz' seçimleri çıkar", async () => {
    fetchLog();
    render(
      <ChatPanel
        variant="parity"
        composerMode="parity"
        teacherV2
        hasDocuments={false}
        showSubjectPicker={false}
        placeholder="Sor, konuş veya dosya gönder"
      />,
    );
    await act(async () => {
      dispatchComposerAttach({ type: "remote", doc: { documentId: "11111111-2222-4333-8444-555555555555", fileName: "foto.jpeg" } });
    });
    // 30 Kasım 2026 (orkestrasyon): eklenen dosyada üç niyet; fotoğrafta "Soruları sırayla çöz" ilk sırada.
    const group = screen.getByRole("group", { name: "Dosyayla ne yapalım?" });
    expect(within(group).getByRole("button", { name: "Soruları sırayla çöz" })).toBeTruthy();
    expect(within(group).getByRole("button", { name: "Çözümümü kontrol et" })).toBeTruthy();
  });

  it("menü ve davet şeridi kuralları CSS'te", () => {
    const css = read("src/styles/parity-shell.css");
    expect(css).toContain(".cp-sor-composer-toolbar > .cp-composer-mode-menu");
    expect(css).toContain('body:has([aria-modal="true"]) .cx-growth');
  });
});

describe("Öğretmen v3 eylem düğmesi", () => {
  const base = {
    textareaRef: { current: null },
    value: "",
    onChange: () => undefined,
    onSubmit: () => undefined,
    placeholder: "Sor",
    hasPayload: false,
    onStop: () => undefined,
    mic: { listening: false, transcribing: false, onToggle: () => undefined },
    onLiveTalk: () => undefined,
    plus: {
      onUpload: () => undefined,
      onCamera: () => undefined,
      onDictate: () => undefined,
      onTable: () => undefined,
      onMath: () => undefined,
      onSketch: () => undefined,
      onCommand: () => undefined,
    },
  };

  it("geç çizimde tam taslakla bir kez gönderir, sonraki değişiklik bekleyen Enter’ı iptal eder", () => {
    const onSubmit = vi.fn();
    const box = (value: string) => (
      <TeacherV3Composer {...base} loading={false} value={value} hasPayload={Boolean(value)} onSubmit={onSubmit} />
    );
    const { rerender } = render(box(""));
    const field = screen.getByPlaceholderText("Sor") as HTMLTextAreaElement;
    const change = (value: string) => fireEvent.change(field, { target: { value } });
    const enter = () => fireEvent.keyDown(field, { key: "Enter" });
    change("Türev nedir?");
    enter();
    enter();
    rerender(box(""));
    expect(field.value).toBe("Türev nedir?");
    expect(onSubmit).not.toHaveBeenCalled();
    rerender(box("Türev nedir?"));
    rerender(box(""));
    expect(field.value).toBe("");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    change("İkinci");
    enter();
    change("İkinci soru");
    rerender(box("İkinci soru"));
    expect(field.value).toBe("İkinci soru");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("yanıt üretilirken yalnız ■ çizilir; 'Konuş' yazısı DOM'da yok", () => {
    const { rerender } = render(<TeacherV3Composer {...base} loading={false} />);
    const action = document.querySelector(".cx-v3-action")!;
    expect(action.getAttribute("data-mode")).toBe("talk");
    expect(action.querySelector(".cx-v3-action-talk")?.textContent).toContain("Konuş");
    expect(action.querySelector(".cx-v3-action-icon")).toBeNull();
    rerender(<TeacherV3Composer {...base} loading />);
    expect(action.getAttribute("data-mode")).toBe("stop");
    expect(action.textContent).not.toContain("Konuş");
    expect(action.querySelectorAll(":scope > span").length).toBe(1);
    expect(action.getAttribute("title")).toBe("Yanıtı durdur");
  });
});

describe("yükleme penceresi: QR yuvası", () => {
  it("QR gelmeden yuva yerinde (iskelet), kopyala kapalı; gelince aynı yuvada resim", async () => {
    let resolve: (value: Response) => void = () => undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/api/uploads/phone-session")) return new Promise<Response>((done) => (resolve = done));
      return new Response(JSON.stringify({ ready: false }), { status: 200 });
    });
    render(<UploadModal open onClose={() => undefined} onPick={() => undefined} />);
    const box = document.querySelector(".cp-upload-qr-box")!;
    expect(box.getAttribute("data-state")).toBe("loading");
    expect(box.querySelector(".cp-upload-qr-skeleton")).toBeTruthy();
    const copy = screen.getByRole("button", { name: "Bağlantıyı kopyala" }) as HTMLButtonElement;
    expect(copy.disabled).toBe(true);
    await act(async () => {
      resolve(Response.json({ uploadUrl: "https://example.test/yukle/x", qr: "data:image/png;base64,AAAA", token: "x" }));
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(document.querySelector(".cp-upload-qr-box")).toBe(box);
    expect(box.getAttribute("data-state")).toBe("ready");
    expect(box.querySelector("img")).toBeTruthy();
    expect(copy.disabled).toBe(false);
    const css = read("src/styles/parity-shell.css");
    expect(css).toMatch(/\.cp-upload-qr-box \{[^}]*height: 10\.5rem/);
  });
});

/* ---------- Soru Çöz ---------- */

const SOLUTION = {
  readable: true,
  subject: "Matematik",
  question: "2x + 6 = 14 ise x kaçtır? (stres)",
  options: [],
  kind: "open",
  intro: "Denklemi sadeleştir.",
  given: [],
  asked: "x",
  steps: [
    { title: "6'yı karşıya geçir", math: "2x = 8", say: "İki yandan 6 çıkar." },
    {
      title: "2'ye böl",
      math: "x = 4",
      say: "Bilinmeyeni yalnız bırakmak için eşitliğin iki tarafı da 2'ye bölünür; böylece katsayı 1 olur, sonuç doğrudan okunur ve işlem sırası hiç bozulmadan korunur.",
    },
  ],
  answer: { value: "4", text: "x = 4" },
  optionsWhy: [],
  trap: "",
  tip: "",
  check: "",
} as const;

describe("Soru Çöz", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("görünüm formda seçilir ve bu tarayıcıda kalır; seçilen görünümle istek atılır", () => {
    fetchLog();
    const first = render(<QuestionSolver tutorStyle="direct_solve" />);
    const group = screen.getByRole("radiogroup", { name: "Çözüm nasıl gelsin?" });
    expect(within(group).getByRole("radio", { name: /Adım Adım/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(group).getByRole("radio", { name: /Sokratik/ }));
    expect(window.localStorage.getItem(SOLVE_MODE_KEY)).toBe("socratic");
    first.unmount();
    render(<QuestionSolver tutorStyle="direct_solve" />);
    expect(screen.getByRole("radio", { name: /Sokratik/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("F5: çözüm geri gelir, kalemle yeniden yazılmaz; 'Yeni Soru Yükle' siler", () => {
    fetchLog();
    saveActiveSolution({
      phase: { kind: "done", solution: SOLUTION as never, status: "checked", ms: 6000, verifying: false, agreed: true },
      text: "2x + 6 = 14 ise x kaçtır?",
      image: null,
      prepId: null,
    });
    render(<QuestionSolver tutorStyle="direct_solve" />);
    expect(document.querySelector(".cp-solver-result")).toBeTruthy();
    expect(document.querySelector(".cp-solver")?.getAttribute("data-state")).toBe("done");
    expect(document.querySelector(".lw-playing")).toBeNull();
    expect(document.querySelectorAll(".lw").length).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: /Yeni Soru Yükle/ }));
    expect(window.sessionStorage.getItem(SOLVE_SESSION_KEY)).toBeNull();
    expect(document.querySelector(".cp-solver-input")).toBeTruthy();
  });

  it("başka hazırlığın çözümü geri gelmez", () => {
    fetchLog();
    saveActiveSolution({
      phase: { kind: "done", solution: SOLUTION as never, status: "checked", ms: 6000, verifying: false, agreed: true },
      text: "",
      image: null,
      prepId: "prep-a",
    });
    render(<QuestionSolver tutorStyle="direct_solve" prep={{ id: "prep-b", title: "B" }} />);
    expect(document.querySelector(".cp-solver-result")).toBeNull();
  });

  it("rozet 'Çift Kontrollü Çözüm'; kısa 'Mantığı' satır içi, uzun olan ince çizgiyle", () => {
    render(
      <SolutionView
        phase={{ kind: "done", solution: SOLUTION as never, status: "checked", ms: 6000, verifying: false, agreed: true }}
        initialTutorStyle="direct_solve"
      />,
    );
    expect(screen.getByText(/Çift Kontrollü Çözüm/)).toBeTruthy();
    const says = [...document.querySelectorAll(".cp-solver-say")];
    expect(says[0]!.classList.contains("cp-solver-say--inline")).toBe(true);
    expect(says[1]!.classList.contains("cp-solver-say--inline")).toBe(false);
    expect(document.body.textContent).not.toContain("💡 Mantığı");
  });

  it("çözüm gelince tanıtım başlığı gizlenir; kapalı 'Çöz' dolu gri ve okunur", () => {
    const css = read("src/styles/question-solver.css");
    expect(css).toContain('.cp-solver-page:has(.cp-solver[data-state="done"]) .cp-solver-hero');
    expect(css).toMatch(/\.cp-solver-page \.cp-solver-go:disabled \{[^}]*opacity: 1/);
  });
});
