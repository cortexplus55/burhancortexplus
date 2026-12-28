// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import {
  bindOfflineOwner, clearOfflineStudy, openOfflineStudy, STORAGE_KEY,
  syncOfflineProgress, type DailyBundle,
} from "../../mobile/www/offline-study.js";

afterEach(async()=>{
  await clearOfflineStudy();
  Reflect.deleteProperty(window,"Capacitor");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("6.7 · izinle dört türü şifreleyip kaydeder, ağsız kartı ve podcast’i okur, bağlantı dönünce bir kez eşitler",async()=>{
  const store=new Map<string,string>();
  const files=new Map<string,string>();
  Object.defineProperty(window,"Capacitor",{configurable:true,value:{
    async nativePromise(plugin:string,method:string,input:{key:string;value:string;path:string;data:string}) {
      if (plugin==="Filesystem") {
        if (method==="writeFile") files.set(input.path,input.data);
        if (method==="deleteFile") files.delete(input.path);
        return {data:files.get(input.path)};
      }
      if (method==="set") store.set(input.key,input.value);
      if (method==="remove") store.delete(input.key);
      return {value:store.get(input.key)??null};
    }
  }});
  vi.stubGlobal("crypto",webcrypto);
  const online=vi.spyOn(navigator,"onLine","get").mockReturnValue(true);
  const fetch=vi.fn(async()=>Response.json({synced:true}));
  vi.stubGlobal("fetch",fetch);
  vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
  const revoke=vi.fn();
  vi.stubGlobal("URL",{createObjectURL:vi.fn(()=>"blob:private"),revokeObjectURL:revoke});
  await bindOfflineOwner("sample-owner");
  const owner=store.get(STORAGE_KEY+".owner")!;
  const ticket=(n:number)=>"v1."+String(n).repeat(80);
  const pack:DailyBundle={
    owner,today:true,missingAudio:false,
    entries:[
      {kind:"lesson",title:"Basınç",lines:["Ders metni"],ticket:ticket(1)},
      {kind:"summary",title:"Basınç",lines:["Özet metni"],ticket:ticket(2)},
      {kind:"cards",title:"Basınç",cards:[{front:"Soru",back:"Yanıt metni"}],ticket:ticket(3)},
      {kind:"podcast",title:"Basınç",lines:["İlk cümle","Son cümle"],ticket:ticket(4)},
    ],
    audio:[new Uint8Array([82,1]),new Uint8Array([82,2])],
  };
  const prepare=vi.fn(async()=>pack);
  openOfflineStudy({prepare});
  const click=async(name:string)=>fireEvent.click(await screen.findByRole("button",{name},{timeout:4000}));
  await click("Wi-Fi ile günlük paket");
  expect(prepare).not.toHaveBeenCalled();
  for (const label of ["Yeni çevrimdışı parola","Parolayı tekrarla"]) {
    fireEvent.change(screen.getByLabelText(label),{target:{value:"gizli deneme parolası"}});
  }
  await click("İzin ver ve indir");
  await screen.findByText("Günlük paket hazır.",{},{timeout:4000});
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(files.size).toBe(1);
  expect(JSON.stringify([...store,...files])).not.toMatch(/Basınç|İlk cümle|gizli deneme|sample-owner/u);
  online.mockReturnValue(false);
  await click("Ders · Basınç"); expect(screen.getByText("Ders metni")).toBeTruthy();
  await click("Kayıtlarıma dön");
  await click("Özet · Basınç");expect(screen.getByText("Özet metni")).toBeTruthy();
  await click("Kayıtlarıma dön");
  await click("Podcast · Basınç");
  const speed=await screen.findByLabelText("Dinleme hızı",{},{timeout:4000});
  fireEvent.change(speed,{target:{value:"1.5"}});
  await click("Sonraki");
  expect(document.querySelector("audio")?.playbackRate).toBe(1.5);
  expect(screen.getByText("Son cümle").getAttribute("aria-current")).toBe("step");
  await click("Kayıtlarıma dön");
  expect(revoke).toHaveBeenCalledTimes(2);
  await click("1 kart · Basınç");await click("Soru");
  expect(screen.getByText("Yanıt metni")).toBeTruthy();
  await click("Bitir");
  await waitFor(()=>expect(store.get(STORAGE_KEY+"."+owner+".queue")).toBe(JSON.stringify([ticket(3)])));
  expect(fetch).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  await Promise.all([syncOfflineProgress(),syncOfflineProgress()]);
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/learning/offline-study",expect.objectContaining({
    method:"POST",body:JSON.stringify({ticket:ticket(3)}),
  }));
  await clearOfflineStudy();
  expect(files.size).toBe(0);
  expect(store.size).toBe(0);
},12000);
