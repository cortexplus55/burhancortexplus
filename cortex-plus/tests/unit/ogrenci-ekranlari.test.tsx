// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SettingsSearch } from "@/components/settings/settings-search";
import { ConversationModeSetting } from "@/components/settings/conversation-mode-setting";
import { OfflineReview } from "@/components/chat/offline-review";
import { RealtimeCallBoard } from "@/components/chat/realtime/realtime-call-board";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it.each([["MIKROFON","ses"], ["bas konus","ses"], ["kredi","kullanim"], ["görünüm","gorunum"], ["kvkk","gizlilik"]])(
  "profilde %s ile doğru bölüme gider", (term, id) => {
    render(<SettingsSearch profile />);
    const input = screen.getByRole("searchbox");
    fireEvent.change(input,{target:{value:term}});
    expect(screen.getByRole("link").getAttribute("href")).toBe("/ayarlar#" + id);
    fireEvent.change(input,{target:{value:"hafıza"}});
    expect(screen.queryByRole("link")).toBeNull();
  }
);

it("ayarlarda arama mikrofon tercihine odaklanır ve izni değiştirmez", () => {
  render(<><SettingsSearch /><ConversationModeSetting /></>);
  const toggle = screen.getByRole("switch") as HTMLInputElement;
  const before = toggle.checked;
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"MİKROFON"}});
  fireEvent.click(screen.getByRole("link"));
  expect(document.activeElement).toBe(toggle);
  expect(toggle.checked).toBe(before);
  expect(screen.queryByRole("link")).toBeNull();
});

it("bağlantı kesildiğinde son yanıtı ek istek yapmadan açar, boş metni gizler", () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  const view = render(<OfflineReview text="  "/>);
  expect(view.container.firstChild).toBeNull();
  view.rerender(<OfflineReview text="**İlk** adım" />);
  fireEvent.click(screen.getByText(/Son yanıtı tekrar oku/));
  expect(screen.getByText("İlk adım").closest("details")?.open).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
});

it("tahta son sonucu taşır, tek dokunuşla önceki sayfaya döner ve yeni satırda yeri kaybetmez", () => {
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(248);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
    return {top:0, bottom:248, height:this.tagName === "LI" ? 54 : 248} as DOMRect;
  });
  const board = { key:"sum", question:"Nasıl hesaplarım?", automatic:true, card:null, spoken:"1+1=2. 2+1=3. 3+1=4. 4+1=5. 5+1=6. 6+1=7." };
  const props = {open:true, waiting:false, toggleRef:null, onToggle:vi.fn()};
  const view = render(<RealtimeCallBoard board={board} {...props} />);
  const visible = () => Array.from(view.container.querySelectorAll("li:not([data-outside]) button"), button => button.textContent);
  expect(visible()).toEqual(["5+1=6.", "6+1=7."]);
  expect(view.container.querySelector("li[data-carry] button")?.textContent).toBe("5+1=6.");
  fireEvent.click(screen.getByRole("button", {name:"Önceki"}));
  expect(visible()).toEqual(["3+1=4.", "4+1=5.", "5+1=6."]);
  view.rerender(<RealtimeCallBoard board={{ ...board, spoken:board.spoken + " 7+1=8." }} {...props} />);
  expect(visible()).toEqual(["3+1=4.", "4+1=5.", "5+1=6."]);
  fireEvent.click(screen.getByRole("button", {name:"Sonraki"}));
  expect(visible()).toEqual(["5+1=6.", "6+1=7.", "7+1=8."]);
});
