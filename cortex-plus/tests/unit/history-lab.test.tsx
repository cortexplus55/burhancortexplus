// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HistoryLab } from "@/components/chat/realtime/history-lab";
import { historyLabFor, historyScene, historySources, initialHistory, milestones } from "@/lib/lab/history-lab";

afterEach(cleanup);

it("yalnız çalışılan dönem için açılır ve ipucunu aşmaz", () => {
  expect(historyLabFor("Berlin Duvarı neden yapıldı?", "")).toBe(true);
  expect(historyLabFor("İpucu ver", "Berlin Duvarı")).toBe(false);
  expect(historyLabFor("Potsdam Konferansı", "1945")).toBe(false);
  expect(historyLabFor("Berlin Kongresi", "1878")).toBe(false);
  expect(initialHistory("10 Kasım 1989 Glienicke Köprüsü")).toEqual({step:2,city:"Potsdam",climate:false});
  expect(initialHistory("Berlin Duvarı 1990").step).toBe(3);
});
it("iki kapının açılışını birleştirmez, sınır ancak birleşmede kalkar", () => {
  expect(milestones.map(x=>x.boundary)).toEqual([true,true,true,false]);
  expect(milestones.map(x=>x.bridge)).toEqual([false,false,true,true]);
  expect(milestones.map(x=>x.bornholmer)).toEqual([false,true,true,true]);
  expect(new Set(milestones.map(x=>x.source)).size).toBe(4);
  expect(historyScene({step:1,city:"Potsdam",climate:false}).open).toBe(false);
  expect(historyScene({step:1,city:"Berlin",climate:false}).open).toBe(true);
});
it("başlık, şehir, iklim ve kaynaklar aynı tarihte kalır, öğrenci metni taşınmaz", () => {
  const onPoint=vi.fn();
  render(<HistoryLab topic="Özel notum, Berlin Duvarı" onPoint={onPoint}/>);
  expect(onPoint).not.toHaveBeenCalled();
  const slider = screen.getByRole("slider");
  fireEvent.change(slider,{target:{value:"1"}});
  expect(screen.getByRole("status").textContent).toContain("Geçiş açık");
  fireEvent.click(screen.getByText("Potsdam"));
  expect(screen.getByRole("status").textContent).toContain("Serbest geçiş yok");
  fireEvent.click(screen.getByText("İklim"));
  expect(onPoint.mock.lastCall![0]).toContain("9 Kasım 1989 · Potsdam · Berlin iklimi");
  fireEvent.change(slider,{target:{value:"2"}});
  expect(screen.getByRole("status").textContent).toContain("Geçiş açık");
  expect(screen.getByText(/Berlin Belediyesi/).getAttribute("href")).toBe(historySources.bridge);
  expect(screen.getByText(/Çevre Atlası/).getAttribute("href")).toBe(historySources.climate);
  fireEvent.change(slider,{target:{value:"3"}});
  expect(screen.getByRole("status").textContent).toContain("Siyasi sınır kalktı");
  expect(screen.queryByText("Batı Berlin")).toBeNull();
  expect(screen.getByText(/Berlin Belediyesi/).getAttribute("href")).toBe(historySources.unification);
  expect(JSON.stringify(onPoint.mock.calls)).not.toContain("Özel notum");
});
