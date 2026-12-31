// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LibrarySearch } from "@/components/parity/library-search";
import { groupLibrary } from "@/lib/learning/library";
import { markKey, readMarks, updateMark } from "@/lib/learning/library-marks";

const account = vi.hoisted(() => ({ draftScope: "owner" }));
vi.mock("@/lib/student/student-shell-context", () => ({ useStudentShellAccount: () => account }));
vi.mock("@/components/native/offline-study", () => ({ OfflineOpen: () => null }));
vi.mock("@/components/parity/source-page-drawer", () => ({ SourcePageButton: () => null }));
afterEach(() => {
  account.draftScope = "owner";
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});
const courses = [{ id: "a", name: "Fizik", last: "2026-02-10" }, { id: "b", name: "Kimya", last: "2026-02-12" }];
const entries = [
  { key: "1", courseId: "a", title: "Sıvı basıncı", source: "Su.pdf", type: "Test", href: "/a" },
  { key: "2", courseId: "b", title: "Gaz basıncı", source: "Gaz.pdf", type: "Podcast", href: "/b" },
  { key: "3", courseId: "b", title: "Özel not", source: "Gaz.pdf", type: "Basınç", href: "/c" },
];
it("6.4 · basınç ve tazyik aramalarında aynı konuya ait üç içerik türünü aynı sırada bulur", () => {
  for (const term of ["Basınç", "tazyik", "TAZYİK"]) {
    expect(groupLibrary(courses, entries, term).map(g => g.items.map(i => i.key))).toEqual([["2","3"], ["1"]]);
  }
  expect(groupLibrary(courses, entries, "")).toEqual([]);
  expect(groupLibrary(courses, entries, "", false, true)).toHaveLength(2);
});
it("K046 · iki dersi birleştirmeden sabitler ve özel klasöre ekler, hesap değişince ayırır", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ groups: groupLibrary(courses, entries, "tazyik") })));
  const ui = render(<LibrarySearch />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "tazyik" } });
  fireEvent.click(await screen.findByLabelText("Sabitle · Gaz basıncı"));
  expect(screen.getByRole("heading", {name:"Basınç · 2 ders · 3 içerik"})).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Klasör · Sıvı basıncı"));
  fireEvent.change(screen.getByLabelText("Klasör adı"), { target: { value: "Yarın" } });
  fireEvent.click(screen.getByText("Kaydet"));
  fireEvent.change(screen.getByLabelText("Sabitlenenler ve klasörler"), { target: { value: "folder:Yarın" } });
  expect((await screen.findByRole("link")).getAttribute("href")).toBe("/a");
  expect((screen.getByLabelText("Sabitlenenler ve klasörler") as HTMLSelectElement).value).toBe("folder:Yarın");
  fireEvent.change(screen.getByLabelText("Sabitlenenler ve klasörler"), { target: { value: "pinned" } });
  expect(screen.getByRole("link").getAttribute("href")).toBe("/b");
  expect(localStorage.getItem(markKey("owner"))).not.toMatch(/Gaz|Sıvı|Özel/);
  account.draftScope = "different";
  ui.rerender(<LibrarySearch />);
  expect(screen.queryByText("Yarın")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
  expect(readMarks("owner").size).toBe(2);
  updateMark("owner", "1", {folder:""});
  expect(readMarks("owner").size).toBe(1);
  expect(updateMark("", "1", {pinned:true})).toBeNull();
});

it("K046 · kayıtlı podcast’in kaldığı saniye yalnız kendi hesabında görünür ve mini oynatıcıyla yenilenir",async()=>{
  const {savePodcastPosition}=await import("@/lib/learning/podcast-position");
  const {act}=await import("@testing-library/react");
  const episode={...entries[1],ready:true,resumeKey:"prep:topic:diyalog"};
  const response=groupLibrary(courses,[episode],"",true);
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({groups:response})));
  savePodcastPosition("other",episode.resumeKey,45000);
  render(<LibrarySearch/>);
  fireEvent.click(screen.getByText("Hazır olanlar"));
  const link=await screen.findByRole("link");
  expect(link.textContent).not.toContain("Kaldığın yer");
  act(()=>savePodcastPosition("owner",episode.resumeKey,89000));
  expect(link.textContent).toContain("Kaldığın yer 1:29");
  act(()=>savePodcastPosition("owner",episode.resumeKey,0));
  expect(link.textContent).not.toContain("Kaldığın yer");
});
