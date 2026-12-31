// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PendulumLab } from "@/components/chat/realtime/pendulum-lab";
import { ProjectileLab } from "@/components/chat/realtime/projectile-lab";
import { LessonExperiment } from "@/components/chat/realtime/lesson-experiment";
import { experimentFor, experiments, observe } from "@/lib/lab/lesson-experiment";

afterEach(cleanup);
it.each(["force", "solution", "cell"] as const)("sabit pay ve iki kat değişken · %s", kind => {
  const base = experiments[kind].base;
  expect(observe(kind, base * 2).result).toBe(observe(kind, base).result / 2);
  expect(() => observe(kind, 0)).toThrow();
  const onPoint = vi.fn();
  render(<LessonExperiment kind={kind} onPoint={onPoint} />);
  expect(onPoint).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("combobox"), {target: {value: "down"}});
  expect(screen.getByText(/Tahminin tuttu/)).toBeTruthy();
  expect(onPoint).toHaveBeenCalledWith(observe(kind, base*2).summary);
  fireEvent.click(screen.getByText("Tekrar dene"));
  fireEvent.change(screen.getByRole("slider"),{target:{value:"3"}});
  expect(onPoint).toHaveBeenLastCalledWith(observe(kind, 3).summary);
  expect(screen.queryByText(/Tahminin/)).toBeNull();
});
it("yanlış bağlamda açmaz", () => {
  expect(experimentFor("İpucu ver", "Net kuvvet", "F=ma")).toBeNull();
  expect(experimentFor("Mol derişimi", "Çözelti derişimi","")).toBeNull();
  expect(experimentFor("", "Kuvvet", "$F=ma$")).toBe("force");
});

it("aynı tahta deneyini geri açar, ikinci kez Bilge'ye yollamaz ve başka konuya taşımaz", () => {
  const onSave = vi.fn();
  const onPoint = vi.fn();
  const first = render(<LessonExperiment kind="force" onPoint={onPoint} onSave={onSave} />);
  fireEvent.change(screen.getByRole("slider"), {target: {value: "5"}});
  const draft = onSave.mock.lastCall![0];
  first.unmount();
  const next = render(<LessonExperiment kind="force" draft={draft} onPoint={onPoint} onSave={onSave} />);
  expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("5");
  expect(onPoint).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Tekrar dene"));
  expect(onSave.mock.lastCall![0]).toBeNull();
  next.unmount();
  render(<LessonExperiment kind="cell" draft={draft} onPoint={onPoint} />);
  expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("1");
});

it.each(["force", "solution", "cell"] as const)("K059 · %s hafif görünümde aynı ölçümü anlatır ve tahmini kaybetmez", kind => {
  const onPoint = vi.fn();
  render(<LessonExperiment kind={kind} onPoint={onPoint} />);
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"down"}});
  const summary = screen.getByRole("img").getAttribute("aria-label")!;
  const toggle = screen.getByRole("button", {name:"Hafif görünüm"});
  fireEvent.click(toggle);
  expect(screen.getByText(summary)).toBeTruthy();
  expect(screen.getByText(/Tahminin tuttu/)).toBeTruthy();
  expect(screen.queryByRole("img")).toBeNull();
  expect(onPoint).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByRole("slider"),{target:{value:"3"}});
  expect(screen.getByText(observe(kind,3).summary)).toBeTruthy();
  fireEvent.click(toggle);
  expect(screen.getByRole("img").getAttribute("aria-label")).toBe(observe(kind,3).summary);
  expect(onPoint).toHaveBeenCalledTimes(2);
});

it("K059 · sarkaç ve atışta hafif görünüm aynı sonucu okur, yeni istek yapmaz", () => {
  const onPoint = vi.fn();
  const onSave = vi.fn();
  const swing = render(<PendulumLab draft={{length:100,g:9.81,prediction:"up"}} onSave={onSave} onPoint={onPoint} />);
  const compare = () => {
    const summary = screen.getByRole("img").getAttribute("aria-label")!;
    fireEvent.click(screen.getByRole("button", {name:"Hafif görünüm"}));
    expect(screen.getByText(summary)).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    expect(onPoint).not.toHaveBeenCalled();
  };
  compare();
  expect(screen.queryByText("Duraklat")).toBeNull();
  swing.unmount();
  render(<ProjectileLab draft={{angle:45}} onSave={onSave} onPoint={onPoint} />);
  compare();
  expect(screen.getByText(/Menzil en büyük/)).toBeTruthy();
});

it("K059 · küpün altı yüzünü döndürerek inceler, kenar haricinde hiçbir işlem ölçümü değiştirmez", () => {
  const onSave = vi.fn();
  const onPoint = vi.fn();
  render(<LessonExperiment kind="cell" onSave={onSave} onPoint={onPoint} />);
  const cube = screen.getByRole("figure", {name:"Küp biçimli hücre modeli"});
  const outlines = () => Array.from(cube.querySelectorAll("polygon"), face => face.getAttribute("points"));
  expect(outlines()).toHaveLength(3);
  expect(screen.getByText("Yüzey 6 × 1² = 6 µm² · Hacim 1³ = 1 µm³")).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox"), {target:{value:"down"}});
  const first = outlines();
  expect(screen.getByText("Yüzey 6 × 2² = 24 µm² · Hacim 2³ = 8 µm³")).toBeTruthy();
  expect(screen.getByText(/30° · ön, sol, üst/)).toBeTruthy();
  expect(screen.getByRole("img").getAttribute("aria-label")).toBe(observe("cell",2).summary);
  const right = () => screen.getByRole("button", {name:"30 derece sağa döndür"});
  fireEvent.click(right());
  expect(outlines()).not.toEqual(first);
  fireEvent.click(right());
  expect(outlines()).toHaveLength(2);
  expect(screen.getByText(/90° · sol, üst/)).toBeTruthy();
  for (let i=0;i<4;i++) fireEvent.click(right());
  fireEvent.click(screen.getByText("Alttan bak"));
  expect(screen.getByText(/210° · sağ, arka, alt/)).toBeTruthy();
  const light = screen.getByRole("button",{name:"Hafif görünüm"});
  fireEvent.click(light);
  expect(outlines()).toHaveLength(0);
  expect(screen.getByText(observe("cell",2).summary)).toBeTruthy();
  expect(screen.getByText("Yüzey 6 × 2² = 24 µm² · Hacim 2³ = 8 µm³")).toBeTruthy();
  fireEvent.click(light);
  expect(screen.getByText(/210° · sağ, arka, alt/)).toBeTruthy();
  fireEvent.click(screen.getByText("Üstten bak"));
  for (let i=0;i<6;i++) fireEvent.click(right());
  expect(screen.getByText(/30° · ön, sol, üst/)).toBeTruthy();
  expect(outlines()).toEqual(first);
  expect(screen.getByText(/Tahminin tuttu/)).toBeTruthy();
  expect(onPoint).toHaveBeenCalledTimes(1);
  expect(onSave).toHaveBeenCalledTimes(1);
});

it("K059 · kenar uzunluğuyla birlikte izdüşüm karesel büyür ve tüm ölçüler kadrajda kalır", () => {
  render(<LessonExperiment kind="cell" onPoint={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", {name:"30 derece sola döndür"}));
  expect(screen.getByText(/0° · ön, üst/)).toBeTruthy();
  const cube = screen.getByRole("figure", {name:"Küp biçimli hücre modeli"});
  // At yaw zero only the front and top are visible. Their projected areas
  // are s² cos(t) and s² sin(t), hence the hypotenuse gives the true area.
  for (let edge = 1; edge <= 6; edge++) {
    fireEvent.change(screen.getByRole("slider"), {target:{value:String(edge)}});
    const areas = Array.from(cube.querySelectorAll("polygon"), polygon => {
      const points = polygon.getAttribute("points")!.split(" ").map(p => p.split(",").map(Number));
      expect(points).toHaveLength(4);
      expect(points.flat().every(v => Math.abs(v) < 90)).toBe(true);
      return Math.abs(points.reduce((area,[x,y],i) => {
        const [xx,yy] = points[(i+1)%points.length];
        return area + x*yy - xx*y;
      },0)) / 2;
    });
    expect(areas).toHaveLength(2);
    expect(Math.hypot(...areas) / (16*16)).toBeCloseTo(edge**2,2);
    expect(observe("cell",edge).result).toBeCloseTo((6*edge**2)/(edge**3));
  }
});

it("K054 · basit faiz örneğinde oran oynar, anapara ve vade sabit, grafik ve metin tutarlı", () => {
  const onPoint = vi.fn();
  expect(experimentFor("Faiz artarsa ne olur?", "", "")).toBe("interest");
  expect(experimentFor("Basit faiz", "", "")).toBe("interest");
  for (const q of ["Politika faizi artarsa ne olur?", "Bileşik faizi göster", "Güncel faiz oranı kaç?", "Faiz artarsa enflasyon ne olur?"]) {
    expect(experimentFor(q, "Basit faiz", "f(x)=x²")).toBeNull();
  }
  render(<LessonExperiment kind="interest" onPoint={onPoint}/>);
  expect(screen.getByRole("link").getAttribute("href")).toMatch(/^https:\/\/acikders\.ankara\.edu\.tr\/.*#page=5$/);
  expect(screen.getByText(/1.000 TL · 1 yıl · Tek ödeme · Vergi ve masraf yok/)).toBeTruthy();
  for (const rate of [1,9,12]) {
    fireEvent.change(screen.getByLabelText("Yıllık oran"), {target:{value:String(rate)}});
    const result = observe("interest", rate);
    expect(result.result).toBe(10 * rate);
    expect(result.before).toBe(40);
    expect(onPoint).toHaveBeenLastCalledWith(result.summary);
    expect(screen.getByRole("img",{ name:new RegExp("Yıllık oran %"+rate+" iken bir yıllık faiz "+10*rate+" TL") })).toBeTruthy();
  }
  expect(() => observe("interest",13)).toThrow();
  fireEvent.click(screen.getByText("Hafif görünüm"));
  expect(screen.getByText(/40 TL → 120 TL/)).toBeTruthy();
});
