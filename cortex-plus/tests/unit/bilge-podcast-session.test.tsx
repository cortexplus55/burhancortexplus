// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PodcastOffer, usePodcastSession } from "@/components/chat/realtime/podcast-offer";
import { readPodcastCommand } from "@/lib/tutor/deck-intent";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const message = "Üslü sayılar hakkında kısa bir podcast hazırla";
const command = readPodcastCommand(message)!;
const initial = "10000000-0000-4000-a000-000000000123";
const ready = { podcastId: initial, length: "ozet", title: "Üslü sayılar", source: { kind: "topic" },
  chapters: [{ title: "Taban", lines: [{ speaker: "ada", text: "Taban çarpılan sayıyı gösterir." }] }] };
function Panel({ id = initial, voice = false }: { id?: string; voice?: boolean }) {
  const session = usePodcastSession(id);
  const content = <PodcastOffer request={{ operationId: id, history: [], message }} command={command}
    session={session} close={vi.fn()} onStart={vi.fn()} />;
  return voice ? <aside>{content}</aside> : <section>{content}</section>;
}

it("K048 · konuşmadan sohbete taşınan onay, tek istekle kayıtlı bölüme gider", async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>(r => { finish = r; });
  const fetcher = vi.fn(async (_path: string, opts: RequestInit) =>
    opts.method === "POST" ? pending : Response.json({ total: 60, price: 30 }));
  vi.stubGlobal("fetch", fetcher);
  const page = render(<Panel voice />);
  fireEvent.click(await screen.findByText("Podcast hazırla · 30 Kredi"));
  page.rerender(<Panel />);
  expect(screen.getByRole("status").textContent).toContain("hazırlanıyor");
  expect(screen.queryByRole("button")).toBeNull();
  finish(Response.json(ready));
  expect((await screen.findByRole("link")).getAttribute("href")).toContain(ready.podcastId);
  page.rerender(<Panel voice />);
  expect(screen.getByRole("link").textContent).toContain("Kayıtlı");
  expect(fetcher).toHaveBeenCalledTimes(2);
  page.rerender(<Panel id="10000000-0000-4000-a000-000000000456" />);
  await screen.findByText("Podcast hazırla · 30 Kredi");
  expect(screen.queryByRole("link")).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(3);
});
