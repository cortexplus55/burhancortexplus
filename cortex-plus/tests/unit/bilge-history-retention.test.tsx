// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HistoryControls } from "@/components/chat/realtime/history-controls";
import { GET, DELETE } from "@/app/api/teacher/lesson-memory/history/route";
import { GET as preferences, PATCH } from "@/app/api/teacher/lesson-memory/route";
import { HISTORY_FIELD, HISTORY_REVISION } from "@/lib/tutor/realtime/retention";
import { composeSavedTurns } from "@/lib/tutor/realtime/transcript";
import { lessonNotebook } from "@/lib/tutor/realtime/lesson-notebook";
import { lessonHints } from "@/lib/tutor/realtime/lesson-resume";
import { makeFakeDb } from "./helpers/fake-supabase";

const guard = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: guard, errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));

const firstRevision = crypto.randomUUID();
const actor = crypto.randomUUID();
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
  let revision = firstRevision;
  const erase = vi.fn(async () => {
    await client.from("messages").delete().eq("user_id",user)
      .contains("citations",JSON.stringify([{kind:HISTORY_FIELD}]));
    revision = crypto.randomUUID();
  });
  const getClaims = vi.fn(async () => ({data:{claims:{sub:user,session_id:actor}}}));
  client.rpc = vi.fn(async (name:string,p:Record<string,string>) => {
    expect(name).toBe("voice_history_policy");
    expect([p.p_actor,p.p_user]).toEqual([actor,user]);
    if (p.p_expected !== null && p.p_expected !== revision) return {data:null};
    if (p.p_action === "erase") await erase();
    return {data:{revision,board:revision===firstRevision,transcript:revision===firstRevision}};
  });
  guard.mockResolvedValue({ ok:true,ctx:{service:client,userId:user,supabase:{auth:{getClaims}}} });
  const endpoint = async (path:string,init?:RequestInit) => {
    const request = new Request(new URL(path,"https://test.invalid"),init);
    if (path.endsWith("lesson-memory")) return request.method === "PATCH" ? PATCH(request) : preferences(request);
    return request.method === "DELETE" ? DELETE(request) : GET(request);
  };
  vi.stubGlobal("fetch",endpoint);
  return {db,erase,getClaims,endpoint,current:()=>revision};
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("K084 / 9.6 · yalnız izinli ders metni ve tahta indirilir, silinince not ve hatırlatma da boşalır", async () => {
  const { db, erase, endpoint, current } = history();
  const reset = vi.fn();
  const open = () => {
    const view = render(<HistoryControls onReset={reset} revision={current()} onInvalid={vi.fn()} />);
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
  await waitFor(() => expect(click).toHaveBeenCalledOnce());
  const download = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
  expect(download).toMatch(/Yoğunluk nedir[\s\S]+Birim hacimdeki kütledir[\s\S]+Kütleyi hacme böl/);
  expect(download).not.toMatch(/saklanmayacak-ses|Yazılı sohbet|Başka öğrenci|Çöpteki ders/);
  fireEvent.click(screen.getByText("Geçmişi sil"));
  expect(erase).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Kaydı kapat ve sil"));
  await screen.findByText("Kayıt yok.");
  expect(erase).toHaveBeenCalledOnce();
  expect(reset).toHaveBeenCalledWith(current());
  expect(current()).not.toBe(firstRevision);
  expect(reset).toHaveBeenCalledOnce();
  expect(db.tables.messages.map(row => row.content)).toEqual(["Yazılı sohbet", "Başka öğrenci"]);
  const refreshed = await endpoint("/api/teacher/lesson-memory/history",{headers:{[HISTORY_REVISION]:current()}});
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
  const { endpoint,current } = history();
  const view = render(<HistoryControls onReset={vi.fn()} revision={firstRevision} onInvalid={vi.fn()} />);
  const toggle = screen.getByText("Sesli ders geçmişim");
  fireEvent.click(toggle);
  fireEvent.click(screen.getByText("Kayıtları göster"));
  await screen.findByText("Geçmişi indir");
  fireEvent.click(toggle);
  await endpoint("/api/teacher/lesson-memory/history", {
    method: "DELETE", headers:{[HISTORY_REVISION]:firstRevision}, body: JSON.stringify({ confirm: "delete_voice_history" }),
  });
  await waitFor(() => expect(screen.queryByText("Geçmişi indir")).toBeNull());
  view.rerender(<HistoryControls revision={current()} onReset={vi.fn()} onInvalid={vi.fn()} />);
  fireEvent.click(toggle);
  expect(screen.queryByText(/Yoğunluk nedir/)).toBeNull();
  fireEvent.click(screen.getByText("Kayıtları göster"));
  await screen.findByText("Kayıt yok.");
});

it("K084 · arka plana alındıktan sonra dönen okuma eski metni tekrar göstermez", async () => {
  let respond!: (value: Response) => void;
  vi.stubGlobal("fetch", () => new Promise<Response>(resolve => { respond = resolve; }));
  render(<HistoryControls onReset={vi.fn()} revision={firstRevision} onInvalid={vi.fn()} />);
  fireEvent.click(screen.getByText("Sesli ders geçmişim"));
  fireEvent.click(screen.getByText("Kayıtları göster"));
  fireEvent(window, new Event("pagehide"));
  await act(async () => respond(Response.json({ revision:firstRevision, rows: [{ ...transcript[0], created_at: new Date().toISOString() }] })));
  expect(screen.queryByText(/Yoğunluk nedir/)).toBeNull();
  expect(screen.queryByText("Geçmişi indir")).toBeNull();
  expect(screen.getByText("Kayıtları göster")).toBeTruthy();
});

it.each(["erase","logout","account","offline"])("K084 · açık panel eski metni indiremez (%s)",async mode => {
  const {endpoint,getClaims} = history();
  const invalid = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>undefined);
  render(<HistoryControls onReset={vi.fn()} revision={firstRevision} onInvalid={invalid} />);
  fireEvent.click(screen.getByText("Sesli ders geçmişim"));
  fireEvent.click(screen.getByText("Kayıtları göster"));
  await screen.findByText("Geçmişi indir");
  if (mode === "erase") {
    const res = await endpoint("/api/teacher/lesson-memory/history",{method:"DELETE",
      headers:{[HISTORY_REVISION]:firstRevision},body:JSON.stringify({confirm:"delete_voice_history"})});
    expect(res.ok).toBe(true);
  } else if (mode === "offline") vi.stubGlobal("fetch",async () => {throw Error();});
  else getClaims.mockResolvedValue({data:{claims:{sub:mode === "account" ? "başka" : "ilk",session_id:""}}});
  fireEvent.click(screen.getByText("Geçmişi indir"));
  await waitFor(() => expect(invalid).toHaveBeenCalledOnce());
  expect(click).not.toHaveBeenCalled();
  expect(screen.queryByText(/Yoğunluk nedir/)).toBeNull();
});

it("9.6 · izinsiz eski istek ve silinmiş izinle geç gelen değişiklik reddedilir",async () => {
  const {endpoint,erase} = history();
  const path = "/api/teacher/lesson-memory";
  const revision = {[HISTORY_REVISION]:firstRevision};
  const del = {method:"DELETE",body:JSON.stringify({confirm:"delete_voice_history"})};
  expect((await endpoint(path+"/history",del)).ok).toBe(false);
  expect(erase).not.toHaveBeenCalled();
  expect((await endpoint(path+"/history",{...del,headers:revision})).ok).toBe(true);
  expect((await endpoint(path,{method:"PATCH",headers:revision,
    body:JSON.stringify({history:{board:true,transcript:true}})})).status).toBe(409);
  expect((await endpoint(path+"/history",{...del,headers:revision})).status).toBe(409);
  expect(erase).toHaveBeenCalledOnce();
});
