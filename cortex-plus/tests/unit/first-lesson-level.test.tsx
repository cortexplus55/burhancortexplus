// @vitest-environment jsdom
import { afterEach, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { firstLessonUnits, reportResult } from "@/lib/level-check/first-lesson";
import { FirstLessonLevel } from "@/components/level-check/first-lesson-level";
import { recordPoolAnswers } from "@/lib/content-pool/record-answers";
import { scanRating } from "@/lib/level-check/mastery";
import { makeFakeDb } from "./helpers/fake-supabase";
import { fakeLevelApi } from "@/app/e2e/level-fake";
import type { MapUnitInput } from "@/lib/mastery-map/plan";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

it("yalnız ilk dersin ardından ve kanıt yokken tarama sunar", () => {
  const prefs = { officialPlan: { units: [{ unitId: "tyt-mat#0" }] } };
  const map: MapUnitInput[] = [{ unitId:"tyt-mat#1", title:"Sayılar", selfRating:null, order:0, outcomes:[] }];
  expect(firstLessonUnits(0, prefs, map)).toEqual([]);
  expect(firstLessonUnits(1, prefs, map)).toEqual(["tyt-mat#0"]);
  expect(firstLessonUnits(2, prefs, map)).toEqual([]);
  expect(firstLessonUnits(1, prefs, [{...map[0]!, selfRating:"iyi"}])).toEqual([]);
  expect(firstLessonUnits(1, prefs, [{...map[0]!, outcomes:[{outcomeId:"x",code:"x", text:"Sayılar",state:{alpha:2,beta:1,n:1}}]}])).toEqual([]);
  expect(firstLessonUnits(1, {officialPlan:{units:[{unitId:"tyt-mat#0",rating:"orta"}]}}, map)).toEqual([]);
});

it("puanı, sıralamayı veya çelişkili iki sonucu düzey olarak yorumlamaz", () => {
  expect(reportResult("TYT Sıralama 12028 • puan 350")).toBeNull();
  expect(reportResult("Toplam Net: 15\nToplam net: 20")).toBeNull();
  expect(reportResult("Başarı oranı: %170")).toBeNull();
  expect(reportResult("Başarı yüzdesi: %78")).toBe("%78 başarı");
  expect(reportResult("TOPLAM NET: 46,75")).toBe("46,75 net");
  expect(reportResult("TOPLAM NET: -2")).toBe("-2 net");
});
it("öğrenci atladığında aynı hazırlıkta tekrar istemez", () => {
  const panel = () => render(<FirstLessonLevel prepId="p" units={["tyt-mat#0"]} />);
  const view = panel();
  expect(screen.getByText("Sonuç belgesi yükle")).toBeTruthy();
  expect(screen.getByText("Kısa seviye çalışması")).toBeTruthy();
  fireEvent.click(screen.getByText("Atla"));
  view.unmount();
  panel();
  expect(screen.queryByText("Atla")).toBeNull();
});
it("sonuç dosyası dışarı çıkmaz, yalnız onaylanan düzey değişikliği gönderilir", async () => {
  const post = vi.fn(async () => new Response("{}"));
  vi.stubGlobal("fetch", post);
  const panel = render(<FirstLessonLevel prepId="p" units={["tyt-mat#0"]} />);
  const file = {name:"özel.txt",size:150,text:async () => "Kişisel bilgiler\nToplam Net: 46,75"};
  fireEvent.change(panel.container.querySelector("input")!, {target:{files:[file]}});
  expect(await screen.findByText("46,75 net")).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Kolaylaştır"));
  expect(post).toHaveBeenCalledWith("/api/learning/exam-prep/level", expect.objectContaining({body:JSON.stringify({prepId:"p",direction:"easier"})}));
});
it("seviye çalışması öğrencinin seçili hazırlığına bağlanır", async () => {
  const api = fakeLevelApi({guest:false});
  const start = vi.spyOn(api, "start");
  render(<FirstLessonLevel prepId="prep" units={["tyt-mat#0"]} api={api} />);
  fireEvent.click(screen.getByText("Kısa seviye çalışması"));
  await screen.findByTestId("level-runner");
  expect(start).toHaveBeenCalledWith({mode:"quick_scan",units:["tyt-mat#0"],prepId:"prep"});
});

it("K038 · taramayı atlayan öğrencinin sonraki konu testi cevapları kayıtlı düzeyi günceller", async () => {
  render(<FirstLessonLevel prepId="p" units={["tyt-mat#0"]} />);
  fireEvent.click(screen.getByText("Atla"));
  const { client, db } = makeFakeDb({
    item_bank: Array.from({ length: 6 }, (_, i) => ({
      id: "q" + i, program_id: "tyt-mat", unit_id: "tyt-mat#1", outcome_id: "x",
      choices: ["4", "5"], difficulty: "medium",
    })),
    outcome_mastery: [{ user_id: "other", outcome_id: "x", alpha: 1, beta: 1, n: 0 }],
  });
  const ratings = [];
  for (let i = 0; i < 6; i++) {
    const count = await recordPoolAnswers(client, {
      prepId: "p", userId: "student", since: "2026-12-30T12:00:00Z",
      answers: [{ poolItemId: "q" + i, chosenText: i ? "4" : "5", correct: i > 0 }],
    });
    expect(count).toBe(1);
    const state = db.tables.outcome_mastery.find(row => row.user_id === "student")!;
    expect(state.n).toBe(i + 1);
    ratings.push(scanRating({ alpha: state.alpha, beta: state.beta, n: state.n }));
  }
  expect([ratings[0], ratings[1], ratings[5]]).toEqual(["zayif", "orta", "iyi"]);
  expect(db.tables.outcome_mastery[0]).toMatchObject({ user_id: "other", n: 0 });
  expect(db.tables.item_responses).toHaveLength(6);
  expect(db.tables.item_responses.every(row => row.prep_id === "p" && row.source === "practice")).toBe(true);
});
