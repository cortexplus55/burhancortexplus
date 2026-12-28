// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { webcrypto } from "node:crypto";
import { DocumentCompare } from "@/components/documents/document-compare";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { pageChanges } from "@/lib/documents/revision";

vi.mock("@/components/parity/source-page-drawer", () => ({ SourcePageButton: () => null }));
vi.mock("@/components/parity/lesson-rich-text", () => ({ RichBody: ({text}:{text:string}) => <span>{text}</span> }));
const pdfs = [{id:"new",name:"Yeni.pdf",date:"12"},{id:"old",name:"Eski.pdf",date:"11"}];
const cost = CREDIT_COSTS.flashcards;
const deck = { kind: "flashcards", topic:"Değişen sayfalar", setId:"set", credits:cost,
  cards:Array.from({length:5},(_,i)=>({front:"Soru " + i,back:"Açıklama " + i})) };
const click = (text: string) => fireEvent.click(screen.getByText(text));
const offer = "5 ek kart hazırla · " + cost + " Kredi";
const confirm = "Onayla · " + cost + " Kredi";
beforeEach(() => {
  vi.stubGlobal("crypto",webcrypto);
  vi.stubEnv("NEXT_PUBLIC_PDF_REVISION_DECK","on");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function setup(count:number, pages:number[], partial=false) {
  const rows = Array.from({length:count},(_,i)=>({page_number:i+1,text_content:"Önce " + i,clean_text:null}));
  const newer = rows.map(row => pages.includes(row.page_number) ? {...row,text_content:"Yeni sayfa"} : row);
  const report = {...pageChanges(rows,newer,count,count),identical:false,partial,
    topics:[{title:"Hücre",pages,outputs:["Kartlar"]}],citations:[]};
  const orders: Record<string, unknown>[]=[];
  const fetch = vi.fn(async (url:string,init?:RequestInit) => {
    if (url === "/api/tutor/study-deck" && init?.method === "POST") {
      orders.push(JSON.parse(String(init.body)));
      if (orders.length === 1) throw new Error("Yanıt kaybı");
      return Response.json(deck);
    }
    if (url !== "/api/documents/compare?before=old&after=new" || init?.method) throw new Error(url);
    return Response.json(report);
  });
  vi.stubGlobal("fetch",fetch);
  return {orders,fetch};
}

async function open(same:number) {
  render(<DocumentCompare pdfs={pdfs} />);
  click("PDF sürümlerini karşılaştır");
  click("Karşılaştır · 0 Kredi");
  await screen.findByText(new RegExp(same+" sayfanın metni aynı"));
}

it.each([[10,[7]],[100,[1,5,23,47,98]]] as const)("K086 · %i sayfada yalnız yeni sayfalar, onay, iptal, çift dokunuş, kayıp yanıt ve geri dönüş",async(count,pages)=>{
  const {orders,fetch} = setup(count,[...pages]);
  await open(count-pages.length);
  expect(screen.getByText(/Hücre/)).toBeTruthy();
  expect(screen.getByText("Yeni PDF · s. "+pages.join(", "))).toBeTruthy();
  click(offer);
  click("Vazgeç");
  expect(fetch).toHaveBeenCalledTimes(1);
  click(offer);
  const button = screen.getByText(confirm);
  fireEvent.click(button);
  fireEvent.click(button);
  fireEvent.click(await screen.findByText("Aynı işlemi tekrar dene"));
  await screen.findByText("Kart 1 / 5");
  expect(orders).toHaveLength(2);
  expect(orders[0]).toEqual({operationId:expect.stringMatching(/^[a-f0-9]{8}-.{4}-8.{3}-[89ab].{3}-.{12}$/),
    history:[],message:"Bu PDF’den 5 kart hazırla",documentId:"new",revision:{before:"old",pages,credits:cost}});
  expect(orders[1]).toEqual(orders[0]);
  cleanup();
  await open(count-pages.length);
  click(offer);
  click(confirm);
  await waitFor(()=>expect(orders).toHaveLength(3));
  expect(orders[2]).toEqual(orders[0]);
  expect(fetch).toHaveBeenCalledTimes(5);
});

it.each([["off",false,1],["on",true,1],["on",false,6]] as const)("Eksik, sınır üstü veya kapalı akışta ücretli düğme yok · %s %s %i",async(flag,partial,length)=>{
  vi.stubEnv("NEXT_PUBLIC_PDF_REVISION_DECK",flag);
  const {fetch} = setup(10,Array.from({length},(_,i)=>i+1),partial);
  await open(10-length);
  expect(screen.queryByText(offer)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});
