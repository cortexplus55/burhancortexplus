// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RealtimeCallBoard } from "@/components/chat/realtime/realtime-call-board";
import { HistoryLab } from "@/components/chat/realtime/history-lab";
import { historyLabFor, historyScene, historySources, initialHistory, milestones } from "@/lib/lab/history-lab";

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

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

it("Panama Kanalı sorusunu ülke, başka bir kanal veya ipucu isteğinden ayırır", () => {
  expect(historyLabFor("PANAMA KANALI ne zaman açıldı?", "")).toBe(true);
  expect(historyLabFor("İki kıyıyı göster", "Panama Kanalı'nın ticarete etkisi")).toBe(true);
  expect(historyLabFor("İpucu ver", "Panama Kanalı")).toBe(false);
  expect(historyLabFor("IPUCU", "Panama Kanalı")).toBe(false);
  expect(historyLabFor("Cevabı söyleme", "Panama Kanalı")).toBe(false);
  expect(historyLabFor("Panama'da iklim", "Orta Amerika")).toBe(false);
  expect(historyLabFor("Panama kanalizasyonu", "")).toBe(false);
  expect(historyLabFor("Süveyş Kanalı", "")).toBe(false);
});

it("Panama'da imza, yürürlük, devir ve genişleme aynı olay olarak gösterilmez", () => {
  const onPoint = vi.fn();
  render(<HistoryLab topic="Panama Kanalı anlaşmaları 1977" onPoint={onPoint} />);
  expect(onPoint).not.toHaveBeenCalled();
  expect(screen.queryByText("Sınır ve göç")).toBeNull();
  const slider = screen.getByRole("slider");
  expect(slider.getAttribute("aria-valuetext")).toBe("7 Eylül 1977");
  const events = [
    ["15 Ağustos 1914", "resmen açıldı", "end-of-the-construction"],
    ["7 Eylül 1977", "imzaladı", "tratados-torrijos-carter"],
    ["1 Ekim 1979", "yürürlüğe girdi", "entrada-en-vigencia"],
    ["31 Aralık 1999", "devraldı", "transferencia-del-canal"],
    ["26 Haziran 2016", "üçüncü", "discover-the-expanded-canal"],
    ["30 Temmuz 2023", "32 gemiye", "ADV48-2023"],
  ];
  events.forEach(([date, event, source], i) => {
    fireEvent.change(slider, {target: {value: String(i)}});
    expect(slider.getAttribute("aria-valuetext")).toBe(date);
    expect(screen.getByText(new RegExp(event, "u")).textContent).toContain(event);
    expect(screen.getByText(/Panama Kanal İdaresi/).getAttribute("href")).toContain(source);
    expect(Boolean(screen.queryByText(/Kesikli çizgi/))).toBe(i < 2);
    expect(Boolean(screen.queryByText(/Yeşil çizgi/))).toBe(i >= 4);
    const summary = onPoint.mock.lastCall![0];
    expect(summary).toContain(date);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(summary);
  });
});

it("iki kıyının iklimini tarihsel hava durumundan ayırır ve yalnız kontrolleri saklar", () => {
  const onPoint = vi.fn();
  const cache = {scope: "", session: new Map(), onSummary: vi.fn()};
  const lesson = <HistoryLab topic="Özel notum, Panama Kanalı ne zaman genişletildi?" cache={cache} onPoint={onPoint} />;
  const {unmount} = render(lesson);
  expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toBe("26 Haziran 2016");
  fireEvent.click(screen.getByText("İklim"));
  expect(onPoint.mock.lastCall![0]).toContain("Colón · Atlantik");
  expect(screen.getByText(/İki kıyının iklimi/).getAttribute("href")).toMatch(/\.pdf#page=21$/u);
  fireEvent.click(screen.getByText("Panama"));
  expect(onPoint.mock.lastCall![0]).toContain("Panama şehri · Pasifik");
  expect(onPoint.mock.lastCall![0]).toContain("İklim");
  expect(screen.getByText(/yağış ortalaması/).textContent).toContain("günün hava durumunu");
  fireEvent.change(screen.getByRole("slider"), {target: {value: "2"}});
  const last = onPoint.mock.lastCall![0];
  expect(last).toContain("1 Ekim 1979");
  expect(last).toContain("Pasifik");
  expect(last).toContain("İklim");
  expect(JSON.stringify([...cache.session, ...onPoint.mock.calls])).not.toContain("Özel notum");
  expect(onPoint.mock.calls.every(([value]) => value.length <= 160)).toBe(true);
  unmount();
  render(lesson);
  expect(onPoint).toHaveBeenCalledTimes(3);
  expect(screen.getByRole("img").getAttribute("aria-label")).toBe(last);
  expect(screen.getByText("İklim").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("Panama").getAttribute("aria-pressed")).toBe("true");
});

it("K060 ve 7.9 · Bilge tahtasında konusu tamamlanan dersi açar ve seçimleri dönüşte korur", async () => {
  const point = vi.fn();
  const question = "Panama Kanalı ne zaman devredildi?";
  const board = (complete: boolean) => <RealtimeCallBoard
    board={{key: "canal", question, spoken: "Derse devam edelim.", complete, automatic: true, card: null}}
    onPoint={point} open toggleRef={null} waiting={!complete} onToggle={vi.fn()} />;
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "off");
  const view = render(board(true));
  expect(screen.queryByRole("slider")).toBeNull();
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS", "on");
  view.rerender(board(false));
  expect(screen.queryByRole("slider")).toBeNull();
  view.rerender(board(true));
  const date = await screen.findByLabelText("Kanal tarihi");
  expect(date.getAttribute("aria-valuetext")).toBe("31 Aralık 1999");
  expect(point).not.toHaveBeenCalled();
  fireEvent.change(date, {target: {value: "5"}});
  fireEvent.click(screen.getByText("Panama"));
  fireEvent.click(screen.getByText("İklim"));
  expect(point.mock.lastCall![0]).toContain("30 Temmuz 2023 · Panama şehri · Pasifik · Geçiş kapasitesi azaldı · İklim");
  fireEvent.click(screen.getByText("Derse devam et"));
  expect(screen.getByText(/Son çalışman.*30 Temmuz 2023.*Pasifik.*İklim/u)).toBeTruthy();
  fireEvent.click(screen.getByText("Deneyime dön"));
  expect(screen.getByLabelText("Kanal tarihi").getAttribute("aria-valuetext")).toBe("30 Temmuz 2023");
  expect(screen.getByText("Panama").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("İklim").getAttribute("aria-pressed")).toBe("true");
  expect(point).toHaveBeenCalledTimes(3);
});
