import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fakeMicInit, parseTurn, ndjson, greetingEvents, answerEvents, speak } from "../e2e/voice-fake.ts";

export async function lessonFlow(args, fresh) {
  const { browser, base, api, time, setTime, nodeApi } = args;
  const dir = process.env.CP_FLOW_PDFS;
  const manifest = JSON.parse(await readFile(join(dir,"manifest.json"),"utf8"));
  for (const [index,name,teacher,width,answer] of [
    [0,"01-isik-ve-fotosentez","Bilge",360,"Enerji sağlar"],
    [1,"06-oran","Aras",390,"14"],
    [2,"05-kaynaklar","Duru",360,"konuşma kaydı"],
  ]) {
    if (process.env.CP_ONLY && process.env.CP_ONLY !== name) continue;
    const science = index === 0, math = index === 1, history = index === 2;
    const source = name + ".pdf";
    const bytes = await readFile(join(dir,source));
    assert.equal(createHash("sha256").update(bytes).digest("hex"),manifest[source].sha256);
    await setTime(time);
    const row = fresh(args, 700+index);
    const ctx = await browser.newContext({viewport:{width,height:800}, hasTouch:true, isMobile:true, serviceWorkers:"block"});
    await ctx.addCookies([row.cookie]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(14000);
    let opens=0, sent=0, replies=0, ends=0;
    const actions=[], errors=[];
    page.on("pageerror",e => errors.push(e.message));
    await ctx.addInitScript(fakeMicInit);
    await ctx.addInitScript(denied => {
      if (denied) Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia: async()=>{
        throw new DOMException("denied","NotAllowedError");
      }}});
      window.studioAudio = [];
      Object.defineProperty(window,"SpeechSynthesisUtterance",{value:class {constructor(text){this.text=text}}});
      Object.defineProperty(window,"speechSynthesis",{value:{
        getVoices:()=>[{lang:"tr-TR",localService:true}], cancel:()=>{window.stopped=true;},
        speak:u=>window.studioAudio.push(u),
      }});
      class Local {
        get processLocally(){return this.local}
        set processLocally(v){this.local=v}
        static async available(o){return o.processLocally?"available":"unavailable"}
        start(){if(this.local)this.onresult({results:[[{transcript:"Işık şekere dönüşüyor"}]]})}
        abort(){}
      }
      Object.defineProperty(window,"SpeechRecognition",{value:Local});
    },history);
    await ctx.route("**/*",async route=>{
      const r=route.request(), u=new URL(r.url()), path=u.pathname;
      if(![base,api].includes(u.origin))return route.abort();
      if(path==="/api/consent/status")return route.fulfill({json:{ok:true,missing:[],ageNeeded:false,safetyAsk:false}});
      if(r.method()==="POST" && path===nodeApi){
        const body=r.postDataJSON(), t=body.lessonTurn;
        if(t){
          actions.push(t.action);
          if(t.action==="submit")sent++;
        }
      }
      if(path.startsWith("/api/tutor/realtime-session")){
        if(path.endsWith("/connected"))return route.fulfill({json:{ok:true,minute:1,paidSeconds:60,balance:80,nextAffordable:true}});
        if(path.endsWith("/turn")){
          const turn=parseTurn(route);
          if(turn.kind==="greeting")return route.fulfill(ndjson(greetingEvents("Kaldığın yerden devam edelim.")));
          assert.ok(turn.audioParts>0);
          replies++;
          return route.fulfill(ndjson(answerEvents("Neden ikisine de iki eklemiyoruz?","İki aynı karışımı yan yana düşün. İki miktar da iki katına çıkar.")));
        }
        if(path.endsWith("/end")){ends++;return route.fulfill({json:{ok:true,seconds:7,chargedMinutes:1,saved:true,conversationId:null}});}
        if(!path.endsWith("/realtime-session"))return route.abort();
        const request = r.postDataJSON();
        assert.equal(request.prepId,row.prep.id);
        assert.equal(request.voice,"cedar");
        opens++;
        return route.fulfill({json:{ok:true,sessionId:"00000000-0000-4000-8000-0000000000aa",voice:"cedar",access:"paid",
          minuteSeconds:60,minuteCredits:15,warnSeconds:15,maxSeconds:1800,tickLeadSeconds:0,boardCardMax:6}});
      }
      if(r.method()==="POST" && path==="/api/learning/general-lesson")assert.deepEqual(r.postDataBuffer(),bytes);
      return route.continue();
    });
    const tap = name => page.getByRole("button",{name,exact:true}).first().tap();
    const see = t => page.getByText(t,{exact:false}).first().waitFor();
    const shot = async tag=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(process.env.CP_CAPTURE) await page.screenshot({path:join(process.env.CP_CAPTURE,teacher+"-"+tag+".png")});
    };
    const counts=async()=>page.locator('[aria-label="Yanıtların"]').innerText();
    const field=page.locator(".lp-step textarea");
    const start=Date.now();
    try{
      await page.goto(base+"/ogretmen");
      await tap("Reddet");
      await tap("Yeni");
      await page.locator('[data-plus-item="sinavsiz"]').tap();
      await page.locator("#lesson-pdf:enabled").waitFor({state:"attached"});
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"),page.locator('label[for="lesson-pdf"]').tap()]);
      await chooser.setFiles({name:"ders.pdf",mimeType:"application/pdf",buffer:bytes});
      await page.locator(".apw-step select").selectOption("new");
      await tap(math?"Uygulamak":history?"Karşılaştırmak":"Anlamak");
      await page.getByRole("switch").first().check();
      if(history)await page.getByRole("checkbox",{name:/Örnekten sonra/}).check();
      await page.getByRole("checkbox",{name:/Örnekten sonra/}).evaluate(e=>e.scrollIntoView({block:"center"}));
      await shot("setup");
      const submitted=Date.now();
      await tap("PDF ile öğren");
      await page.getByRole("link",{name:"Derse başla",exact:true}).tap();
      await see("Kısa anlatım");
      const first=Date.now()-submitted;
      const [p]=row.uploads.values();
      assert.equal(p.general.listen,true);
      assert.equal(p.general.level,"new");
      assert.equal(row.prep.exam_date,null);
      assert.equal(row.prep.target_score,null);
      assert.equal(row.uploads.size,1);
      const dialog=page.locator(".lp-board[open]");
      if(math){
        await dialog.waitFor();
        const board = page.locator(".lp-board .cx-board");
        const caption = board.locator("[data-board-caption]");
        await caption.waitFor();
        const original = await caption.innerText();
        assert.ok(original.includes("3 + 3 = 6"));
        await shot("board");
        await tap("Araya gir");
        await see("Aras ile konuş");
        await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent("keydown",{key:" "})));
        assert.equal(await board.getAttribute("data-status"), "paused");
        assert.equal(opens,0);
        assert.equal(await page.evaluate(()=>window.__voiceMic.requests),0);
        await tap("Konuşmaya başla");
        await page.locator('.cx-call[data-state="listening"]').waitFor();
        assert.ok(await speak(page,950));
        await see("İki aynı karışımı");
        await shot("talk");
        await tap("Görüşmeyi bitir");
        await dialog.waitFor();
        assert.deepEqual([opens,replies,ends],[1,1,1]);
        assert.equal(await board.getAttribute("data-status"),"paused");
        assert.equal(await caption.innerText(), original);
        await shot("paused");
        await board.locator("[data-board-play]").tap();
        await board.locator('[data-board-play][aria-pressed="true"]').waitFor();
        await board.locator("[data-board-more]").tap();
        await page.getByRole("menuitem",{name:"Hepsini göster"}).tap();
        await board.locator(".cx-board-end").waitFor();
        await page.waitForFunction(()=>getComputedStyle(document.querySelector(".cx-board-pen")).opacity==="0");
        await shot("full");
        assert.equal(sent,0);
        await page.keyboard.press("Escape");
      }
      await see(teacher+" · ");
      assert.equal(await field.count(),0);
      await shot("intro");
      const speech=Date.now();
      await tap("Dinle · cihaz sesi");
      await page.waitForFunction(()=>window.studioAudio.length===1);
      const dispatch=Date.now()-speech;
      if(science){
        await page.evaluate(()=>window.studioAudio[0].onend());
        await page.waitForFunction(()=>window.studioAudio.length===2);
        await tap("Tahtada anlat");
        await dialog.waitFor();
        await dialog.locator("[data-board-more]").tap();
        await page.getByRole("menuitem",{name:"Hepsini göster"}).tap();
        await dialog.locator(".cx-board-end").waitFor();
        await page.waitForFunction(()=>getComputedStyle(document.querySelector(".cx-board-pen")).opacity==="0");
        await shot("board");
        await page.keyboard.press("Escape");
        await tap("Dinlemeye devam et · cihaz sesi");
        await page.waitForFunction(()=>window.studioAudio.length===3);
        assert.ok(await page.evaluate(()=>window.studioAudio[1].text===window.studioAudio[2].text));
      }
      if(history){
        await tap("Öğretmenle konuş");
        await see("Duru ile konuş");
        await tap("Konuşmaya başla");
        await see("Mikrofon izni verilmedi");
        await page.getByRole("button",{name:"Kapat",exact:true}).last().click();
        assert.equal(opens,0);
      }
      const action=Date.now();
      await tap("Örneği gör");
      await see("Çözümlü örnek");
      const sample=Date.now()-action;
      await shot("example");
      console.log("TIMING",teacher,{entry:submitted-start,uploadToIntro:first,exampleAfterTap:sample,syntheticSpeechDispatch:dispatch});
      assert.equal(sent,0);
      assert.equal(await field.count(),0);
      const text=await page.locator(".lp-step").innerText();
      assert.match(text,science?/Su malzemedir/:math?/3 \+ 3 = 6/:/doğrudan tanıklık/);
      assert.ok(!text.includes(p.transfer.check.prompt));
      await page.reload();
      await see("Çözümlü örnek");
      if(history){
        await shot("skip");
        await tap("Ölçmeden bitir");
      }
      else{
        await tap("Devam et");
        await field.waitFor();
        if(science){
          await tap("Sesle yaz · cihazda");
          await page.waitForFunction(()=>document.querySelector(".lp-step textarea").value==="Işık şekere dönüşüyor");
          await field.fill("Bence ışık şekere dönüşüyor");
          const other = await ctx.newPage();
          other.setDefaultTimeout(12000);
          await other.goto(page.url());
          const stale = other.locator(".lp-step textarea");
          await stale.fill("Diğer sekmedeki yazım");
          await tap("Değiştir");
          await tap("Aras");
          await see("Aras · ");
          await other.getByRole("button",{name:"Değiştir",exact:true}).tap();
          const conflict = other.waitForResponse(r=>new URL(r.url()).pathname===nodeApi && r.status()===409);
          await other.getByRole("button",{name:"Duru",exact:true}).tap();
          await conflict;
          await other.getByRole("link",{name:"Güncel adıma dön"}).tap();
          await other.getByText("Aras · ",{exact:false}).first().waitFor();
          assert.equal(await stale.inputValue(),"Diğer sekmedeki yazım");
          await other.close();
          console.log("PASS competing teacher choice 409, owner, same step and two independent unsent drafts");
          await page.reload();
          await see("Aras · ");
          assert.equal(await field.inputValue(),"Bence ışık şekere dönüşüyor");
          await tap("Değiştir");
          await tap("Ders tercihine dön · otomatik");
          await see("Bilge · ");
          assert.equal(sent,0);
          await tap("Yanıtı kontrol et");
          await see("Bir fırında");
          await shot("repair");
          await tap("Yeni örneği dene");
          await see("Bir fideyi");
          await field.fill("Şeker üretmek için enerji veriyor");
        } else await field.fill("9");
        await shot("answer");
        await tap("Yanıtı kontrol et");
      }
      await see("Ders tamamlandı");
      await shot("result");
      assert.equal(sent,science?2:math?1:0);
      const proof=await counts();
      assert.match(proof,science?/İlk bağımsız yanıt · Yanlış[\s\S]*Destek sonrası · Doğru/:math?/İlk bağımsız yanıt · Doğru/:/İlk bağımsız yanıt · Ölçülmedi/);
      await setTime(time+86400000-1);
      await page.reload();
      await see("Ders tamamlandı");
      assert.ok(!(await page.locator(".lp-step").innerText()).includes(p.transfer.check.prompt));
      await setTime(time+86400000);
      await page.goto(base+"/ogretmen");
      await page.getByRole("link",{name:/Bugünün uygulaması/}).first().click();
      await field.waitFor();
      await see(p.transfer.check.prompt);
      if (math) assert.match(p.transfer.check.prompt,/yazıcı/);
      await shot("transfer");
      if(history){
        await page.getByText(/Şimdilik geç/).click();
        await page.waitForURL(base+"/ogretmen");
        assert.equal(sent,0);
        await page.getByRole("link",{name:/Bugünün uygulaması/}).first().click();
      }
      await field.fill(answer);
      await tap("Yanıtı kontrol et");
      await see("Konu özeti");
      await shot("report");
      assert.match(await counts(),/24 saat sonra · Doğru/);
      assert.deepEqual(errors,[]);
      assert.deepEqual(row.billingWrites,[]);
      console.log("PASS",source,teacher,"real PDF → example without quiz → outcome → T-1ms → T+24h", {opens,replies,sent,actions});
    }catch(error){
      console.log("TRACE",teacher,actions,errors,(await page.locator("body").innerText()).slice(-420));
      throw error;
    }finally{await ctx.close();}
  }
}
