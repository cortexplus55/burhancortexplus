// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PrivateStudy } from "@/components/duel/private-study";
import type { GroupCommand, GroupView } from "@/lib/learning/duel-workspace";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const group: GroupView = {
  goal: { revision: "g1", minutes: 15 },
  partner: { card: null, document: null },
  mine: { card: { revision: "first", shared: false }, document: null },
  practice: null,
};
const card = { material: { kind: "card", front: "Haber cümlesi", back: "Nokta" }, version: "source" };
function setup(reply: (c: GroupCommand) => Promise<Response> | Response) {
  vi.useFakeTimers();
  const commands: GroupCommand[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("/api/duels/ortak064/group");
    const { viewerId, command } = JSON.parse(String(init.body));
    expect(viewerId).toBe("owner");
    expect(init.cache).toBe("no-store");
    commands.push(command);
    return reply(command);
  });
  render(<PrivateStudy code="ortak064" viewerId="owner" owner studyMs={900000} />);
  return commands;
}
const click = async (name: string) => {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
};

it("izin öncesinde içerik gitmez, başka sekmede değişen izne eski önizleme uygulanmaz", async () => {
  let snapshot = group;
  const commands = setup(c => {
    if (c.action === "choices") return Response.json({ items: [{ id: "mine", label: "Bir kart" }] });
    if (c.action === "preview") return Response.json(card);
    if (c.action === "share") return new Response(null, { status: 409 });
    return Response.json(snapshot);
  });
  await click("Özel grup");
  expect(screen.getByText(/15 \/ 15 dk çalışıldı · Hedef tamamlandı/)).toBeTruthy();
  await click("Kart seç");
  await click("Bir kart");
  expect(screen.getByText("Nokta")).toBeTruthy();
  await click("Bu kartı paylaş");
  expect(commands.some(c => c.action === "share")).toBe(false);
  snapshot = { ...group, mine: { ...group.mine, card: { revision: "new", shared: false } } };
  await act(() => vi.advanceTimersByTimeAsync(5000));
  fireEvent.click(screen.getByRole("checkbox"));
  await click("Bu kartı paylaş");
  expect(commands.filter(c => c.action === "share")).toEqual([
    { action: "share", consent: true, kind: "card", id: "mine", revision: "first", version: "source" },
  ]);
  expect(screen.queryByText("Nokta")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("doğrulanamadı");
});

it("geri çekilen kartı kapatır, çevrimdışı kaldıktan sonra gelen yanıtı göstermez", async () => {
  let wait = false;
  let finish!: (response: Response) => void;
  const commands = setup(c => {
    if (c.action !== "open") return Response.json({ ...group, partner: { card: "active", document: null } });
    if (c.checkOnly) return new Response(null, { status: 404 });
    return wait ? new Promise<Response>(resolve => { finish = resolve; }) : Response.json(card);
  });
  await click("Özel grup");
  await click("Arkadaşının kartını aç");
  expect(screen.getByText("Nokta")).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(commands.at(-1)).toMatchObject({ action: "open", revision: "active", checkOnly: true });
  expect(screen.queryByText("Nokta")).toBeNull();
  await click("Grubu kapat");
  await click("Özel grup");
  wait = true;
  await click("Arkadaşının kartını aç");
  act(() => { window.dispatchEvent(new Event("offline")); });
  await act(async () => { finish(Response.json(card)); });
  expect(screen.queryByText("Nokta")).toBeNull();
  expect(screen.getByRole("button", { name: "Özel grup" })).toBeTruthy();
});
