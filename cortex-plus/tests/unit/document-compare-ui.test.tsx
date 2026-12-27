// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { DocumentCompare } from "@/components/documents/document-compare";

vi.mock("@/components/parity/source-page-drawer", () => ({
  SourcePageButton: ({ documentId, page }: { documentId: string; page: number }) => <button>{documentId}.{page}</button>,
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("karşılaştırmayı yalnız seçimle yapar ve kaynak düğmeleri iki farklı sürüme gider", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({
    identical: false, same: 95, pages: [{ number: 32, state: "changed" }], partial: false, topics: [], citations: [],
  }));
  vi.stubGlobal("fetch", fetch);
  render(<DocumentCompare pdfs={[
    { id: "new", name: "Ders.pdf", date: "12" }, { id: "old", name: "Ders.pdf", date: "10", prepId: "p" },
  ]} />);
  fireEvent.click(screen.getByText("PDF sürümlerini karşılaştır"));
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Karşılaştır · 0 Kredi"));
  await screen.findByText(/95 sayfanın metni aynı/);
  expect(fetch.mock.calls[0][0]).toBe("/api/documents/compare?before=old&after=new");
  fireEvent.click(screen.getByText("Sayfa farklarını incele"));
  expect(screen.getByText("old.32")).toBeTruthy();
  expect(screen.getByText("new.32")).toBeTruthy();
  expect(screen.getByText("Çalışmama dön").getAttribute("href")).toBe("/deneme-sinavlari/p");
  fireEvent.change(screen.getByLabelText("Önceki PDF"), { target: { value: "new" } });
  expect(screen.queryByText("old.32")).toBeNull();
  expect((screen.getByText("Karşılaştır · 0 Kredi") as HTMLButtonElement).disabled).toBe(true);
});
