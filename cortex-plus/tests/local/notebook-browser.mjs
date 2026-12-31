/**
 * Proje kökünde node --test tests/local/notebook-browser.mjs
 * Playwright Chromium (veya CHROME_BIN) ile pdftotext gerekir.
 * Üretim bileşenleri, PDF.js ve kütüphane rotası çalışır. Hesap, veritabanı
 * ve el yazısı yanıtı yereldir. Tarayıcıdan dışarı istek gönderilmez.
 * Yazdırılan HTML, işletim sistemi penceresi yerine Chromium PDF'e verilir.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import fs from "node:fs";
import { chromium } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const server = `
import {makeFakeDb} from './tests/unit/helpers/fake-supabase';
export {POST,GET} from './src/app/api/learning/library/route';
const id=(n:number)=>"00000000-0000-4000-8000-00000000000"+n;
const user=id(1),course=id(2),doc=id(3),topic=id(4),note=id(5);
export function prepare(text:string){
 const db=makeFakeDb({exam_preps:[{id:course,user_id:user,document_id:doc,title:'Fizik'}],wallets:[{user_id:user,credits:38}],
 documents:[{id:doc,user_id:user,status:'completed',file_name:'Enerji.pdf'}],document_pages:[{document_id:doc,page_number:3,clean_text:text}],
 exam_prep_topics:[{id:topic,label:'Enerji',exam_prep_id:course}],
 topic_quotes:[{id:note,document_id:doc,topic_id:topic,quote:"Gizli not 43",source_page:1,notebook_page:2,user_id:user,exam_prep_id:course}]});
 globalThis.testAuth={ok:true,ctx:{service:db.client,userId:user}};
 return db;
}
`;

const surface = `
import {createRoot} from "react-dom/client";
import { FlashcardLibrary } from "./src/components/learning/flashcard-deck";
import { PaperExamRunner } from "./src/components/parity/paper-exam-runner";
import { LibrarySearch } from "./src/components/parity/library-search";
import { SourcePdfViewer } from "./src/components/parity/source-pdf-viewer";
import MathNotebook from "./src/components/board/math-notebook";
import {readNotebook,notebookKey} from "./src/lib/board/notebook-draft";
const root = createRoot(document.getElementById('app')!);
const screen = location.pathname.slice(1);
const storageKey = notebookKey("owner","p1");
const doc="00000000-0000-4000-8000-000000000003";
const fixtures={
cards:<FlashcardLibrary decks={[{id:"d",title:"Fizik",cards:[{id:'1',front:'Gizli kart 41',back:'OZELCEVAP61'},{id:'2',front:'Enerjinin birimi nedir?',back:'Joule - ANAHTAR77'}]}]}/>,
paper:<PaperExamRunner prepId="p1" examId="s1" title="Konu denemesi" questions={[{id:'1',text:'Gizli soru 42',question_type:'mcq',options:['ce1','ce2']},{id:'2',text:'Bir joule neye eşittir?',question_type:'mcq',options:['Bir newton metre','Bir watt'],answer:'YANIT99',explanation:'OZELNOT89'}]}/>,
notes:<LibrarySearch/>,
quote:<SourcePdfViewer documentId={doc} signedUrl={location.origin+"/source.pdf"} page={3} onPageChange={()=>{}}/>,
formula:<MathNotebook open teacherName="Bilge" storageKey={storageKey} initial={readNotebook(storageKey)??undefined} question="Kare alanını hesapla" onClose={()=>root.unmount()}/>
};
root.render(fixtures[screen]);

`;

function mocks(values){return {name:'testdoubles',setup(api){
   api.onResolve({filter:/.*/},args=>values[args.path]?{namespace:'stub',path:args.path}:undefined);
   api.onLoad({filter:/.*/,namespace:'stub'},args=>({contents:values[args.path]}))
}}}

async function prepare(dir) {

await build({stdin:{contents:server,loader:'ts',resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:join(dir,'api-bundle.cjs'),packages:'external',
plugins:[mocks({'@/lib/api/guards':'export const withUser=async()=>globalThis.testAuth; export const errorResponse=(status,code)=>Response.json({code},{status})'})]});
await build({stdin:{contents:surface,loader:'tsx',resolveDir:process.cwd()},bundle:true,platform:'browser',format:'esm',jsx:'automatic',outfile:join(dir,'bundle.js'),loader:{'.woff':'dataurl','.woff2':'dataurl','.ttf':'dataurl'},define:{'process.env.NODE_ENV':'"production"'},plugins:[mocks({
 'next/navigation':'export const usePathname=()=>"/";export const useRouter=()=>({})','next/link':'export default "a"',
 '@/components/parity/lesson-listen':'export const Listen=()=>null','@/components/native/offline-study':'export const OfflineSave=()=>null;export const OfflineOpen=()=>null',
 '@/components/parity/lesson-rich-text':'export const RichBody=({text})=>text',
 '@/lib/student/student-shell-context':'export const useStudentShellAccount=()=>({draftScope:"owner"})'
})]});

return require(join(dir,'api-bundle.cjs'));
}

const origin="https://notebook.test";
const id=n=>"00000000-0000-4000-8000-00000000000"+n;
const fileName="Enerji.pdf";
const normalize=s=>s.replace(/\s+/gu,' ').trim();
test("K089 ve K090 · defter, kaynak ve özel PDF", async t => {
 const dir=fs.mkdtempSync(join(process.cwd(),".notebook-local-"));
 t.after(()=>{fs.rmSync(dir,{recursive:true,force:true});delete globalThis.testAuth});
 const api=await prepare(dir);
 const source=await PDFDocument.create();
 const font=await source.embedFont(StandardFonts.Helvetica);
 const lines=['Birinci konu','Ikinci konu','Enerji korunur. Ornek 2: Enerji korunur. Son.'];
 for(const text of lines)source.addPage([400,400]).drawText(text,{x:15,y:310,size:14,font});
 const sourcePdf = await source.save();
 const text=execFileSync("pdftotext",["-f","3","-l","3","-","-"],{input:sourcePdf,encoding:"utf8"}).trim();
 assert.equal(text,lines[2]);
 const quote="Enerji korunur.",start=text.lastIndexOf(quote),end=start+quote.length;
 const state=api.prepare(text);
 const assets={'/app.css':['text/css',fs.readFileSync(join(dir,'bundle.css'))],'/app.js':['application/javascript',fs.readFileSync(join(dir,'bundle.js'))],'/pdf.worker.min.mjs':['application/javascript',fs.readFileSync(require.resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs'))],'/source.pdf':['application/pdf',Buffer.from(sourcePdf)]};
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
 const failures=[],requests=[];
 try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const page=await ctx.newPage();
 page.setDefaultTimeout(7000);
 page.on("pageerror",e=>failures.push(e.message));
 await ctx.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==origin){failures.push("external");return route.abort()}
   if(['/quote','/formula','/notes','/paper','/cards'].includes(url.pathname))return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><div id="app"></div><div>IZINSIZ-OZELNOT54</div><script type="module" src="/app.js"></script>'});
   if(assets[url.pathname]){const [contentType,file]=assets[url.pathname];return route.fulfill({contentType,body:file})}
   const method=request.method();requests.push([method,url.pathname]);
   if(url.pathname==='/api/learning/library'){
     const response=await api[method](new Request(request.url(),{method,body:method==='GET'?undefined:request.postData()}));
     return route.fulfill({status:response.status,json:await response.json()});
   }
   if(url.pathname==='/api/documents/'+id(3)+'/page-preview' && url.searchParams.get("page")==='3')
      return route.fulfill({json:{kind:"pdf",page:3,signedUrl:origin+'/source.pdf',fileName,text}});
   if(url.pathname==='/api/ai/solve'){
     if(!request.postDataBuffer()?.includes('image/')) failures.push('eksik çizim');
     const solution={readable:true,steps:[{say:"Bir kenarı kendisiyle çarp."}],options:[],kind:"open",answer:{value:"9"},studentCheck:{state:"error",
         lines:[{n:1,status:"error",text:"3x3=8"}],firstError:{line:1},question:"Çarpımı denetledin mi?",explanation:"Tekrar hesapla."}};
     return route.fulfill({contentType:'application/x-ndjson',body:[{type:"solution",solution,status:"checked",ms:1},{type:"done",ms:2}].map(x=>JSON.stringify(x)).join('\n')+'\n'});
   }
   if(url.pathname!=='/favicon.ico')failures.push("unexpected "+url.pathname);
   return route.abort()
 });
 const go=screen=>page.goto(origin+"/"+screen);
 const button=name=>page.getByRole("button",{name,exact:typeof name==="string"});
 const click=name=>button(name).click();
 async function task(name,fn){
   try{await fn();console.log(name,"OK")}
   catch(error){console.log(name,'FAILED',error.message.slice(0,450),await page.locator('body').innerText().then(x=>x.slice(0,340))); failures.push(name)}
 }
 async function exportOne(name,expected,forbidden){
    const trigger=button("Yazdır veya PDF olarak kaydet");
    await trigger.waitFor();
    const frame=page.locator('iframe[title="PDF önizlemesi"]');
    await page.waitForFunction(()=>document.querySelector("iframe")?.contentDocument?.querySelector('article'));
    const preview=await frame.evaluate(el=>{
      const doc=el.contentDocument;
      window.printed=[];
      el.contentWindow.print=()=>window.printed.push(doc.documentElement.outerHTML);
      return {text:doc.body.innerText,count:doc.querySelectorAll('article').length};
    });
    assert.equal(preview.count,1);
    const before=requests.length;
    await trigger.click();
    const job=await page.evaluate(()=>window.printed);
    assert.equal(job.length,1);
    assert.equal(requests.length,before);
    const printer=await ctx.newPage();
    try{
     await printer.setContent('<!doctype html>'+job[0]);
     const bytes=await printer.pdf({preferCSSPageSize:true,printBackground:true});
     const raw=execFileSync("pdftotext",["-layout","-","-"],{input:bytes,encoding:'utf8'});
     const docText=normalize(raw.replace(/\n\s*1\s*$/u,""));
     const ptext=normalize(preview.text);
     
     console.log(name,"PDF",docText);
     assert.equal(docText,ptext);
     assert.match(docText,expected);
     assert.doesNotMatch(docText,/IZINSIZ-OZELNOT54|Gizli kart 41|Gizli soru 42|Gizli not 43|OZELCEVAP61|YANIT99|OZELNOT89/i);
     if(forbidden)assert.doesNotMatch(docText,forbidden);
    }finally{await printer.close()}
 }
 await task("K090 kart",async()=>{
  await go("cards");
  await click("PDF için seç");
  await page.getByLabel(/Kart 2/).check();
  await exportOne("card-default",/Enerjinin birimi nedir/,/Joule|ANAHTAR77/);
  await page.getByLabel("Cevapları ekle").check();
  await exportOne("card-optin",/Joule - ANAHTAR77/);
  await click("Önizlemeyi kapat");await click("PDF için seç");await page.getByLabel(/Kart 2/).check();
  await exportOne("card-reopen",/Enerjinin birimi nedir/,/Joule|ANAHTAR77/);
 });
 await task("K090 deneme",async()=>{
  await go("paper");await click("PDF için seç");
  await page.getByLabel(/Soru 2/).check();
  await exportOne("paper",/Bir joule neye eşittir/,/YANIT99|OZELNOT89/);
 });
 await task("K089 PDF alıntı",async()=>{
  await go("quote");await click("Alıntı seç");
  const area=page.getByRole("textbox");await area.focus();
  await area.evaluate((el,[a,b])=>{el.setSelectionRange(a,b);el.dispatchEvent(new Event("select",{bubbles:true}));document.dispatchEvent(new Event("selectionchange"))},[start,end]);
  await page.getByLabel("Defter sayfası").fill("9");
  await click("Deftere ekle");
  await page.getByText(/konu defterine eklendi/).waitFor();
  const row=state.db.tables.topic_quotes[1];
  assert.deepEqual([row.source_page,row.start_char,row.end_char,row.notebook_page,row.quote],[3,start,end,9,quote]);
  console.log('K089 alıntı',row.source_page,row.start_char,row.end_char,row.notebook_page,row.quote);
 });
 await task("K090 defter",async()=>{
  await go("notes");await click("Konu defterim");await click("PDF için seç");await page.getByRole('checkbox',{name:/Enerji korunur/}).check();
  await exportOne("notes",/Enerji.pdf · s. 3 Enerji korunur/,/Son\.|Ornek 2/);
 });
 assert.deepEqual(requests,[['GET','/api/learning/library'],['POST','/api/learning/library'],['GET','/api/learning/library']]);
 assert.equal(state.db.tables.wallets[0].credits,38);assert.equal(state.reservations().length,0);
 await task("K089 formül",async()=>{
  await go("formula");
  const field=page.getByLabel("Çözüm satırların");
  await click("Klavyeyle yaz");
  await field.fill("a = 3");
  await click("Kaleme dön");
  const ink=page.getByRole('img',{name:'El yazın'});
  await ink.waitFor();
  const box=await ink.boundingBox();
  for(let x of [.1,.4]){
    await page.mouse.move(box.x+box.width*x,box.y+box.height*.3); await page.mouse.down();
    await page.mouse.move(box.x+box.width*(x+.06),box.y+box.height*.5,{steps:7});await page.mouse.move(box.x+box.width*x,box.y+box.height*.7,{steps:7});await page.mouse.up();
  }
  const points=()=>ink.locator('polyline').evaluateAll(ls=>ls.map(l=>l.getAttribute("points")));
  const original=await points();assert.equal(original.length,2);
  await click(/Çözümümü kontrol et/);
  await page.getByText('Okunan el yazısını düzenle').click();
  const action=button("Yazımın sonuna ekle");
  assert.equal(await action.locator('..').locator("p").first().innerText(),"3x3=8");
  assert.equal(await field.count(),0);
  const draft=()=>page.evaluate(()=>sessionStorage.getItem("cp:math:1:owner:p1"));
  assert.equal(await draft(),null);
  await action.click();
  assert.equal(await field.inputValue(),"a = 3\n3x3=8");
  await field.evaluate(el=>el.setSelectionRange(7,el.value.length));
  await click("²");await field.press("End");await field.pressSequentially(" = 9");
  assert.equal(await field.inputValue(),"a = 3\n3² = 9");
  assert.equal(await draft(),null);
  await click("Bu sekmeye kaydet");await click("Tahtaya dön");await page.reload();
  assert.equal(await field.inputValue(),"a = 3\n3² = 9");
  assert.equal(requests.filter(([,path])=>path==="/api/ai/solve").length,1);
  const keys=await page.evaluate(()=>Object.keys(JSON.parse(sessionStorage.getItem("cp:math:1:owner:p1")).data));
  await click("Kaleme dön");assert.deepEqual(await points(),original);
  console.log("K089 formula + kaydedilen kalem izi",original.length,"öznitelikler",keys.join(','));
 });
 await task("K089 kaynak dönüşü",async()=>{
  await go("notes");await click("Konu defterim");await page.locator('.cx-quote-row summary').filter({hasText:"Defter s. 9"}).click();
  await click("Kaynak Sayfayı Gör (Sayfa 3)"); await page.locator('canvas[aria-label="Sayfa 3"]').waitFor();
  const selected=await page.locator('blockquote[aria-label="Kaynakta seçilen bölüm"] mark').innerText();
  const prior=await page.locator('blockquote[aria-label="Kaynakta seçilen bölüm"] mark').evaluate(el=>el.previousSibling.textContent);
  assert.equal(selected,quote);assert.equal(prior,lines[2].slice(0,start));
  console.log("K089 kaynak p3, sıra 2",JSON.stringify(prior),selected);
 });
 assert.deepEqual(failures,[]);
 }finally{await browser.close()}
});
