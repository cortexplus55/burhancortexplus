// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GeneralPdfUpload } from "@/components/parity/general-pdf-upload";
import { clearGuestDocuments, readGuestMarker, takeGuestDocuments } from "@/lib/documents/guest-handoff";

vi.mock("@/lib/documents/guest-handoff", () => ({
  clearGuestDocuments: vi.fn(), readGuestMarker: vi.fn(), takeGuestDocuments: vi.fn(),
}));

const post = vi.fn();
const start = () => screen.getByRole("button", { name: "PDF ile öğren" }) as HTMLButtonElement;
const handoff = (names: string[], files: File[] | null) => {
  const id = crypto.randomUUID();
  vi.mocked(readGuestMarker).mockReturnValue({ id, names, sizes: names.map(() => 1), savedAt: Date.now(), stored: !!files });
  vi.mocked(takeGuestDocuments).mockResolvedValue(files);
  render(<GeneralPdfUpload />);
  return id;
};
beforeEach(() => { vi.stubGlobal("fetch", post); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("okunabilen ama şablonsuz sayfada eksik yapıyı açıklar ve seçimi korur", async () => {
  const file = new File(["x"], "kuvvet.pdf");
  handoff([file.name], [file]);
  await screen.findByText(file.name);
  post.mockResolvedValueOnce(Response.json({ reason: "insufficient" }, { status: 422 }));
  fireEvent.click(start());
  const message = (await screen.findByRole("alert")).textContent;
  expect(message).toContain("Sayfayı okudum");
  expect(message).toMatch(/Konu.*Anlatım.*Çözümlü örnek.*Çözüm.*Soru 1.*Soru 2.*Soru 3.*Cevap.*Gerekçe/);
  expect(message).not.toContain("bulamadım");
  expect(start().disabled).toBe(false);
  expect(clearGuestDocuments).not.toHaveBeenCalled();
});

it.each([{ files: ["a.pdf", "b.pdf"] }, { files: ["a.jpg"] }, { files: [] }])("bekleyen dosya geçersiz veya eksikse otomatik yükleme yapmaz (%s)", async ({ files: names }) => {
  handoff(names.length ? names : ["kayıp.pdf"], names.length ? names.map(name => new File(["x"], name)) : null);
  expect((await screen.findByRole("alert")).textContent).toContain("tek bir PDF seç");
  expect(start().disabled).toBe(true);
  expect(post).not.toHaveBeenCalled();
  expect(clearGuestDocuments).not.toHaveBeenCalled();
});

it("önceki seçim açıkça onaylanır, ağ hatasından sonra aynı istek kimliğiyle denenir", async () => {
  const file = new File(["x"], "not.pdf");
  const id = handoff([file.name], [file]);
  await screen.findByText(file.name);
  expect(post).not.toHaveBeenCalled();
  post.mockRejectedValueOnce(new Error("lost")).mockResolvedValueOnce({ status: 422 });
  fireEvent.click(start());
  await screen.findByText(/Yükleme doğrulanamadı/);
  fireEvent.click(start());
  await screen.findByText(/Bu PDF henüz desteklenmiyor/);
  expect(post).toHaveBeenCalledTimes(2);
  for (const [url, options] of post.mock.calls) {
    expect(url).toBe("/api/learning/general-lesson");
    expect(options.body).toBe(file);
    expect(options.headers["x-upload-id"]).toBe(id);
  }
  expect(clearGuestDocuments).not.toHaveBeenCalled();
});

it("bekleyen dosya yerine öğrencinin son seçtiği PDF gider", async () => {
  const id = handoff(["önceki.pdf"], [new File(["x"], "önceki.pdf")]);
  await screen.findByText("önceki.pdf");
  const next = new File(["y"], "son.pdf");
  fireEvent.change(screen.getByLabelText("Başka PDF seç"), { target: { files: [next] } });
  post.mockResolvedValueOnce({ status: 422 });
  fireEvent.click(start());
  await screen.findByText(/Bu PDF henüz desteklenmiyor/);
  expect(post.mock.calls[0][1].body).toBe(next);
  expect(post.mock.calls[0][1].headers["x-upload-id"]).not.toBe(id);
});
