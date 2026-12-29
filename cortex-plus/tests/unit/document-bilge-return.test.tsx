// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DocumentReading } from "@/components/documents/document-reading";
import { DocumentPdfPreview } from "@/components/documents/document-pdf-preview";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => location.pathname }));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: () => ({
    destroy: async () => undefined,
    promise: Promise.resolve({
      numPages: 5,
      getPage: async () => ({
        getViewport: () => ({ width: 400, height: 800 }),
        render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
        cleanup: vi.fn(),
      }),
    }),
  }),
}));

const url = "/dokumanlar/belge-1?ders=fen#belge-onizleme";
const show = () => render(<DocumentReading documentId="belge-1" filename="Ders.pdf"
  status="completed" statusLine="Hazır" failedLabel="" back={null} pageCount={5} initialPage={1} topics={[]}>
  <DocumentPdfPreview signedUrl="https://example.invalid/dosya?imza=gizli" />
</DocumentReading>);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  history.replaceState(null, "", "/");
});

it("K078 · Bilge’den geri dönünce önizlemenin 3. sayfasını açar, tarama geçmişini çoğaltmaz", async () => {
  history.replaceState({ key: "test" }, "", url);
  const before = history.length;
  const reader = show();
  await screen.findByRole("img", { name: "Sayfa 1" });
  for (const target of [2, 3]) {
    fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
    await screen.findByRole("img", { name: "Sayfa " + target });
  }
  expect(history.length).toBe(before);
  expect(history.state).toEqual({ key: "test" });
  expect(location.search).toBe("?ders=fen&page=3");
  expect(location.hash).toBe("#belge-onizleme");
  const teacher = screen.getByRole("link", { name: "Öğretmene sor" }).getAttribute("href");
  expect(teacher).toBe("/ogretmen?belge=belge-1");
  reader.unmount();
  history.pushState({}, "", teacher);
  history.back();
  await waitFor(() => expect(location.pathname).toBe("/dokumanlar/belge-1"));
  show();
  await screen.findByRole("img", { name: "Sayfa 3" });
  expect(screen.getByTestId("pdf-page-count").textContent).toBe("s.3 / 5");
});

it("K078 · adres yazımı engellense bile sayfa çevrilebilir", async () => {
  history.replaceState({}, "", url);
  vi.spyOn(history, "replaceState").mockImplementation(() => { throw new DOMException("", "SecurityError"); });
  show();
  await screen.findByRole("img", { name: "Sayfa 1" });
  fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
  await screen.findByRole("img", { name: "Sayfa 2" });
});
