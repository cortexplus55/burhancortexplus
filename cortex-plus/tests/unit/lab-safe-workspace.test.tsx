// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { codeFor, examples, runLesson, type Project } from "@/lib/lab/code-lab";
import { period, pendulumAt, asksPendulum } from "@/lib/lab/pendulum";
import { PendulumLab, type Swing } from "@/components/chat/realtime/pendulum-lab";
import { CodeLab } from "@/components/chat/realtime/code-lab";

afterEach(cleanup);
it("küçük açıya göre tam periyot, uzunluk ve çekim",()=>{
  expect(asksPendulum("Basit sarkacın hareketi")).toBe(true);
  expect(asksPendulum("Sönümlü sarkaç")).toBe(false);
  expect(period(100,9.81)).toBeCloseTo(2.006,3);
  expect(period(100,9.81)/period(25,9.81)).toBeCloseTo(2);
  expect(period(100,1.62)).toBeGreaterThan(period(100,9.81));
  expect(pendulumAt(1,2)).toBeCloseTo(-9);
  expect(pendulumAt(2,2)).toBeCloseTo(9);
  expect(()=>period(0,0)).toThrow();
});
it("tahmini atlar, çekimi değiştirir, ardından tahmini de dener",()=>{
  const point = vi.fn();
  function Host() {
    const [value,setValue] = useState<Swing|null>(null);
    return <PendulumLab draft={value} onSave={setValue} onPoint={point}/>;
  }
  render(<Host/>);
  fireEvent.change(screen.getByRole("slider"),{target:{value:"100"}});
  expect(point.mock.lastCall![0]).toContain("2,01 sn");
  fireEvent.change(screen.getByRole("combobox"),{target:{value:"1.62"}});
  expect(point.mock.lastCall![0]).toContain("4,94 sn");
  fireEvent.click(screen.getByText("Tekrar dene"));
  fireEvent.change(screen.getByLabelText(/İpi iki kat/),{target:{value:"up"}});
  expect(screen.getByText(/Tahminin tuttu/)).toBeTruthy();
});
it.each(["Python","JavaScript"] as const)("kapalı örnek · %s",lang=>{
  expect(codeFor(lang+" ile değişken")).toBe(lang);
  expect(runLesson(lang,examples[lang])).toMatchObject({ok:true,output:"12"});
});
it("sayı ve metin türlerini, işlem önceliğini ve hata satırını korur",()=>{
  expect(runLesson("Python","x = (6-1) * 2 + 8/4\nprint(-x)\nprint('A' + 'B')")).toMatchObject({ok:true,output:"-12\nAB"});
  expect(runLesson("Python","x = 4\nprint(x/0)")).toMatchObject({ok:false,line:2});
  expect(runLesson("JavaScript","const x = 2;\nx = 3;")).toMatchObject({ok:false,line:2});
  expect(runLesson("JavaScript","let x = 4;\nx = x * 2;\nconsole.log(x);")).toMatchObject({ok:true,output:"8"});
  expect(runLesson("Python","print(1 + '2')")).toMatchObject({ok:false});
  expect(runLesson("Python","x='a'\n"+"x=x+x\n".repeat(64))).toMatchObject({ok:false});
});
it("tarayıcı komutlarına veya dış kaynaklara izin vermez",()=>{
  expect(runLesson("Python","import os")).toMatchObject({ok:false});
  expect(runLesson("JavaScript","console.log(window.location)")).toMatchObject({ok:false});
  expect(runLesson("HTML","<p><img src='/a'></p>")).toMatchObject({ok:false});
  expect(runLesson("CSS","p {\ncolor: url(a);\n}")).toMatchObject({ok:false,line:2});
  expect(runLesson("CSS",examples.CSS)).toMatchObject({ok:true,preview:[{tag:"p",color:"#6448bd",fontSize:20}]});
  expect(runLesson("HTML",examples.HTML)).toMatchObject({ok:true,preview:[{tag:"h2"},{tag:"p"}]});
});
it("dile geri dönünce proje korunur, kod Bilge’ye gönderilmez",()=>{
  const point=vi.fn();
  function Host(){
    const [project,save]=useState<Project|null>(null);
    return <CodeLab draft={project} initial="Python" onSave={save} onPoint={point}/>;
  }
  render(<Host/>);
  const field=screen.getByLabelText("Kod") as HTMLTextAreaElement;
  fireEvent.change(field,{target:{value:"print('özel')"}});
  fireEvent.change(screen.getByLabelText("Dil"),{target:{value:"HTML"}});
  fireEvent.click(screen.getByText("Çalıştır"));
  expect(screen.getByRole("heading",{name:"Merhaba!"})).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Dil"),{target:{value:"Python"}});
  expect(field.value).toBe("print('özel')");
  fireEvent.click(screen.getByText("Çalıştır"));
  expect(screen.getByRole("status").textContent).toBe("özel");
  expect(JSON.stringify(point.mock.calls)).not.toContain("özel");
});
