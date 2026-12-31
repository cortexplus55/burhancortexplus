// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibrarySearch } from "@/components/parity/library-search";
import { StudentShellProvider } from "@/lib/student/student-shell-context";
import type { StudentAccountContext } from "@/lib/student/account-context";
import { groupLibrary } from "@/lib/learning/library";
import { ExamPodcastPlayer } from "@/components/parity/exam-podcast-player";
import { PodcastContinuity, PodcastMini } from "@/components/parity/podcast-continuity";

vi.mock("@/components/native/offline-study", () => ({ OfflineOpen: () => null }));
vi.mock("@/components/parity/source-page-drawer", () => ({ SourcePageButton: () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => location.pathname }));
vi.mock("@/components/markdown", () => ({ Markdown: ({ content }: { content: string }) => <p>{content}</p> }));

const origin = "/deneme-sinavlari/prep/podcast?topicId=topic";
const chapters = [{ title: "Basınç", lines: [
  { speaker: "ada", text: "Kuvvet sabittir." },
  { speaker: "kerem", text: "Yüzey alanı azalınca basınç artar." },
] }];
const lines = chapters[0].lines.map((line, i) => ({
  ...line, chapterIndex: 0, durationMs: i ? 10000 : 85000, url: `https://invalid.example/${i}.mp3`,
}));
const post = vi.fn(async (path: string, options: RequestInit) => {
  if (options.method !== "POST") throw new Error("Beklenmeyen istek");
  if (path === "/api/ai/chat") return new Response("Bu nedenle ince çiviler kolay batar.");
  return new Response(JSON.stringify({ type: "done", lines }) + "\n");
});
const elements: Sound[] = [];
class Sound {
  currentTime = 0;
  duration = 100;
  readyState = 1;
  setAttribute = vi.fn();
  play = vi.fn(async () => {});
  pause = vi.fn();
  constructor() { elements.push(this); }
}
const player = <ExamPodcastPlayer resumeKey="prep:topic:5" title="Podcast" chapters={chapters} onFinish={vi.fn()} />;
const full = <PodcastContinuity>{player}</PodcastContinuity>;

beforeEach(() => {
  window.history.replaceState({}, "", origin);
  vi.stubGlobal("fetch", post);
  vi.stubGlobal("Audio", Sound);
});
afterEach(() => {
  cleanup();
  elements.length = 0;
  post.mockClear();
  localStorage.clear();
  vi.unstubAllGlobals();
});
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const playing = () => screen.findByRole("button", { name: "Duraklat" });

describe("Podcast kesintisiz dinleme", () => {
  it("K047 · Bilge yalnız etkin cümleyi alır, Devam et son medya saniyesini korur", async () => {
    render(full);
    await playing();
    const seek = screen.getByRole("slider", { name: "Ses konumu" }) as HTMLInputElement;
    await act(async () => fireEvent.change(seek, { target: { value: "89000" } }));
    expect(elements[0].currentTime).toBe(4);
    fireEvent.click(button("Duraklat"));
    fireEvent.click(button("Oynat"));
    await playing();
    expect(elements[0].currentTime).toBe(4);
    // The audio clock moved since the last timeupdate.
    elements[0].currentTime = 4.375;
    const pauses = elements[0].pause.mock.calls.length;
    fireEvent.click(button("Bilge’ye sor"));
    expect(elements[0].pause).toHaveBeenCalledTimes(pauses + 1);
    expect(post).toHaveBeenCalledTimes(1);
    fireEvent.click(button(/Açıkla/));
    await screen.findByText("Bu nedenle ince çiviler kolay batar.");
    const ask = JSON.parse(String(post.mock.calls[1][1].body));
    expect(ask.message).toContain(lines[1].text);
    expect(ask.message).not.toContain(lines[0].text);
    fireEvent.click(button("Devam et"));
    await playing();
    expect(elements[0].currentTime).toBe(4.375);
    expect(screen.getByRole("slider")).toHaveProperty("value", "89375");
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("tam metni kaydırınca çalmayı kesmez, dönüş yalnız metin takibini açar", async () => {
    const { container } = render(full);
    await playing();
    fireEvent.click(button("Tam transkript"));
    const log = container.querySelector(".cp-pod-body")!;
    const pauses = elements[0].pause.mock.calls.length;
    fireEvent.wheel(log, { deltaY: -100 });
    const follow = button("Dinlediğim satıra dön");
    expect(button("Duraklat")).toBeTruthy();
    fireEvent.click(follow);
    expect(screen.queryByRole("button", { name: "Dinlediğim satıra dön" })).toBeNull();
    expect(elements[0].pause).toHaveBeenCalledTimes(pauses);
  });

  it("kütüphane gidiş dönüşünde aynı ses ve isteği korur, oturumdan ayrılınca durur", async () => {
    const view = render(full);
    await playing();
    const first = elements[0];
    const pauses = first.pause.mock.calls.length;
    window.history.pushState({}, "", "/dokumanlar");
    view.rerender(<PodcastContinuity><PodcastMini /></PodcastContinuity>);
    await playing();
    const link = screen.getByRole("link", { name: /Oynatıcıyı aç · Basınç/ });
    expect(link.getAttribute("href")).toBe(origin);
    expect(first.pause).toHaveBeenCalledTimes(pauses);
    fireEvent.click(button("Duraklat"));
    expect(first.pause).toHaveBeenCalledTimes(pauses + 1);
    window.history.pushState({}, "", origin);
    view.rerender(full);
    fireEvent.click(button("Oynat"));
    await playing();
    expect(post).toHaveBeenCalledTimes(1);
    expect(elements[0]).toBe(first);
    window.history.pushState({}, "", "/profil");
    view.rerender(<PodcastContinuity><PodcastMini /></PodcastContinuity>);
    await waitFor(() => expect(first.pause.mock.calls.length).toBeGreaterThan(pauses + 2));
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

it("K047 · sistem duraklatmasında son ses işaretini ve hızı saklar, yeniden açınca aynı konuma gelir",async()=>{
  const first=render(full);
  await playing();
  await act(async()=>fireEvent.change(screen.getByRole("slider"),{target:{value:"89000"}}));
  fireEvent.click(button(/^Hız/));
  const sound=elements[0] as unknown as HTMLAudioElement;
  expect(sound.playbackRate).toBe(1.25);
  sound.currentTime=4.73;
  Object.defineProperty(sound,"paused",{value:true,configurable:true});
  act(()=>sound.onpause?.(new Event("pause")));
  expect(button("Oynat")).toBeTruthy();
  expect(localStorage.getItem("cp-pod-pos:prep:topic:5")).toBe("89730");
  first.unmount();
  render(full);
  await waitFor(()=>expect(screen.getByRole("slider")).toHaveProperty("value","89730"));
  fireEvent.click(button("Oynat"));
  await playing();
  expect(elements.at(-1)?.currentTime).toBeCloseTo(4.73);
  expect((elements.at(-1) as unknown as HTMLAudioElement).playbackRate).toBe(1.25);
});

it("K047 · kilit ekranı komutları aynı sesle bölüm ve saniye değiştirir, Bilge sorusunda bekler",async()=>{
  const handlers=new Map<MediaSessionAction,MediaSessionActionHandler|null>();
  const setPositionState=vi.fn();
  Object.defineProperty(navigator,"mediaSession",{configurable:true,value:{
    setActionHandler:(name:MediaSessionAction,handler:MediaSessionActionHandler|null)=>handlers.set(name,handler),setPositionState,
  }});
  try {
    const parts=chapters[0].lines.map((line,i)=>({title:i?"Sıvılar":"Katılar",lines:[line]}));
    vi.stubGlobal("fetch",vi.fn(async(_path:string,options:RequestInit)=>{
      const chapter=JSON.parse(String(options.body)).chapters[0];
      const line=lines.find(item=>item.text===chapter.lines[0].text);
      return new Response(JSON.stringify({type:"done",lines:[line]})+"\n");
    }));
    const ui=render(<ExamPodcastPlayer title="Podcast" chapters={parts} onFinish={vi.fn()}/>);
    await playing();
    const trigger=async (action:MediaSessionAction,seekTime?:number)=>{
      await waitFor(()=>expect(handlers.get(action)).toBeTypeOf("function"));
      await act(async()=>handlers.get(action)!({action,seekTime}));
    };
    await trigger("nexttrack");
    await waitFor(()=>expect((elements[0] as unknown as HTMLAudioElement).src).toBe(lines[1].url));
    await trigger("previoustrack");
    expect((elements[0] as unknown as HTMLAudioElement).src).toBe(lines[0].url);
    await trigger("seekto",89);
    expect(elements[0].currentTime).toBeCloseTo(4);
    expect(setPositionState).toHaveBeenLastCalledWith(expect.objectContaining({position:89,duration:95}));
    fireEvent.click(button("Bilge’ye sor"));
    const count = elements[0].play.mock.calls.length;
    await trigger("play");await trigger("previoustrack");
    expect(elements[0].play).toHaveBeenCalledTimes(count);
    ui.unmount();
    expect(handlers.get("previoustrack")).toBeNull();
  } finally {
    Reflect.deleteProperty(navigator,"mediaSession");
  }
});

it("depolama izni reddedilse de oynatma ve duraklatma sürer",async()=>{
  const read=vi.spyOn(Storage.prototype,"getItem").mockImplementation(()=>{throw new Error("denied");});
  const save=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("denied");});
  try {
    render(full);
    await playing();
    fireEvent.click(button("Duraklat"));
    expect(button("Oynat")).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
  } finally { read.mockRestore();save.mockRestore(); }
});

it.each(["devam", "saniye", "Bilge", "duraklat"])("K047 · geç gelen bölüme atlarken eski ses durur · %s", async mode => {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  Object.defineProperty(navigator, "mediaSession", { configurable: true, value: {
    setActionHandler: (name: MediaSessionAction, handler: MediaSessionActionHandler | null) => handlers.set(name, handler),
    setPositionState: vi.fn(),
  }});
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  try {
    const parts = chapters[0].lines.map((line, i) => ({ title: i ? "Sıvılar" : "Katılar", lines: [line] }));
    vi.stubGlobal("fetch", vi.fn(async (_path: string, options: RequestInit) => {
      const chapter = JSON.parse(String(options.body)).chapters[0];
      const index = chapter.title === "Sıvılar" ? 1 : 0;
      if (index === 1) await delayed;
      return new Response(JSON.stringify({ type: "done", lines: [lines[index]] }) + "\n");
    }));
    const allLoaded = vi.fn();
    render(<ExamPodcastPlayer title="Podcast" chapters={parts} onFinish={vi.fn()} onCreditsSpent={allLoaded} />);
    await playing();
    await waitFor(() => expect(handlers.get("nexttrack")).toBeTypeOf("function"));
    const sound = elements[0] as Sound & HTMLAudioElement;
    const oldTick = sound.ontimeupdate;
    const pauses = sound.pause.mock.calls.length;
    await act(async () => handlers.get("nexttrack")!({ action: "nexttrack" }));
    expect(sound.pause.mock.calls.length).toBeGreaterThan(pauses);
    await act(async () => oldTick?.call(sound, new Event("timeupdate")));
    expect(screen.getByRole("slider")).toHaveProperty("value", "85000");
    if (mode === "saniye") await act(async () => handlers.get("seekto")!({ action: "seekto", seekTime: 85.5 }));
    if (mode === "Bilge") fireEvent.click(button("Bilge’ye sor"));
    if (mode === "duraklat") await act(async () => handlers.get("pause")!({ action: "pause" }));
    await act(async () => { release(); });
    await waitFor(() => expect(allLoaded).toHaveBeenCalledTimes(1));
    if (mode === "devam" || mode === "saniye") {
      expect(sound.src).toBe(lines[1].url);
      expect(sound.play).toHaveBeenCalledTimes(2);
      expect(sound.currentTime).toBeCloseTo(mode === "saniye" ? 0.5 : 0);
    } else {
      expect(sound.play).toHaveBeenCalledTimes(1);
    }
  } finally {
    release();
    Reflect.deleteProperty(navigator, "mediaSession");
  }
});

it("K046 · tazyik araması, sabit ve klasör korunurken podcast 89. saniyeden sürer", async () => {
  const account = { draftScope: "owner" } as StudentAccountContext;
  const scopedPlayer = <StudentShellProvider account={account}>{full}</StudentShellProvider>;
  const first = render(scopedPlayer);
  await playing();
  await act(async () => fireEvent.change(screen.getByRole("slider"), { target: { value: "89000" } }));
  fireEvent.click(button("Duraklat"));
  first.unmount();
  const duration = "prep:topic:5";
  expect(localStorage.getItem("cp-pod-pos:owner:" + duration)).toBe("89000");
  const courses = [{ id:"prep", name:"Fizik", last:"2026-12-01" }, { id:"other", name:"Kimya", last:"2026-12-02" }];
  const entries = [
    { key:"recording", courseId:"prep", type:"Podcast", title:"Atmosfer basıncı", href:origin, source:"Atmosfer", resumeKey:duration },
    { key:"test", courseId:"other", type:"Soru", title:"Gaz basıncı", href:"/soru", source:"Kimya" },
    { key:"note", courseId:"other", type:"Not", title:"Özel not", href:"/not", source:"Basınç" },
  ];
  const search = vi.fn(async (path:string) => {
    const q = new URL(path,"https://local.invalid").searchParams.get("q") ?? "";
    return Response.json({ groups: groupLibrary(courses, entries, q, false, !q) });
  });
  vi.stubGlobal("fetch", search);
  const library = <StudentShellProvider account={account}><LibrarySearch /></StudentShellProvider>;
  const view = render(library);
  fireEvent.change(screen.getByRole("searchbox"), { target:{value:"tazyik"} });
  const topic = await screen.findByRole("heading",{ name:"Basınç · 2 ders · 3 içerik" });
  expect(topic).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Sabitle · Atmosfer basıncı"));
  fireEvent.click(screen.getByLabelText("Klasör · Gaz basıncı"));
  fireEvent.change(screen.getByLabelText("Klasör adı"),{ target:{value:"Yarın"} });
  fireEvent.click(button("Kaydet"));
  view.unmount();
  const reopened = render(library);
  const folders = screen.getByLabelText("Sabitlenenler ve klasörler");
  fireEvent.change(folders,{target:{value:"folder:Yarın"}});
  expect((await screen.findByRole("link",{name:/Gaz basıncı/})).getAttribute("href")).toBe("/soru");
  fireEvent.change(folders,{target:{value:"pinned"}});
  const play = await screen.findByRole("link",{name:/Atmosfer basıncı.*1:29/});
  expect(play.getAttribute("href")).toBe(origin);
  reopened.unmount();
  vi.stubGlobal("fetch",post);
  render(scopedPlayer);
  await waitFor(()=>expect(screen.getByRole("slider")).toHaveProperty("value","89000"));
  fireEvent.click(button("Oynat"));
  await playing();
  expect(elements.at(-1)?.currentTime).toBeCloseTo(4);
  expect(post.mock.calls.every(([url]) => !url.includes("credits"))).toBe(true);
});
