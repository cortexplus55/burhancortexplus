// @vitest-environment jsdom
import { File as NodeFile } from "node:buffer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { prepareRepairPhotos, RepairPhotoPicker } from "@/components/parity/repair-photo-picker";

vi.mock("@/lib/upload/compress-image", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/upload/compress-image")>(),
  encodeImage: async () => null,
}));

beforeEach(() => {
  vi.stubGlobal("URL", { createObjectURL: (file:File) => "blob:" + file.name, revokeObjectURL:vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const photo = (name: string, bytes = name) =>
  new NodeFile([bytes], name, {type:"image/jpeg"}) as unknown as File;
const pages = [7,12,39,63];
const files = pages.map(page => photo(page+".jpg"));

it("3.7 · aynı fotoğrafın adı değiştiğinde de kopya engellenir, eksik ve bozuk seçim yüklenmez", async () => {
  const upload = vi.fn();
  const view = render(<RepairPhotoPicker busy={false} pages={pages} onUpload={upload}/>);
  const input = view.container.querySelector("input")!;
  fireEvent.change(input, {target:{files:[...files.slice(0,3),photo("63.jpg","7.jpg")]}});
  expect((await screen.findByRole("alert")).textContent).toContain("Aynı fotoğraf");
  expect(view.container.querySelector("[data-tray-upload]")).toBeNull();
  expect(upload).not.toHaveBeenCalled();
  expect((await prepareRepairPhotos(files.slice(1),pages)).error).toBeTruthy();
  expect((await prepareRepairPhotos([photo("7.jpg",""),...files.slice(1)],pages)).error).toBeTruthy();
  const large = "a".repeat(65536);
  expect((await prepareRepairPhotos([photo("a.jpg",large+"1"), photo("b.jpg",large+"2")],[7,12])).files).toHaveLength(2);
});

it("3.7 · ters seçilen adlar PDF numaralarına göre dizilir, onaydan önce hiçbir şey gönderilmez", async () => {
  const upload = vi.fn();
  const view = render(<RepairPhotoPicker busy={false} pages={pages} onUpload={upload}/>);
  fireEvent.change(view.container.querySelector("input")!,{target:{files:[...files].reverse()}});
  const confirm = await screen.findByRole("button",{name:"Sırayı onayla ve yükle"}) as HTMLButtonElement;
  await waitFor(()=>expect(confirm.disabled).toBe(false));
  expect([...view.container.querySelectorAll(".cx-ptray-num")].map(el=>Number(el.textContent))).toEqual(pages);
  expect([...view.container.querySelectorAll("img")].map(el=>el.getAttribute("src"))).toEqual(files.map(file=>"blob:"+file.name));
  expect(upload).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  expect(upload).toHaveBeenCalledExactlyOnceWith(files);
});

it("3.7 · kamera adlarıyla sıralama öğrenciye kalır, silineni tamamlamadan onaylanamaz", async () => {
  const upload=vi.fn();
  const view=render(<RepairPhotoPicker busy={false} pages={[7,63]} onUpload={upload}/>);
  const a=photo("IMG0001.jpg"), b=photo("IMG0002.jpg"), c=photo("IMG0003.jpg");
  const add = (files:File[]) => fireEvent.change(view.container.querySelector("input")!,{target:{files}});
  add([b,a]);
  const confirm=await screen.findByRole("button",{name:"Sırayı onayla ve yükle"}) as HTMLButtonElement;
  await waitFor(()=>expect(confirm.disabled).toBe(false));
  fireEvent.click(screen.getByLabelText("63. sayfayı önceye taşı"));
  fireEvent.click(screen.getByLabelText("63. sayfayı kaldır"));
  expect(confirm.disabled).toBe(true);
  expect(screen.getByRole("button",{name:"1 fotoğraf ekle"})).toBeTruthy();
  add([c]);
  await waitFor(()=>expect(confirm.disabled).toBe(false));
  fireEvent.click(confirm);
  expect(upload).toHaveBeenCalledExactlyOnceWith([a,c]);
});
