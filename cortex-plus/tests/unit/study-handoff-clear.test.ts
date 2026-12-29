// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { clearStudyHandoff } from "@/lib/auth/clear-study-handoff";
import { BOARD_SOLUTION_KEY } from "@/lib/board/copy";
import { boardIntentKey, boardRequestTag, readBoardIntent, writeBoardIntent } from "@/lib/board/pending-board";
import { SOLVE_DISCUSS_STORAGE_KEY } from "@/lib/solve/socratic-solve";

afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); localStorage.clear(); });

it("ortak sekmede iki aktarımı siler, başka ayar ve ikinci ücreti önleyen işareti korur", () => {
  sessionStorage.setItem(BOARD_SOLUTION_KEY, "Yalnız birinci öğrencinin çözümü");
  sessionStorage.setItem(SOLVE_DISCUSS_STORAGE_KEY, "Birinci öğrencinin sorusu");
  sessionStorage.setItem("theme", "dark");
  const key = boardIntentKey("a".repeat(32), null);
  const requestId = crypto.randomUUID();
  const intent = { requestId, startedAt: Date.now(), tag: boardRequestTag(requestId, "Soru") };
  expect(writeBoardIntent(key, intent)).toBe(true);
  clearStudyHandoff();
  clearStudyHandoff();
  expect(sessionStorage.getItem(BOARD_SOLUTION_KEY)).toBeNull();
  expect(sessionStorage.getItem(SOLVE_DISCUSS_STORAGE_KEY)).toBeNull();
  expect(sessionStorage.getItem("theme")).toBe("dark");
  expect(readBoardIntent(key)).toMatchObject(intent);
  expect(readBoardIntent(boardIntentKey("b".repeat(32), null))).toBeNull();
});

it("bir depolama hatası ikinci temizliği ve çıkışı engellemez", () => {
  sessionStorage.setItem(SOLVE_DISCUSS_STORAGE_KEY, "özel");
  vi.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => { throw Error("storage"); });
  expect(() => clearStudyHandoff()).not.toThrow();
  expect(sessionStorage.getItem(SOLVE_DISCUSS_STORAGE_KEY)).toBeNull();
});

it("web ve mobil çıkışta ve kabul edilmiş silmede tüm geçiş verileri temizlenir", () => {
  const signout = readFileSync("src/components/native/native-push-token-field.tsx", "utf8").split("const clear = () => {")[1].split("if (!native)")[0];
  const deletion = readFileSync("src/components/profile/data-deletion-button.tsx", "utf8").split("if (result.ok) {")[1].split("window.location")[0];
  for (const source of [signout, deletion]) {
    for (const method of ["clearStudyHandoff", "clearNotebookDrafts", "clearRunningJobs"]) expect(source).toContain(method + "()");
  }
});

it("ortak tarayıcıda önceki hesaba ait yazılı deneme yanıtlarını ve sekme kimliklerini bırakmaz", () => {
  for (const id of ["1", "2", "3"]) {
    localStorage.setItem("cp:exam-draft:" + id, "Yazılı yanıt " + id);
    sessionStorage.setItem("cp:exam-tab:" + id, "sekme " + id);
  }
  localStorage.setItem("cp:lesson:interrupted:v1", "Son seçim");
  localStorage.setItem("cp:theme", "system");
  localStorage.setItem("cp:exam-draft-setting", "true");
  clearStudyHandoff();
  expect(Object.keys(localStorage).sort()).toEqual(["cp:exam-draft-setting", "cp:theme"]);
  expect(sessionStorage.length).toBe(0);
});
