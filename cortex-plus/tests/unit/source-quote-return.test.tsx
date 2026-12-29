// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SourcePageButton } from "@/components/parity/source-page-drawer";

vi.mock("next/navigation", () => ({ usePathname: () => "/kutuphane" }));
const draw = vi.hoisted(() => vi.fn(async (target: number) => { void target; }));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: () => ({
    promise: Promise.resolve({
      numPages: 4,
      getPage: async (target: number) => ({
        getViewport: () => ({ width: 400, height: 500 }),
        render: ({ canvas }: { canvas: HTMLCanvasElement }) => {
          canvas.dataset.content = String(target);
          return { promise: draw(target), cancel() {} };
        },
        cleanup() {},
      }),
    }),
    destroy: async () => {},
  }),
}));
const content = "İlk örnekte basınç küçük.\nİkincide basınç büyür.";
function props(text = content) {
  const start = text.lastIndexOf("basınç");
  return { documentId: "kitap", page: 1, fileName: "Fizik.pdf", citation: { start, end: start + 6, text: "basınç" } };
}
function open() {
  const control = screen.getByRole("button", { name: /Kaynak Sayfayı Gör/ });
  fireEvent.click(control);
  return control;
}
const page = (text: string) => Response.json({ page: 1, text });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); draw.mockReset(); });

describe("K088 · alıntıdan kaynağa ve deftere dönüş", () => {
  it("ikinci eşleşmeyi işaretler, geciken ikinci sayfa üçüncüyü bozmaz ve kapatınca odağı geri verir", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ page: 1, signedUrl: "/kitap", text: content.replace("\n", "\r\n") })));
    let finish = () => {};
    const pending = new Promise<void>(resolve => { finish = resolve; });
    draw.mockImplementationOnce(async () => {}).mockImplementationOnce(() => pending);
    render(<SourcePageButton {...props()} />);
    const control = open();
    const source = await screen.findByLabelText("Kaynakta seçilen bölüm");
    expect(source.textContent).toBe("İkincide basınç büyür.");
    expect(source.querySelector("mark")?.textContent).toBe("basınç");
    const next = screen.getByRole("button", { name: /Sonraki/ });
    fireEvent.click(next);
    await waitFor(() => expect(draw).toHaveBeenCalledWith(2));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("mark")).toBeNull();
    fireEvent.click(next);
    await screen.findByRole("img", { name: "Sayfa 3" });
    await act(async () => { finish(); await pending; });
    expect(screen.getByRole("heading").textContent).toBe("Fizik.pdf · Sayfa 3");
    expect(screen.getByTestId("pdf-page-count").textContent).toBe("s.3 / 4");
    expect(screen.getByRole("img").dataset.content).toBe("3");
    expect(screen.queryByLabelText("Kaynakta seçilen bölüm")).toBeNull();
    const back = screen.getByRole("button", { name: /Önceki/ });
    fireEvent.click(back);
    fireEvent.click(back);
    await screen.findByLabelText("Kaynakta seçilen bölüm");
    expect(screen.getByRole("img").dataset.content).toBe("1");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(control);
  });

  it("önizlemenin dışında kalan alıntı için sahiplik denetimli metni kullanır", async () => {
    const long = "A".repeat(8200) + "\n" + content;
    const fetcher = vi.fn().mockResolvedValueOnce(page(long.slice(0, 8000))).mockResolvedValueOnce(page(long));
    vi.stubGlobal("fetch", fetcher);
    render(<SourcePageButton {...props(long)} />);
    open();
    expect((await screen.findByLabelText("Kaynakta seçilen bölüm")).textContent).toBe("İkincide basınç büyür.");
    expect(fetcher.mock.calls[1][0]).toBe("/api/learning/library?doc=kitap&page=1");
  });

  it("metin değişince başka paragraftaki aynı sözcüğü işaretlemez", async () => {
    vi.stubGlobal("fetch", async () => page(content.replace("basınç büyür", "kuvvet büyür")));
    render(<SourcePageButton {...props()} />);
    open();
    await screen.findByText(/doğrulanamadı/);
    expect(document.querySelector("mark")).toBeNull();
  });

  it("belge değişirken eski yanıtın yeni metni ezmesini engeller", async () => {
    let finish = (_r: Response) => { void _r; };
    const late = new Promise<Response>(resolve => { finish = resolve; });
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(late).mockResolvedValueOnce(page("Yeni metin")));
    const view = render(<SourcePageButton {...props()} />);
    open();
    view.rerender(<SourcePageButton documentId="yenisi" page={1} fileName="Yeni" />);
    open();
    await screen.findByText("Yeni metin");
    await act(async () => { finish(page(content)); await late; });
    expect(screen.getByText("Yeni metin")).toBeTruthy();
    expect(document.querySelector("mark")).toBeNull();
  });

  it("görsel kaynağını PDF olarak açmaz", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ kind: "image", page: 1, signedUrl: "/image.jpg", text: content }));
    render(<SourcePageButton {...props()} fileName="Görsel" />);
    open();
    expect((await screen.findByRole("img")).getAttribute("src")).toBe("/image.jpg");
    expect(document.querySelector("mark")?.textContent).toBe("basınç");
    expect(draw).not.toHaveBeenCalled();
  });
});
