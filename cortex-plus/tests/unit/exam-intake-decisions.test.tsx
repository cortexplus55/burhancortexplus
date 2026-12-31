// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { gapKey, unconfirmedGaps, needsRepair, offerPlan, pageIssue } from "@/lib/learning/exam-intake-decisions";
import { parseExamWizardDraft } from "@/lib/learning/exam-wizard-draft";
import { OfficialCurriculumPanel } from "@/components/parity/official-curriculum-panel";
import { listProgramSummaries, getProgram } from "@/lib/curriculum/registry";

vi.mock("server-only", () => ({}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("3.7 ve 3.10 · materyal ve geri dönüş", () => {
  it("80 sayfadan 4'ü okunmadıysa 76 sayfayla başlar, yalnız 4 okunabilir ek sayfa uyarıyı kaldırır", () => {
    const issue = pageIssue([39, 7, 63, 12, 39, 0, 81, "a"], 80)!;
    expect(issue.pages).toEqual([7, 12, 39, 63]);
    expect(issue.readable).toBe(76);
    const pdf = { id: "a", issue, pageCount: 80 };
    expect(needsRepair(pdf, [pdf])).toBe(true);
    issue.replacements = ["photos"];
    const photos = { id: "photos", pageCount: 4 };
    expect(needsRepair(pdf, [pdf, photos])).toBe(false);
    expect(needsRepair(pdf, [pdf, { ...photos, pageCount: 3 }])).toBe(true);
    expect(needsRepair(pdf, [pdf, { ...photos, issue: pageIssue([3], 4) }])).toBe(true);
    expect(needsRepair(pdf, [pdf])).toBe(true);
  });
  it("aralıkta asıl sayfa numaraları kalır, taslak süreyi ve sorunlu sayfaları korur", () => {
    const issue = pageIssue([1, 27, 28, 46], 40, 21);
    expect(issue).toEqual({first: 21, pages: [27, 28], readable: 18});
    const draft = parseExamWizardDraft({ v: 1, step: "modality", dailyMinutes: 30, updatedAt: new Date().toISOString(),
      materials: [{id: "a", issue, pageCount: 20}] });
    expect(draft?.materials[0]?.issue).toEqual(issue);
    expect(draft?.dailyMinutes).toBe(30);
  });
  it("yeni belge ya da yeniden deneme varsa eski planı açmaz", () => {
    for (const step of ["date","language","modality","familiarity"]) expect(offerPlan(step, "a", "a", 3, false)).toBe(true);
    expect(offerPlan("modality", "a", "b", 3, false)).toBe(false);
    expect(offerPlan("modality", "a", "a", 0, false)).toBe(false);
    expect(offerPlan("modality", "a", "a", 3, true)).toBe(false);
  });
});

it.each([["Bu konularla başla", true], ["Konuları değiştir", false]] as const)("3.8 · 10. sınıf fizik yazılısında %s", async (label, previewPlan) => {
  vi.stubGlobal("fetch", vi.fn(async (input: string) => new Response(JSON.stringify(
    input === "/api/curriculum" ? { programs: listProgramSummaries() } : { program: getProgram(input.split("/").at(-1)!), sources: [] },
  ))));
  const onPick = vi.fn();
  const goal = "10. sınıf fizik yazılısı";
  render(<OfficialCurriculumPanel suggestScope examLabel={goal} subject={goal} onPick={onPick} onChatFallback={vi.fn()} onClose={vi.fn()} />);
  const card = await screen.findByTestId("school-suggestion");
  expect(card.textContent).toContain("kapsamı farklı olabilir");
  fireEvent.click(screen.getByRole("button",{ name: label }));
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({
    previewPlan, program: expect.objectContaining({ grade: 10, subject: "Fizik" }),
    ref: expect.objectContaining({ examKey: "serbest", scenario: null }),
  }));
  expect(onPick.mock.calls[0]?.[0]?.map.topics.length).toBeGreaterThan(0);
});

it("sayfa listesi değişirse eski onay yeni eksik sayfayı kapsamaz", () => {
  const before = {id:"doc", pageCount:80, issue:pageIssue([2,7],80)};
  const accepted = [gapKey(before)];
  expect(unconfirmedGaps([before],accepted)).toEqual([]);
  const after = {...before, issue:pageIssue([2,9],80)};
  expect(unconfirmedGaps([after],accepted)).toEqual([after]);
  const saved = parseExamWizardDraft({v:1,step:"plan",updatedAt:new Date().toISOString(),acceptedGaps:accepted,materials:[before]})!;
  expect(saved.acceptedGaps).toEqual(accepted);
  expect(unconfirmedGaps(saved.materials,saved.acceptedGaps!)).toEqual([]);
});

it("3.7 · yalnız eksiksiz, sıralı, farklı ve okunmuş ekler eksik sayfaları kapatır", () => {
  const issue = { ...pageIssue([7, 12, 39, 63], 80)!, replacements: ["a", "b"] };
  const pdf = { id: "pdf", pageCount: 80, issue };
  const first = { id: "a", pageCount: 3 };
  const last = { id: "b", pageCount: 1 };
  expect(needsRepair(pdf, [pdf, first, last])).toBe(false);
  expect(needsRepair(pdf, [pdf, last, first])).toBe(true);
  expect(needsRepair(pdf, [pdf, first, {...last, pageCount:null}])).toBe(true);
  expect(needsRepair(pdf, [pdf, {...first, pageCount:4}])).toBe(true);
  expect(needsRepair(pdf, [pdf, first, {...last, issue:pageIssue([1],1)}])).toBe(true);
  issue.replacements = ["a","a"];
  expect(needsRepair(pdf, [pdf, {...first, pageCount:4}])).toBe(true);
});
