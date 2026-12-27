// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExamPodcastPlayer } from "@/components/parity/exam-podcast-player";
import { PodcastContinuity, PodcastMini } from "@/components/parity/podcast-continuity";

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
const post = vi.fn(async (path: string, _options: RequestInit) => {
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
  it("89. saniyede duraklatma yerini korur, Bilge ise yalnız etkin cümleyi alır ve başından sürdürür", async () => {
    render(full);
    await playing();
    const seek = screen.getByRole("slider", { name: "Ses konumu" }) as HTMLInputElement;
    await act(async () => fireEvent.change(seek, { target: { value: "89000" } }));
    expect(elements[0].currentTime).toBe(4);
    fireEvent.click(button("Duraklat"));
    fireEvent.click(button("Oynat"));
    await playing();
    expect(elements[0].currentTime).toBe(4);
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
    expect(elements[0].currentTime).toBe(0);
    expect(screen.getByRole("slider")).toHaveProperty("value", "85000");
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
