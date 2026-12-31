// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FlashcardLibrary } from "@/components/learning/flashcard-deck";

import { POST } from "@/app/api/learning/flashcards/review/route";
import { makeFakeDb } from "./helpers/fake-supabase";

const auth = vi.hoisted(()=>vi.fn());
vi.mock("@/lib/api/guards",()=>({
  withUser:auth, errorResponse:(status:number,code:string)=>Response.json({code},{status}),
}));
afterEach(()=>{ cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); auth.mockReset(); });

const decks = [
  { id: "a", title: "Hücre", cards: [{ id: "1", front: "Mitokondri", back: "Enerji" }] },
  { id: "b", title: "Doku", cards: [{ id: "2", front: "Epitel", back: "Örtü" }] },
];

describe("çalışma kartları kütüphanesi", () => {
  it("desteleri ızgarada tutar; seçilince iki değerlendirme seçeneği gösterir", () => {
    render(<FlashcardLibrary decks={decks} />);
    expect(screen.queryByText("Tekrar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Hücre/ }));
    expect(screen.getByRole("button", { name: "Tekrar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hatırladım" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Çok Kolaydı" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kartı cevaba çevir" }));
    fireEvent.click(screen.getByRole("button", { name: "Hatırladım" }));
    expect(screen.getByText(/Deste kapandı/)).toBeTruthy();
    expect(screen.getByText(/Hatırladım: 1/)).toBeTruthy();
  });
});

it("K050 · iki kart sonra tekrar eder, yeniden gösterilen kartı ikinci kez saymaz", () => {
  const cards = Array.from({length:4}, (_, i) => ({id:String(i), front:"Soru " + i, back:"Cevap " + i}));
  render(<FlashcardLibrary decks={[{id:"d", title:"Fizik", cards}]} />);
  const flip = () => fireEvent.click(screen.getByRole("button", {name:"Kartı cevaba çevir"}));
  function grade(right: boolean) {
    flip();
    const back = screen.getByRole("button", {name:"Kartı soruya çevir"});
    fireEvent.touchStart(back, {touches:[{clientX:100,clientY:100}]});
    fireEvent.touchEnd(back, {touches:[],changedTouches:[{clientX:right ? 180 : 20,clientY:105}]});
  }
  expect(screen.getByRole("button", {name:/Dinle/})).toBeTruthy();
  grade(false); grade(true); grade(true);
  expect(screen.getByText("Soru 0")).toBeTruthy();
  grade(true);
  expect(screen.getByText("Soru 3")).toBeTruthy();
  grade(true);
  expect(screen.getByText(/Tekrar: 1 · Hatırladım: 3/)).toBeTruthy();
});

it("6.10 · yalnız seçilen kartı önizler, cevapları açık seçimle ekler", () => {
  render(<FlashcardLibrary decks={[{id:"d",title:"Fizik",cards:decks.flatMap(row => row.cards)}]} />);
  fireEvent.click(screen.getByText("PDF için seç"));
  expect(screen.queryByTitle("PDF önizlemesi")).toBeNull();
  fireEvent.click(screen.getByLabelText(/Kart 2/));
  const frame = screen.getByTitle("PDF önizlemesi") as HTMLIFrameElement;
  const contents = () => frame.contentDocument!.body.textContent;
  expect(contents()).toContain("Epitel");
  expect(contents()).not.toMatch(/Örtü|Mitokondri|Enerji/);
  fireEvent.click(screen.getByLabelText("Cevapları ekle"));
  expect(contents()).toContain("Örtü");
  fireEvent.click(screen.getByLabelText("Cevapları ekle"));
  expect(contents()).not.toContain("Örtü");
});

it("6.6 · Tekrar iki kart sonra geri gelir, takvimde yalnız ilk yanıt kullanılır ve deste değişince tarih korunur",async()=>{
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date("2026-12-27T22:00:00Z"));
  const uuid = (n:number) => "00000000-0000-4000-8000-00000000000" + n;
  const userId = uuid(1), setId = uuid(2), examId = uuid(3);
  const cards = Array.from({length:4},(_,i)=>({id:uuid(i+4),front:"Soru "+i,back:"Yanıt "+i}));
  const database = makeFakeDb({
    exam_preps:[{id:examId,user_id:userId,exam_date:"2026-12-31"}],
    // Simulate the joined set/card rows returned by PostgREST.
    flashcard_sets:cards.map(card=>({id:setId,user_id:userId,"flashcards.id":card.id,flashcards:[{id:card.id}]})),
    flashcard_reviews:[],
  });
  auth.mockResolvedValue({ok:true,ctx:{userId,service:database.client}});
  const save = vi.fn((url:string, init:RequestInit)=>POST(new Request("https://test.invalid"+url,init)));
  vi.stubGlobal("fetch",save);
  const plan = {exams:[{id:examId,date:"2026-12-31",label:"Yazılı"}],suggested:"",dates:{},incomplete:false};
  render(<FlashcardLibrary decks={[{id:setId,title:"Fizik",cards,plan},decks[1]]} />);
  fireEvent.click(screen.getByRole("button",{name:/Fizik/}));
  fireEvent.change(screen.getByRole("combobox"),{target:{value:examId}});
  function grade(knew:boolean) {
    fireEvent.click(screen.getByRole("button",{name:"Kartı cevaba çevir"}));
    fireEvent.click(screen.getByRole("button",{name:knew ? "Hatırladım" : "Tekrar"}));
  }
  grade(false); grade(true); grade(true);
  expect(screen.getByText("Soru 0")).toBeTruthy();
  grade(true); grade(true);
  const summary = await screen.findByText(/Sonraki tekrar/);
  expect(summary.textContent).toContain("29 Aralık 2026");
  expect(screen.getByText(/Kart 2, 3, 4/).textContent).toContain("30 Aralık 2026");
  expect(save).toHaveBeenCalledTimes(4);
  expect(save.mock.calls.every(([url])=>url==="/api/learning/flashcards/review")).toBe(true);
  expect(JSON.parse(String(save.mock.calls[0][1].body))).toEqual({setId,cardId:cards[0].id,examId,knew:false});
  expect(database.db.tables.flashcard_reviews).toHaveLength(4);
  expect(database.db.tables.flashcard_reviews.find(row=>row.card_key.endsWith(cards[0].id))).toMatchObject({
    last_rating:"missed", lapses:1, interval_days:1, reps:0,
  });
  expect(database.db.tables.credit_reservations ?? []).toEqual([]);
  fireEvent.click(screen.getByText("Destelere dön"));
  expect(screen.getByRole("button",{name:/Fizik/}).textContent).toContain("29 Aralık 2026");
  expect(screen.getByRole("button",{name:/Doku/}).textContent).not.toContain("Aralık");
});

it("6.6 · bağlantı hatasında tarih uydurmaz ve kaydı ilk seçimle yeniden dener",async()=>{
  const save = vi.fn().mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce(Response.json({dueOn:"2026-12-30"}));
  vi.stubGlobal("fetch",save);
  render(<FlashcardLibrary decks={[{...decks[0],plan:{exams:[],suggested:"",dates:{},incomplete:false}}]} />);
  fireEvent.click(screen.getByRole("button",{name:"Kartı cevaba çevir"}));
  fireEvent.click(screen.getByRole("button",{name:"Hatırladım"}));
  await screen.findByRole("alert");
  expect(screen.queryByText(/Sonraki tekrar/)).toBeNull();
  fireEvent.click(screen.getByText("Kaydı yeniden dene"));
  expect((await screen.findByText(/Sonraki tekrar/)).textContent).toContain("30 Aralık 2026");
  expect(save.mock.calls[0][1].body).toEqual(save.mock.calls[1][1].body);
});

it("K050 · yeni oturumda yalnız bugün ve geçmişte kalanları en eskiden başlatır, tarih kaydı sırayı bozmaz", async () => {
  const save = vi.fn(async () => Response.json({dueOn:"2026-12-31"}));
  vi.stubGlobal("fetch", save);
  const cards = ["Yarın", "Bugün", "Dün", "Yeni"].map((front,i)=>({id:String(i),front,back:"Cevap"}));
  const plan = {exams:[], suggested:"", dates:{"0":"2026-12-30","1":"2026-12-29","2":"2026-12-28"},incomplete:false};
  render(<FlashcardLibrary today="2026-12-29" decks={[{id:"s",title:"Fizik",cards,plan}]} />);
  expect(screen.getByText("Bugünkü tekrar · 2 kart")).toBeTruthy();
  expect(screen.getByText("Dün")).toBeTruthy();
  function grade() {
    fireEvent.click(screen.getByRole("button",{name:"Kartı cevaba çevir"}));
    fireEvent.click(screen.getByRole("button",{name:"Hatırladım"}));
  }
  grade();
  await screen.findByText(/Kart 3$/);
  expect(screen.getByText("Bugün")).toBeTruthy();
  grade();
  await screen.findByText(/Kart 2, 3$/);
  expect(screen.getByText("Deste kapandı.")).toBeTruthy();
  expect(screen.queryByText("Yarın")).toBeNull();
  expect(save.mock.calls).toHaveLength(2);
  fireEvent.click(screen.getByText("Tüm desteyi aç"));
  expect(screen.getByText("Yarın")).toBeTruthy();
  expect(save.mock.calls).toHaveLength(2);
});

it("K050 · İstanbul gece yarısında vadesi gelen deste önce açılır, diğer deste karışmaz", () => {
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date("2026-12-28T21:00:00Z"));
  const sets = decks.map((deck,i)=>({...deck, plan:{exams:[],suggested:"",incomplete:false,
    dates:{[deck.cards[0].id]: i ? "2026-12-29" : "2026-12-30"}}}));
  render(<FlashcardLibrary decks={sets} />);
  const first = screen.getAllByRole("listitem")[0];
  expect(first.textContent).toContain("Doku");
  expect(first.textContent).toContain("Bugünkü tekrar · 1 kart");
  fireEvent.click(screen.getByRole("button",{name:/Doku/}));
  expect(screen.getByText("Epitel")).toBeTruthy();
  expect(screen.queryByText("Mitokondri")).toBeNull();
});

it("K050 · açık kütüphaneye gece yarısından sonra dönünce vadesi gelen deste başa geçer", () => {
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date("2026-12-28T20:59:59Z"));
  const sets = decks.map((deck,i)=>({...deck, plan:{exams:[],suggested:"",incomplete:false,
    dates:{[deck.cards[0].id]: i ? "2026-12-29" : "2026-12-30"}}}));
  render(<FlashcardLibrary today="2026-12-28" decks={sets} />);
  expect(screen.queryByText(/Bugünkü tekrar/)).toBeNull();
  vi.setSystemTime(new Date("2026-12-28T21:00:01Z"));
  fireEvent(document,new Event("visibilitychange"));
  const first = screen.getAllByRole("listitem")[0];
  expect(first.textContent).toContain("Doku");
  expect(first.textContent).toContain("Bugünkü tekrar · 1 kart");
});

it("K050 · gün değişince açık kart ve kayıt korunur, yeni günün ilk cevabı yeniden kaydedilir", async () => {
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date("2026-12-28T20:59:55Z"));
  const save = vi.fn().mockResolvedValueOnce(Response.json({dueOn:"2026-12-29"}))
    .mockResolvedValueOnce(Response.json({dueOn:"2026-12-30"}));
  vi.stubGlobal("fetch",save);
  const plan = {exams:[], suggested:"", dates:{"1":"2026-12-28","2":"2026-12-29"},incomplete:false};
  render(<FlashcardLibrary today="2026-12-28" decks={[{...decks[0],cards:decks.flatMap(d=>d.cards),plan}]} />);
  const flip = () => fireEvent.click(screen.getByRole("button",{name:"Kartı cevaba çevir"}));
  const grade = () => fireEvent.click(screen.getByRole("button",{name:"Hatırladım"}));
  flip(); grade();
  await screen.findByText(/Kart 1, 2$/);
  fireEvent.click(screen.getByText("Bir tur daha"));
  flip();
  vi.setSystemTime(new Date("2026-12-28T21:00:02Z"));
  fireEvent(window,new Event("pageshow"));
  expect(screen.getByRole("button",{name:"Kartı soruya çevir"})).toBeTruthy();
  expect(screen.getByText("Mitokondri")).toBeTruthy();
  expect(save).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button",{name:/Bugünkü tekrarı aç/}));
  expect(screen.getByText("Bugünkü tekrar · 2 kart")).toBeTruthy();
  flip(); grade();
  await screen.findByText(/Kart 1$/);
  expect(save).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Epitel")).toBeTruthy();
});

it("K050 · dokunma tıklama üretmese de çevirir, uyumluluk tıklaması geri döndürmez", () => {
  render(<FlashcardLibrary decks={[decks[0]]} />);
  const card = screen.getByRole("button",{name:"Kartı cevaba çevir"});
  const touch = (x:number, y:number) => {
    fireEvent.touchStart(card,{touches:[{clientX:120,clientY:110}]});
    fireEvent.touchEnd(card,{touches:[],changedTouches:[{clientX:x,clientY:y}]});
  };
  touch(180,110);
  touch(119,165);
  expect(card.getAttribute("aria-expanded")).toBe("false");
  touch(122,111);
  expect(card.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(card,{detail:1});
  expect(card.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByText("Mitokondri").closest(".cs-flashcard-face")?.getAttribute("aria-hidden")).toBe("true");
  touch(120,110);
  expect(card.getAttribute("aria-expanded")).toBe("false");
});

it("K050 · son kaydırmanın ardından click gelmese de Bir tur daha çalışır, sürükleme tur açmaz", () => {
  render(<FlashcardLibrary decks={[{ id: "d", title: "Biyoloji", cards: [{ id: "c", front: "Soru", back: "Cevap" }] }]} />);
  const button = (name: string) => screen.getByRole("button", { name });
  fireEvent.click(button("Kartı cevaba çevir"));
  const swipe = (target: HTMLElement, x: number) => {
    fireEvent.touchStart(target, { touches: [{ clientX: 80, clientY: 90 }] });
    fireEvent.touchEnd(target, { touches: [], changedTouches: [{ clientX: x, clientY: 90 }] });
  };
  swipe(button("Kartı soruya çevir"), 160);
  swipe(button("Bir tur daha"), 140);
  swipe(button("Bir tur daha"), 82);
  expect(button("Kartı cevaba çevir")).toBeTruthy();
});

it("K050 · gece yarısını geçen başarısız yanıt aynı güne aittir, gün değişmişse yeni yanıt sayılmaz", async()=>{
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date("2026-12-29T20:59:58Z"));
  const save = vi.fn().mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce(Response.json({code:"review_day_changed"},{status:409}));
  vi.stubGlobal("fetch",save);
  render(<FlashcardLibrary decks={[{...decks[0],plan:{exams:[],suggested:"",dates:{"1":"2026-12-29"},incomplete:false}}]} />);
  fireEvent.click(screen.getByRole("button",{name:"Kartı cevaba çevir"}));
  fireEvent.click(screen.getByRole("button",{name:"Hatırladım"}));
  await screen.findByRole("alert");
  vi.setSystemTime(new Date("2026-12-29T21:00:02Z"));
  fireEvent(window,new Event("pageshow"));
  fireEvent.click(screen.getByText("Kaydı yeniden dene"));
  await screen.findByText(/Önceki yanıt yeni bir tekrar olarak kaydedilmedi/);
  expect(save.mock.calls.map(([,init])=>new Headers(init.headers).get("X-Card-Review-Day"))).toEqual(["2026-12-29","2026-12-29"]);
  expect(screen.queryByText("Kaydı yeniden dene")).toBeNull();
  expect(screen.getByRole("button",{name:"Takvimi yenile"})).toBeTruthy();
});
