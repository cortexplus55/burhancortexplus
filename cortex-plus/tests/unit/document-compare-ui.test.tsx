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

it("4.9 · yalnız değişen işareti vurgular, nedeni doğrulanmış gibi göstermez",async()=>{
  const { pageChanges } = await import("@/lib/documents/revision");
  const row = (text_content:string) => [{page_number:1,text_content,clean_text:null}];
  const delta = pageChanges(row("Enerji\nE = a + b"),row("Enerji\nE=a−b"),1,1);
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({...delta,identical:false,topics:[],citations:[]})));
  const {container} = render(<DocumentCompare pdfs={[{id:"n",name:"Yeni.pdf",date:"12"},{id:"o",name:"Eski.pdf",date:"11"}]}/>);
  fireEvent.click(screen.getByText("PDF sürümlerini karşılaştır"));
  fireEvent.click(screen.getByText("Karşılaştır · 0 Kredi"));
  fireEvent.click(await screen.findByText("Sayfa farklarını incele"));
  expect(Array.from(container.querySelectorAll("mark"),e=>e.textContent)).toEqual(["+","−"]);
  expect(screen.getByText(/Nedeni doğrulanamadı/)).toBeTruthy();
  expect(container.textContent).not.toContain("Enerji");
  expect(screen.getByText("o.1")).toBeTruthy();
  expect(screen.getByText("n.1")).toBeTruthy();
  for (const [a,b] of [["E=a+b","E=c-b"],["E=a-b","E=a−b"],["a+b","a-b"],
    ["E=a+b\nF=x+y","E=a-b\nF=x-y"],["Tarih=2026-12","Tarih=2026+12"]]) {
    expect(pageChanges(row(a),row(b),1,1).pages[0].formula).toBeUndefined();
  }
});
