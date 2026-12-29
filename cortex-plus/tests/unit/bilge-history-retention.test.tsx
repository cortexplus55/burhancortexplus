// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HistoryControls } from "@/components/chat/realtime/history-controls";
import { GET, DELETE } from "@/app/api/teacher/lesson-memory/history/route";
import { HISTORY_FIELD } from "@/lib/tutor/realtime/retention";
import { composeSavedTurns } from "@/lib/tutor/realtime/transcript";
import { lessonNotebook } from "@/lib/tutor/realtime/lesson-notebook";
import { lessonHints } from "@/lib/tutor/realtime/lesson-resume";
import { makeFakeDb } from "./helpers/fake-supabase";

const guard = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: guard, errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));

const question = "Yoğunluk nedir?";
const transcript = composeSavedTurns([
  { role: "user", text: question, wav: "saklanmayacak-ses" },
  { role: "assistant", text: "Birim hacimdeki kütledir." },
], [{ kind: "concept", title: "Yoğunluk", body: "Kütleyi hacme böl." }]);

function history() {
  const user = "ilk";
  const owner = { user_id: user, "conversations.user_id": user, "conversations.deleted_at": null };
  const entries = transcript.map((row, index) => ({
    ...owner, ...row, id: index, created_at: new Date(1000 * index).toISOString(),
    citations: [{ kind: HISTORY_FIELD }],
  }));
  const { db, client } = makeFakeDb({ messages: [
    ...entries, { ...entries[0], content: "Yazılı sohbet", citations: [] },
    { ...entries[0], content: "Başka öğrenci", user_id: "diğer", "conversations.user_id": "diğer" },
    { ...entries[0], content: "Çöpteki ders", "conversations.deleted_at": "2026-01-01" },
  ] });
  const updateUser = vi.fn(async () => ({ error: null }));
  guard.mockResolvedValue({ ok: true, ctx: { service: client, userId: user, supabase: { auth: { updateUser } } } });
  const endpoint = async (path: string, init?: RequestInit) => {
    const request = new Request(new URL(path, "https://test.invalid"), init);
    return request.method === "DELETE" ? DELETE(request) : GET(request);
  };
  vi.stubGlobal("fetch", endpoint);
  return { db, updateUser, endpoint };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("K084 / 9.6 · yalnız izinli ders metni ve tahta indirilir, silinince not ve hatırlatma da boşalır", async () => {
  const { db, updateUser, endpoint } = history();
  const reset = vi.fn();
  const open = () => {
    const view = render(<HistoryControls onReset={reset} />);
    fireEvent.click(screen.getByText("Sesli ders geçmişim"));
    fireEvent.click(screen.getByText("Kayıtları göster"));
    return view;
  };
  const first = open();
  await screen.findByText(/Yoğunluk nedir/);
  const memory = { resume: true, style: "auto" as const };
  expect(lessonNotebook(transcript)[0].steps).toHaveLength(1);
  expect(lessonHints(memory, transcript).title).toBe("Yoğunluk");
  let file!: Blob;
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL(data: Blob) { file = data; return "blob:ders"; }
    static revokeObjectURL() {}
  });
  fireEvent.click(screen.getByText("Geçmişi indir"));
  expect(click).toHaveBeenCalledOnce();
  const download = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
  expect(download).toMatch(/Yoğunluk nedir[\s\S]+Birim hacimdeki kütledir[\s\S]+Kütleyi hacme böl/);
  expect(download).not.toMatch(/saklanmayacak-ses|Yazılı sohbet|Başka öğrenci|Çöpteki ders/);
  fireEvent.click(screen.getByText("Geçmişi sil"));
  expect(updateUser).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Kaydı kapat ve sil"));
  await screen.findByText("Kayıt yok.");
  expect(updateUser).toHaveBeenCalledExactlyOnceWith({ data: {
    [HISTORY_FIELD]: { revision: expect.any(String), board: false, transcript: false },
  } });
  expect(reset).toHaveBeenCalledOnce();
  expect(db.tables.messages.map(row => row.content)).toEqual(["Yazılı sohbet", "Başka öğrenci"]);
  const refreshed = await endpoint("/api/teacher/lesson-memory/history");
  expect(refreshed.headers.get("cache-control")).toContain("no-store");
  const { rows } = await refreshed.json();
  expect(rows).toEqual([]);
  expect(lessonNotebook(rows)).toEqual([]);
  expect(lessonHints(memory, rows).title).toBe("");
  first.unmount();
  open();
  await screen.findByText("Kayıt yok.");
  expect(screen.queryByText("Geçmişi indir")).toBeNull();
});

it("9.6 · diğer oturumda silinen ders kapatılıp açılan panelde indirilemez", async () => {
  const { endpoint } = history();
  render(<HistoryControls onReset={vi.fn()} />);
  const toggle = screen.getByText("Sesli ders geçmişim");
  fireEvent.click(toggle);
  fireEvent.click(screen.getByText("Kayıtları göster"));
  await screen.findByText("Geçmişi indir");
  fireEvent.click(toggle);
  await endpoint("/api/teacher/lesson-memory/history", {
    method: "DELETE", body: JSON.stringify({ confirm: "delete_voice_history" }),
  });
  await waitFor(() => expect(screen.queryByText("Geçmişi indir")).toBeNull());
  fireEvent.click(toggle);
  expect(screen.queryByText(/Yoğunluk nedir/)).toBeNull();
  fireEvent.click(screen.getByText("Kayıtları göster"));
  await screen.findByText("Kayıt yok.");
});

it("K084 · arka plana alındıktan sonra dönen okuma eski metni tekrar göstermez", async () => {
  let respond!: (value: Response) => void;
  vi.stubGlobal("fetch", () => new Promise<Response>(resolve => { respond = resolve; }));
  render(<HistoryControls onReset={vi.fn()} />);
  fireEvent.click(screen.getByText("Sesli ders geçmişim"));
  fireEvent.click(screen.getByText("Kayıtları göster"));
  fireEvent(window, new Event("pagehide"));
  await act(async () => respond(Response.json({ rows: [{ ...transcript[0], created_at: new Date().toISOString() }] })));
  expect(screen.queryByText(/Yoğunluk nedir/)).toBeNull();
  expect(screen.queryByText("Geçmişi indir")).toBeNull();
  expect(screen.getByText("Kayıtları göster")).toBeTruthy();
});
