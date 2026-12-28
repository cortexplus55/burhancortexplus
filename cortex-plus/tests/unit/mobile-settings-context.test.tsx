// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SettingsSearch } from "@/components/settings/settings-search";
import { ConversationModeSetting } from "@/components/settings/conversation-mode-setting";
import { RealtimeVoiceSettings } from "@/components/chat/realtime/realtime-voice-settings";
import { PlusSheet } from "@/components/mobile/plus-sheet";
import { plusContext, plusShortcuts } from "@/lib/mobile/plus-context";
import { plusGroups } from "@/lib/mobile/home";

vi.mock("next/navigation", () => ({ usePathname: () => "/ogretmen", useRouter: () => ({}) }));
vi.mock("@/components/teacher/teacher-character-picker", () => ({ TeacherCharacterPicker: () => null }));
vi.mock("@/components/chat/realtime/lesson-memory-settings", () => ({ LessonMemorySettings: () => null }));
afterEach(cleanup);

it("K072 profil aramasından mikrofon tercihine bağlanır", () => {
  render(<SettingsSearch profile />);
  const input = screen.getByRole("searchbox");
  fireEvent.change(input,{target:{value:"MIKROFON"}});
  expect(screen.getByRole("link").getAttribute("href")).toBe("/ayarlar#ses");
  fireEvent.change(input,{target:{value:"bulunamadı"}});
  expect(screen.queryByRole("link")).toBeNull();
});

it("K072 ayarlarda doğrudan dinleme anahtarına odaklanır", () => {
  render(<><SettingsSearch /><ConversationModeSetting /></>);
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"MİKROFON"}});
  fireEvent.click(screen.getByRole("link"));
  expect(document.activeElement).toBe(screen.getByRole("switch"));
});

it("K072 dersten ayrılmadan dinleme modu değişir, odak aynı düğmeye döner", () => {
  const update = vi.fn();
  render(<RealtimeVoiceSettings voice="marin" sessionVoice="marin" speed={1} pushToTalk
    onVoice={vi.fn()} onSpeed={vi.fn()} onPushToTalk={update} />);
  const trigger = screen.getByRole("button",{name:"Ses ayarları"});
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("switch",{name:"Eller serbest"}));
  expect(update).toHaveBeenCalledWith(false);
  fireEvent.keyDown(document,{key:"Escape"});
  expect(document.activeElement).toBe(trigger);
});

const a = "ac189992-b330-41a8-bf06-ccb0084fe15a";
const b = "58c6abdd-955f-46ff-a518-5a5d0db80285";
it.each(["/ogretmen","/dokumanlar/"+b,"/deneme-sinavlari/"+b+"/deneme/"+a,"/deneme-sinavlari/"+b+"/deneme/kurulum"])("K077 %s üç kısa yol ve diğer işlemler", async path => {
  const context = plusContext(path,a);
  render(<PlusSheet open onOpenChange={vi.fn()} lastPrepId={context.prepId} context={context} />);
  const quick = await screen.findByRole("region",{name:"Hızlı işlemler"});
  const links = within(quick).getAllByRole("link").map(el => el.getAttribute("href") ?? "");
  expect(links).toHaveLength(3);
  for(const link of links) {
    expect(link).toContain(path === "/ogretmen" ? a : b);
    expect(link).not.toContain("baslat=");
    if (path.includes("dokumanlar")) expect(link).toContain("documentId="+b);
  }
  if(context.examId) expect(links).toContain(path);
  if(context.setup) expect(links[0]).toContain("kaynak=ekle");
  const details = screen.getByText("Tüm işlemler").closest("details")!;
  expect(details.open).toBe(true);
  fireEvent.click(screen.getByText("Tüm işlemler"));
  expect(details.open).toBe(false);
  fireEvent.click(screen.getByText("Tüm işlemler"));
  expect(details.open).toBe(true);
  expect(within(details).getAllByRole("link")).toHaveLength(plusGroups(context.prepId).flatMap(group => group.items).length);
});

it("K077 başka bir kaynağın kimliğini öneriye taşımaz", () => {
  expect(plusShortcuts(plusContext("/dokumanlar/gecersiz",a))).toEqual([]);
  expect(plusShortcuts(plusContext("/ayarlar",a))).toEqual([]);
});

it("K071 · profil, öğretmen hafızası kapalıysa bağlantı sunmaz ve açıksa ayardaki bölüme gider", () => {
  const view = render(<SettingsSearch profile />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "hafıza" } });
  expect(screen.queryByRole("link")).toBeNull();
  view.rerender(<SettingsSearch profile memoryAvailable />);
  expect(screen.getByRole("link").getAttribute("href")).toBe("/ayarlar#ogretmen-notlari");
});
