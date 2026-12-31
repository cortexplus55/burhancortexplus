// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readDayChoice, studyDay } from "@/lib/mobile/study-day";
import type { HomePrep } from "@/lib/mobile/home";
import { MobileHome } from "@/components/mobile/mobile-home";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/ogretmen" }));
function prep(id: string, day: number, minutes: number[]): HomePrep {
  const steps = minutes.map((duration,i) => ({kind:"lesson", kindLabel:"Ders", heading:id+" "+(i+1), minutes:duration,
    href:"/deneme-sinavlari/"+id+"/dugum/"+(i+1)}));
  return {prepId:id, title:id, subject:id, daysLeft:day, progressPct:0, steps, status:null,
    dayProgress:{ready:steps, done:[], needsReview:false, needsSupport:false}};
}
afterEach(() => {cleanup();localStorage.clear();});

it("K019 · iki sınavın ortak süresi kısalınca üst sınırı korur, zamanı gelen tekrarı ve açığı dikkate alır", () => {
  const nearer = prep("Fen",2,[10,10,10]);
  const overdue = prep("Dil",9,[10,10,10]);
  const initial = readDayChoice(null,"2026-12-28");
  const day = studyDay([overdue,nearer],{...initial,minutes:60});
  expect(day.used).toBe(60);
  expect(day.active[0]?.prep.prepId).toBe("Fen");
  overdue.dayProgress!.needsReview = true;
  overdue.dayProgress!.needsSupport = true;
  const short = studyDay([nearer,overdue],{...initial,minutes:20});
  expect(short.used).toBe(20);
  expect(short.active.map(row => row.prep.prepId)).toEqual(["Dil","Fen"]);
  expect(studyDay([nearer,overdue],initial,"Fen").active[0]?.prep.prepId).toBe("Fen");
  expect(studyDay([prep("Dün",-1,[10])],initial).active).toHaveLength(0);
});

it("K018–20 · süreyi, sırayı ve yeni ilk işi korur. Dört görevden biri bitince yüzde 25 gösterir", () => {
  const row = prep("Fizik",4,[5,5,5,5]);
  const home = (scope: string) => <MobileHome dayScope={scope} preps={[row]} lastPrepId="Fizik" characterName="Bilge" />;
  render(home("first"));
  const open = () => fireEvent.click(screen.getByRole("button",{name:"Bugünkü planımı gör"}));
  const aim = () => screen.getByRole("link",{name:"Çalışmaya başla"}).getAttribute("href");
  expect(aim()).toBe(row.steps[0]?.href);
  open();
  fireEvent.change(screen.getByRole("slider"),{target:{value:"20"}});
  fireEvent.click(screen.getByRole("button",{name:"Fizik 2 öne al"}));
  expect(aim()).toBe(row.steps[1]?.href);
  cleanup();
  render(home("first"));
  expect(aim()).toBe(row.steps[1]?.href);
  cleanup();
  render(home("second"));
  expect(aim()).toBe(row.steps[0]?.href);
  cleanup();
  row.dayProgress!.done = [row.steps[1]!.href];
  row.dayProgress!.ready = row.steps.filter((_,i) => i !== 1);
  render(home("first"));
  expect(aim()).toBe(row.steps[0]?.href);
  open();
  expect(screen.getByRole("img",{name:"Bugünkü plan yüzde 25"})).toBeTruthy();
  expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("20");
  expect(document.querySelector("details")?.open).toBe(false);
});

it("kayıtlı bağlantıyı sunucu verisi olmadan göstermez ve dünkü görevleri yığmaz", () => {
  const raw = JSON.stringify({day:"pzt",minutes:20,order:[{href:"/eski",minutes:10}]});
  expect(studyDay([prep("Dil",2,[30])],readDayChoice(raw,"pzt")).active).toEqual([]);
  expect(readDayChoice(raw,"sal")).toEqual({day:"sal",minutes:20,order:[]});
});
