// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RealtimeCallScreen } from "@/components/chat/realtime/realtime-call-screen";
import { RealtimeCallBoard } from "@/components/chat/realtime/realtime-call-board";
import { HeartAtlas } from "@/components/chat/realtime/heart-atlas";
import { PracticeVocabulary } from "@/components/learning/practice-vocabulary";
import { heartModel } from "@/lib/lab/heart-model";
import { experimentFor, observe } from "@/lib/lab/lesson-experiment";
import { labScope, needsReview, readLab } from "@/lib/lab/review";
import { readWords, rememberWords } from "@/lib/lab/practice-words";
import { languagePractice } from "@/lib/tutor/realtime/language-practice";
import { applyCallUpdate, EMPTY_CALL_LINES, type CallLines } from "@/lib/tutor/realtime/call-screen";
import type { RealtimeTutorController } from "@/lib/tutor/realtime/use-realtime-tutor";

const owner = vi.hoisted(()=>({draftScope:"owner"}));
vi.mock("@/lib/student/student-shell-context",()=>({useStudentShellAccount:()=>owner}));
beforeEach(()=>vi.stubEnv("NEXT_PUBLIC_BILGE_LABS","on"));
afterEach(()=>{
  cleanup(); localStorage.clear(); vi.unstubAllEnvs(); vi.restoreAllMocks(); owner.draftScope="owner";
});

const change = (label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
const click = (name:string)=>fireEvent.click(screen.getByRole("button",{name}));
const value = (label:string)=>(screen.getByLabelText(label) as HTMLInputElement).value;
const show = (question:string,point=vi.fn(),prepId="lesson",complete=true)=>
  <RealtimeCallBoard board={{question,spoken:"Dersin kalan bölümü.",complete,automatic:true,key:question,card:null}}
    key={prepId+question} prepId={prepId} onPoint={point} open toggleRef={null} waiting={!complete} onToggle={vi.fn()}/>;

it("K054 · son sözü bekler, derse dönünce kendiliğinden tekrar açılmaz, her modelde son konumu getirir",async()=>{
  const point=vi.fn();
  const ui=render(show("Fonksiyonu anlat",point,"lesson",false));
  expect(screen.queryByRole("slider")).toBeNull();
  ui.rerender(show("Fonksiyonu anlat",point));
  change("x","5");
  expect(point.mock.lastCall?.[0]).toContain("25");
  click("Derse devam et");
  ui.rerender(show("Fonksiyonu anlat",point));
  expect(screen.queryByRole("slider")).toBeNull();
  expect(screen.getByText("Dersin kalan bölümü.")).toBeTruthy();
  ui.rerender(show("Net kuvvet ile ivmeyi anlat",point));
  change("Kütle","6");
  ui.rerender(show("Hücre yüzey hacim ilişkisini anlat",point));
  change("Kenar","4");
  ui.rerender(show("Python anlat",point));
  await screen.findByLabelText("Kod");
  change("Kod","print(47)");
  ui.rerender(show("Fonksiyonu anlat",point));
  expect(value("x")).toBe("5");
  ui.rerender(show("Net kuvvet ile ivmeyi anlat",point));
  expect(value("Kütle")).toBe("6");
  ui.rerender(show("Hücre yüzey hacim ilişkisini anlat",point));
  expect(value("Kenar")).toBe("4");
  ui.rerender(show("Python anlat",point));
  expect((await screen.findByLabelText("Kod") as HTMLTextAreaElement).value).toBe("print(47)");
  ui.rerender(show("Python anlat",point,"another"));
  expect(value("Kod")).not.toBe("print(47)");
  expect(point).toHaveBeenCalledTimes(3);
  ui.rerender(show("Net kuvvet için ipucu ver",point));
  expect(screen.queryByRole("slider")).toBeNull();
});

it("K059 · optik, direnç ve fonksiyonda tahmin ile model aynı bağıntıdan hesaplanır",()=>{
  expect(experimentFor("Kırılma ve noktasal ışık kaynağı","","")).toBeNull();
  expect(experimentFor("Paralel direnç için Ohm kanunu","","")).toBeNull();
  expect(experimentFor("Ters fonksiyon nedir?","","")).toBeNull();
  expect(experimentFor("Fonksiyon nedir?","","f(x)=x+1")).toBeNull();
  expect(experimentFor("","","$f(x) = x^{2}$")).toBe("quadratic");
  const ui=render(show("Noktasal ışık kaynağını anlat"));
  change("İsteğe bağlı tahmin","up");
  expect(readLab(labScope("owner","lesson"),"light")?.review).toBe(true);
  expect(observe("light",2).result).toBe(9);
  click("Hafif görünüm");
  expect(screen.getByText(observe("light",2).summary)).toBeTruthy();
  ui.rerender(show("Ohm kanununu anlat"));
  change("Direnç","3");
  expect(observe("circuit",3).result).toBe(4);
  expect(needsReview({kind:"quadratic",value:4,prediction:"up"},false)).toBe(false);
  expect(needsReview({kind:"quadratic",value:4,prediction:"same"},false)).toBe(true);
});

it("7.7 · tek arka planı döndürmeden derinliği değiştirir, katmanları ve odacığı saklar",async()=>{
  const front = heartModel(0), side = heartModel(90), back = heartModel(180);
  expect(front.faces.length).toBeGreaterThan(100);
  for (const [i,p] of front.centers.entries()) {
    expect(side.centers[i].x-140).toBeCloseTo(p.depth,9);
    expect(back.centers[i].x-140).toBeCloseTo(140-p.x,9);
    expect(back.centers[i].depth).toBeCloseTo(-p.depth,9);
  }
  expect(front.paths).not.toEqual(back.paths);
  const point=vi.fn();
  const ui=render(show("Kalbin yapısını anlat",point));
  await screen.findByLabelText("Kalbi döndür");
  change("Kalbi döndür","90");
  const count=ui.container.querySelectorAll("polygon").length;
  click("Dış duvar");
  expect(ui.container.querySelectorAll("polygon").length).toBeLessThan(count);
  change("Terim dili","2"); click("Ventriculus sinister");
  click("Yakınlaştır"); click("Derse devam et");
  expect(screen.getByText(/Son çalışman.*Ventriculus sinister/)).toBeTruthy();
  click("Deneyime dön");
  expect(value("Kalbi döndür")).toBe("90");
  expect(value("Terim dili")).toBe("2");
  expect(value("Odacık")).toBe("3");
  expect(screen.getByRole("button",{name:"Tümü"})).toBeTruthy();
  expect(point).toHaveBeenCalledTimes(1);
  ui.unmount();
  vi.spyOn(navigator,"hardwareConcurrency","get").mockReturnValue(2);
  render(<HeartAtlas topic="Kalbin yapısı" onPoint={point}/>);
  expect(screen.queryByLabelText("Kalbi döndür")).toBeNull();
  click("Sol karıncık");
  expect(point.mock.lastCall?.[0]).toContain("aort yoluyla");
});

it("7.8 ve 7.10 · cihazdaki parametreleri saklar, öğrenci metnini ve gözlemini kendiliğinden iletmez",async()=>{
  const point=vi.fn();
  const topic="Mars hakkında özel sorumu anlat";
  const ui=render(show(topic,point));
  await screen.findByLabelText("Gezegen");
  change("Gezegen","5");
  change("Ölçek","real"); change("Yakınlaştırma","90");
  click("Derse devam et");
  expect(screen.getByText(/Son çalışman.*Satürn/)).toBeTruthy();
  expect(JSON.stringify(localStorage)).not.toContain("özel");
  expect(point).not.toHaveBeenCalled();
  ui.unmount();
  const restored=render(show(topic,point));
  expect(value("Gezegen")).toBe("5");
  expect(value("Ölçek")).toBe("real");
  expect(value("Yakınlaştırma")).toBe("90");
  owner.draftScope="other";
  restored.rerender(show(topic,point));
  expect(value("Gezegen")).toBe("3");
  expect(value("Yakınlaştırma")).toBe("0");
  owner.draftScope="owner";
  restored.rerender(show(topic,point));
  expect(value("Gezegen")).toBe("5");
});

it("7.9 · önceki abluka ve sonraki sınır katmanlarını ayırır. Kaynak ve tarih seçimi geri gelir",async()=>{
  const point=vi.fn();
  render(show("Berlin ablukası ve hava köprüsünü anlat",point));
  await screen.findByLabelText("Abluka tarihi");
  expect(point).not.toHaveBeenCalled();
  change("Abluka tarihi","0");
  expect(screen.getByRole("status").textContent).toContain("henüz başlamadı");
  expect(screen.getByRole("status").textContent).toContain("Kara yolu kapalı");
  expect(screen.getByText(/ABD Dışişleri/).getAttribute("href")).toContain("history.state.gov");
  change("Abluka tarihi","2");
  expect(point.mock.lastCall?.[0]).toContain("12 Mayıs 1949");
  expect(point.mock.lastCall?.[0]).toContain("Kara yolu açıldı");
  expect(screen.getByText(/Berlin Belediyesi/).getAttribute("href")).toContain("berlin.de");
  click("Sınır ve göç");
  expect(point.mock.lastCall?.[0]).toContain("13 Ağustos 1961");
  change("Olay tarihi","2"); click("Potsdam"); click("İklim");
  click("Abluka ve ticaret");
  expect(point.mock.lastCall?.[0]).toContain("12 Mayıs 1949");
  click("Sınır ve göç");
  expect(point.mock.lastCall?.[0]).toContain("10 Kasım 1989 · Potsdam · Berlin iklimi");
  click("Derse devam et");
  expect(screen.getByText(/Son çalışman.*Potsdam.*iklimi/)).toBeTruthy();
  click("Deneyime dön");
  expect(value("Olay tarihi")).toBe("2");
  click("Abluka ve ticaret");
  expect(value("Abluka tarihi")).toBe("2");
});

it("K055–K056 · rol, seviye, Türkçe yardım ve serbest konuşma tercihi yalnız kesin sözlerden",()=>{
  const user=(text:string)=>({role:"user",text});
  const start=user("İngilizce havalimanı diyaloğu yapalım");
  const history=[start,user("A2 seviyesinde konuşalım"),user("Düzeltmeleri sona bırak"),user("Restoran rolüne geç")];
  expect(languagePractice(history)).toMatchObject({scene:"Restoran",language:"İngilizce",level:"A2"});
  expect(languagePractice([...history,user("Türkçe ipucu ver")])?.instruction).toContain("anahtar kelime");
  expect(languagePractice([...history,{...user("Serbest sohbete geç"),uncertain:true}])?.scene).toBe("Restoran");
  const free=languagePractice([...history,user("Serbest sohbete geç")]);
  expect(free?.instruction).toContain("Şimdi düzeltme yapmadan");
  expect(free?.scene).toBe("Serbest sohbet");
  expect(languagePractice([...history,user("Python anlat")])).toBeNull();
  expect(languagePractice([...history,user("HTML editörünü aç")])).toBeNull();
  expect(languagePractice([...history,user("Python kodu gösterme")])?.active).toBe(true);
});

it("K054 · aynı çağrıda fonksiyon, kuvvet, hücre, dil ve kod otomatik açılır, eski konu çalışması kaybolmaz",async()=>{
  const actor={status:"listening",muted:false,pushToTalk:true,reconnecting:false,imagesLeft:3,sendText:vi.fn(),
    getListeningState:()=>"quiet",readLevels:()=>({input:0,output:0})} as unknown as RealtimeTutorController;
  let state={lines:EMPTY_CALL_LINES,userIds:[] as string[]};
  let id=0;
  const point=vi.fn();
  const ask=(text:string)=>{
    id++;
    state=applyCallUpdate(state.lines,{role:"user",id:"u"+id,text,final:true},state.userIds);
    state=applyCallUpdate(state.lines,{role:"assistant",id:"a"+id,text:"Örneğe bakalım.",final:true},state.userIds);
    return <RealtimeCallScreen tutor={actor} characterName="Bilge" clockLine="00:14" prepId="lesson"
      notice={null} idleWarning={false} lines={state.lines} settings={null} card={null} onPhoto={vi.fn()}
      onType={vi.fn()} onEnd={vi.fn()} onMinimize={vi.fn()} onPoint={point}/>;
  };
  const ui=render(ask("Fonksiyonu anlat"));
  change("x","6");
  ui.rerender(ask("Kuvveti anlat"));
  change("Kütle","5");
  ui.rerender(ask("Hücreyi anlat"));
  change("Kenar","4");
  ui.rerender(ask("İngilizce havalimanı diyaloğu yapalım"));
  expect(value("Konuşma ortamı")).toBe("Havalimanı");
  ui.rerender(ask("Python ile değişkenleri göster"));
  await screen.findByLabelText("Kod");
  change("Kod","print(39)");
  ui.rerender(ask("Fonksiyonu anlat"));
  expect(value("x")).toBe("6");
  ui.rerender(ask("Kuvveti anlat"));
  expect(value("Kütle")).toBe("5");
  ui.rerender(ask("Hücreyi anlat"));
  expect(value("Kenar")).toBe("4");
  ui.rerender(ask("Python anlat"));
  expect(value("Kod")).toBe("print(39)");
  expect(actor.sendText).not.toHaveBeenCalled();
});

it("7.10 · yeniden deneme sırasında eski ölçümü geri getirmez ancak kavrama sorusunu korur",()=>{
  render(show("Kuvveti anlat"));
  change("İsteğe bağlı tahmin","up");
  expect(value("Kütle")).toBe("4");
  click("Tekrar dene");
  click("Derse devam et");
  expect(screen.getByText(/Net kuvvet sabitken kütle üç katına/)).toBeTruthy();
  click("Deneyime dön");
  expect(value("Kütle")).toBe("2");
  expect(value("İsteğe bağlı tahmin")).toBe("");
});

it("K055 · gerçek çağrı ekranı yalnız öğretmenin kesinleşen kelimelerini birer kez sözlüğe alır",async()=>{
  const sendText=vi.fn();
  const actor={status:"listening",muted:false,pushToTalk:true,reconnecting:false,imagesLeft:3,sendText,
    getListeningState:()=>"quiet",readLevels:()=>({input:0,output:0})} as unknown as RealtimeTutorController;
  const draw=(lines:CallLines)=><RealtimeCallScreen tutor={actor} characterName="Bilge" clockLine="00:14"
    notice={null} idleWarning={false} lines={lines} settings={null} card={null} onPhoto={vi.fn()}
    onType={vi.fn()} onEnd={vi.fn()} onMinimize={vi.fn()}/>;
  const ask=applyCallUpdate(EMPTY_CALL_LINES,{role:"user",id:"u1",text:"İngilizce havalimanı diyaloğu yapalım",final:true},[]).lines;
  const answer=(final:boolean,interrupted=false)=>applyCallUpdate(ask,{role:"assistant",id:"a1",final,interrupted,text:"Ticket, ticket. Passport! Private."},[]).lines;
  const ui=render(draw(answer(false)));
  expect(readWords("owner")).toHaveLength(0);
  ui.rerender(draw(answer(true,true)));
  expect(readWords("owner")).toHaveLength(0);
  ui.rerender(draw(answer(true)));
  await waitFor(()=>expect(readWords("owner")).toHaveLength(2));
  expect(JSON.stringify(localStorage)).not.toContain("Private");
  expect(sendText).not.toHaveBeenCalled();
  change("Konuşma ortamı","Restoran");
  expect(sendText).toHaveBeenCalledWith("Restoran rolüne geç");
  expect(rememberWords("owner","İngilizce","Tickets, passport.")).toBe(2);
  owner.draftScope="another";
  ui.rerender(draw(answer(true)));
  expect(readWords("another")).toEqual([]);
  owner.draftScope="owner";
  ui.unmount();
  render(<PracticeVocabulary empty={<p>Boş</p>}/>);
  expect(screen.getByText("Dil pratiği · 2 kelime")).toBeTruthy();
  click("Bu cihazdaki kelimeleri sil");click("Evet, kelimeleri sil");
  expect(screen.getByText("Boş")).toBeTruthy();
  expect(readWords("owner")).toEqual([]);
});

it.each([
  ["Python","x = 4\nprint(x/0)","x = 4\nprint(x/2)"],
  ["JavaScript","const adet = 2;\nadet = 3;","let adet = 2;\nconsole.log(adet);"],
  ["HTML","<h2>Başlık</h2>\n<p>Yanlış</h2>","<h2>Başlık</h2>\n<p>Düzeltildi</p>"],
  ["CSS","p {\ncolor: hatalı;\n}","p {\ncolor: teal;\n}"],
])("7.5 · %s satırını seçip düzeltir, çalıştırır, özel kodu öğretmene göndermez",async(lang,wrong,fixed)=>{
  const point=vi.fn();
  render(show(lang+" anlat",point));
  const field=await screen.findByLabelText("Kod") as HTMLTextAreaElement;
  change("Kod",wrong);click("Çalıştır");
  fireEvent.click(screen.getByRole("button",{name:/2\. satır/}));
  expect(field.value.slice(field.selectionStart,field.selectionEnd)).toBe(wrong.split("\n")[1]);
  change("Kod",fixed);click("Çalıştır");
  expect(point.mock.lastCall?.[0]).toContain("Örnek çalıştı");
  expect(JSON.stringify(point.mock.calls)).not.toContain(fixed);
});

it("K059 ve 7.10 · gökyüzü ile kalpte isteğe bağlı tahminden tek tekrar açar. Doğru yanıtta kapatır",async()=>{
  const scope=labScope("owner","lesson");
  const ui=render(show("Kalbin yapısını anlat"));
  await screen.findByLabelText("Dolaşım tahmini");
  expect(readLab(scope,"heart")).toBeNull();
  change("Dolaşım tahmini","pulmonary");
  expect(value("Odacık")).toBe("3");
  expect(readLab(scope,"heart")?.review).toBe(true);
  click("Derse devam et");click("Sağ karıncık");
  expect(readLab(scope,"heart")?.review).toBe(false);
  ui.rerender(show("Eksen eğikliğini anlat"));
  await screen.findByLabelText("Gündüz süresi tahmini");
  change("Gündüz süresi tahmini","16");
  expect(value("Eksen eğikliği")).toBe("0");
  expect(readLab(scope,"sky")?.review).toBe(true);
  click("Derse devam et");click("İki süre eşit");
  expect(readLab(scope,"sky")?.review).toBe(false);
});

it("K054 · gerçek kaydırıcı seçiliyken yeni ders açılır, devamda gözlem kalır, sözlü isteğe deney dayatılmaz", () => {
  let state = { lines: EMPTY_CALL_LINES, userIds: [] as string[] };
  const ask = (text:string, selected?:string) => {
    const id = state.userIds.length + 1;
    state = applyCallUpdate(state.lines,{role:"user",id:"u"+id,text,final:true},state.userIds,selected);
    state = applyCallUpdate(state.lines,{role:"assistant",id:"a"+id,text:"Örneğe bakalım.",final:true},state.userIds);
  };
  ask("Fonksiyonu anlat");
  const selection = observe("quadratic", 6).summary;
  ask("Burayı anlat", selection);
  expect(state.lines.focus?.step).toBe(selection);
  ask("Kuvveti anlat", selection);
  expect(state.lines.focus).toBeFalsy();
  expect(state.lines.pinned).toBeFalsy();
  ask("Eğik atışı anlat");
  ask("Sarkaç deneyini göster","Eğik atış. 49°.");
  expect(state.lines.pinned).toBeFalsy();
  ask("Eğik atışı anlat","Basit sarkaç. İp 100 cm.");
  expect(state.lines.pinned).toBeFalsy();
  const ui=render(show("Kuvveti sadece anlat, deney istemiyorum"));
  expect(screen.queryByRole("slider")).toBeNull();
  ui.rerender(show("Faiz artarsa ne olur?"));
  change("Yıllık oran","9");
  ui.rerender(show("Hücreyi anlat"));
  change("Kenar","4");
  ui.rerender(show("Faiz artarsa ne olur?"));
  expect(value("Yıllık oran")).toBe("9");
  expect(needsReview({kind:"interest",value:8,prediction:"up"},false)).toBe(false);
  expect(needsReview({kind:"interest",value:8,prediction:"same"},false)).toBe(true);
  owner.draftScope="other";
  ui.rerender(show("Faiz artarsa ne olur?"));
  expect(value("Yıllık oran")).toBe("4");
  const speech=(text:string)=>({role:"user" as const,text});
  expect(languagePractice([speech("İngilizce havalimanı diyaloğu yapalım"),speech("Faiz artarsa ne olur?")])?.active).toBeFalsy();
});

it("K054 · eski sarkaç kartı faiz sorusuna deney seçemez, politika sorusuna borç modeli açılmaz", () => {
  function stale(question:string) {
    return <RealtimeCallBoard board={{question,spoken:"Örneğe bakalım.",complete:true,automatic:true,key:question,
      card:{id:"stale",kind:"concept",title:"Basit sarkaç",body:"Sarkacın periyodu"}}}
      prepId="lesson" onPoint={vi.fn()} open toggleRef={null} waiting={false} onToggle={vi.fn()}/>;
  }
  const ui=render(stale("Faiz artarsa ne olur?"));
  expect(value("Yıllık oran")).toBe("4");
  ui.rerender(stale("Politika faizi artarsa enflasyon ne olur?"));
  expect(screen.queryByRole("slider")).toBeNull();
});

it("K054 · politika faizinin devamını basit faizle karıştırmaz, açık seçim ve yeni konu ayrılır", async () => {
  const { visibleLesson } = await import("@/lib/tutor/realtime/board-pages");
  let state = { lines: EMPTY_CALL_LINES, userIds: [] as string[] };
  let id = 0;
  function turn(text:string, selected?:string) {
    const question = { role:"user" as const, text, id:"q"+(++id), final:true };
    state = applyCallUpdate(state.lines,question,state.userIds,selected);
    state = applyCallUpdate(state.lines,{role:"assistant",text:"Örneğe bakalım.",id:"r"+id,final:true},state.userIds);
    const board = visibleLesson(state.lines,null)!;
    expect(board.question).toBe(text);
    return <RealtimeCallBoard board={board} prepId="lesson" onPoint={vi.fn()} open toggleRef={null} waiting={false} onToggle={vi.fn()}/>;
  }
  const question = "Faiz artarsa ne olur?";
  const ui = render(turn(question));
  change("Yıllık oran","9");
  ui.rerender(turn("TCMB’nin politika faizini anlat",observe("interest",9).summary));
  ui.rerender(turn(question));
  expect(screen.queryByRole("slider")).toBeNull();
  expect(screen.queryByText(/1\.000 TL/u)).toBeNull();
  ui.rerender(turn(question));
  expect(screen.queryByRole("slider")).toBeNull();
  ui.rerender(turn("Basit faizi anlat"));
  expect(value("Yıllık oran")).toBe("9");
  ui.rerender(turn("Merkez Bankası faiz kararını açıkla"));
  ui.rerender(turn("Fonksiyonu anlat"));
  ui.rerender(turn(question));
  expect(value("Yıllık oran")).toBe("9");
});
