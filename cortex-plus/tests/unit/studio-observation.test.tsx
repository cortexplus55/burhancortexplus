// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PendulumLab, type Swing } from "@/components/chat/realtime/pendulum-lab";
import { HeartAtlas } from "@/components/chat/realtime/heart-atlas";
import { HistoryLab } from "@/components/chat/realtime/history-lab";
import { RealtimeCallBoard } from "@/components/chat/realtime/realtime-call-board";
import { heartIndex, heartLabFor } from "@/lib/lab/heart-atlas";
import { heartModel } from "@/lib/lab/heart-model";
import { projectile } from "@/lib/lab/projectile";
import { applyCallUpdate, EMPTY_CALL_LINES } from "@/lib/tutor/realtime/call-screen";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_BILGE_LABS","on");
  vi.spyOn(navigator,"hardwareConcurrency","get").mockReturnValue(8);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const change = (el:HTMLElement, value:string)=>fireEvent.change(el,{target:{value}});
const click = (name:string)=>fireEvent.click(screen.getByRole("button",{name}));
const cache = ()=>({scope:"qa:studio",session:new Map(),onSummary:vi.fn()});

it("atışta aynı yükseklik, ilk hız ve yer çekimi ile menzil ve tepeyi aktarır",()=>{
  const shot = projectile(45);
  expect(shot.summary).toMatch(/20 m\/s.*9,81 m\/s².*45°.*40,77 m.*10,19 m.*2,88 s/u);
  expect(shot.summary.length).toBeLessThanOrEqual(160);
});

it("seyrek karelerde periyot değişmez, duraklatıp tekrar denendiğinde ilk açıya döner",()=>{
  let frame:FrameRequestCallback;
  vi.stubGlobal("requestAnimationFrame",(callback:FrameRequestCallback)=>{frame=callback;return 1;});
  vi.stubGlobal("cancelAnimationFrame",vi.fn());
  const point=vi.fn();
  function Host() {
    const [draft,save] = useState<Swing|null>(null);
    return <PendulumLab draft={draft} onPoint={point} onSave={save}/>;
  }
  render(<Host/>);
  change(screen.getByRole("slider"),"100");
  const g = screen.getByRole("img").querySelector("g")!;
  const angle = ()=>Number(g.getAttribute("transform")!.match(/rotate\((\S+)/)![1]);
  const half = 1000*Math.PI/Math.sqrt(9.81);
  frame!(0); frame!(half/2); expect(angle()).toBeCloseTo(0,8);
  frame!(half); expect(angle()).toBeCloseTo(-9,8);
  click("Duraklat"); expect(angle()).toBeCloseTo(-9,8);
  click("Tekrar dene"); expect(angle()).toBe(9);
  expect(point.mock.lastCall![0]).toMatch(/50 cm.*9,81 m\/s².*1,42 sn.*9°/u);
  click("Oynat"); frame!(2000); frame!(2000+half/Math.sqrt(2));
  expect(angle()).toBeCloseTo(-9,8);
});

it.each([
  [0,"Sağ kulakçık","Triküspit kapak","Tricuspid valve","Valva tricuspidalis","sağ karıncığa"],
  [1,"Sağ karıncık","Pulmoner kapak","Pulmonary valve","Valva trunci pulmonalis","akciğerlere"],
  [2,"Sol kulakçık","Mitral kapak","Mitral valve","Valva mitralis","sol karıncığa"],
  [3,"Sol karıncık","Aort kapağı","Aortic valve","Valva aortae","vücuda"],
] as const)("kapak %i için üç dilde çıkış odacığı ve akış yönü", (index,chamber,tr,en,lat,to)=>{
  const point = vi.fn();
  for (const term of [tr,en,lat]) {
    expect(heartLabFor(term)).toBe(true);
    expect(heartIndex(term)).toBe(index);
  }
  const view=render(<HeartAtlas topic={tr} onPoint={point} />);
  click(chamber);
  expect(point.mock.lastCall![0]).toContain(to);
  expect(point.mock.lastCall![0]).toContain(chamber);
  expect(point.mock.lastCall![0].length).toBeLessThanOrEqual(160);
  for (const [i,name] of [tr,en,lat].entries()) {
    change(screen.getByLabelText("Terim dili"),String(i));
    expect(screen.getByText(new RegExp("^"+(index+1)+" · .+ · "+name+"$","u"))).toBeTruthy();
    expect((screen.getByLabelText("Odacık") as HTMLSelectElement).value).toBe(String(index));
  }
  change(screen.getByLabelText("Kalbi döndür"),"135");
  click("Dış duvar");
  const model=heartModel(135);
  const flows = ()=>Array.from(view.container.querySelectorAll("path[marker-end]"));
  for (const [i,path] of flows().entries()) {
    const center=(n:number)=>[model.centers[n].x,model.centers[n].y].map(v=>v.toFixed(1)).join(" ");
    expect(path.getAttribute("d")).toContain(center(2*i)+" L"+center(2*i+1));
  }
  expect(flows().map(el=>el.getAttribute("d"))).toEqual(model.paths);
  click("Hafif görünüm");
  expect(flows()).toHaveLength(2);
  expect(screen.getByText(new RegExp("^"+(index+1)+" · .+ · "+lat+"$","u"))).toBeTruthy();
  click("Kan akışı");expect(flows()).toHaveLength(0);
});

it.each(["Panama Kanalı 2005","Panama Kanalı 25 Haziran 2016","Berlin Duvarı 19 Kasım 1989",
  "Berlin Duvarı 11.11.1989","Berlin Duvarı 1989-11-11","Berlin ablukası 26 Haziran 1949"])("olmayan tarih için sahte kesit yok · %s",topic=>{
  const point=vi.fn();
  const store=cache();
  render(<HistoryLab cache={store} topic={topic} onPoint={point}/>);
  expect(screen.getByRole("status").textContent).toContain("doğrulanmış bir harita yok");
  expect(screen.queryByRole("slider")).toBeNull();
  expect(point).not.toHaveBeenCalled();
  expect(store.onSummary).not.toHaveBeenCalled();
});

it.each([
  ["Berlin Duvarı 09.11.1989 Potsdam", "9 Kasım 1989", "3", "3 Ekim 1990"],
  ["Panama Kanalı 2016", "26 Haziran 2016", "2", "1 Ekim 1979"],
  ["Berlin ablukası 24 Haziran 1948", "24 Haziran 1948", "1", "26 Haziran 1948"],
])("aynı tahtaya dönünce seçim, yeni açık tarih sorusunda istenen gün · %s",(topic,first,next,last)=>{
  const point=vi.fn();
  const store=cache();
  const open=(session=store)=>render(<HistoryLab topic={topic} onPoint={point} cache={session}/>);
  const date=()=>screen.getByRole("slider").getAttribute("aria-valuetext");
  const view=open(); expect(date()).toBe(first);
  change(screen.getByRole("slider"),next);expect(date()).toBe(last);
  expect(point.mock.lastCall![0]).toContain(last);
  expect(point.mock.lastCall![0]).not.toContain(first);
  view.unmount();
  const back=open();expect(date()).toBe(last);back.unmount();
  open(cache());expect(date()).toBe(first);
  expect(point).toHaveBeenCalledTimes(1);
});

it("açık tarih sorusu eski kartın deneyini, seçili satırını ve tarihini devralmaz",async()=>{
  const text="Panama Kanalı 2016 genişlemesini göster";
  const first=applyCallUpdate(EMPTY_CALL_LINES,{role:"user",id:"1",text:"Sarkaç deneyini göster",final:true},[]);
  const lesson=applyCallUpdate(first.lines,{role:"assistant",id:"2",text:"Örneğe bakalım.",final:true},first.userIds);
  const turn=applyCallUpdate(lesson.lines,{role:"user",id:"3",text,final:true},lesson.userIds,"İp 50 cm");
  expect(turn.lines.pinned).toBeFalsy();
  expect(turn.lines.focus).toBeFalsy();
  render(<RealtimeCallBoard board={{question:text,spoken:"Örneğe bakalım.",complete:true,automatic:true,key:"3",
    card:{id:"old",title:"Sarkaç ve Panama Kanalı 1979",body:"Eski kart",kind:"concept"}}}
    onPoint={vi.fn()} open toggleRef={null} waiting={false} onToggle={vi.fn()}/>);
  expect((await screen.findByLabelText("Kanal tarihi")).getAttribute("aria-valuetext")).toBe("26 Haziran 2016");
});
