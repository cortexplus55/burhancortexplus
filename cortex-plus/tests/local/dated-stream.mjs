import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Real page text, synthetic dated generation and transport. The server owns
// the attempt and performs the normal SSR, progress read and sealed grading.
export async function datedStream({ browser, state, base, api, nodeApi, restart, width }) {
  const before = process.argv.includes("--observe");
  const file = "01-isik-ve-fotosentez.pdf";
  const bytes = await readFile(join(process.env.CP_PDF_CORPUS, file));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), "121906f3c059633b0de8d21bb1b98bf70fa622916f8db63c4253f4deed3b21b2");
  const source = execFileSync("pdftotext", ["-", "-"], { input: bytes, encoding: "utf8" }).replace(/\s+/g, " ");
  const intro = source.match(/Bitki, ışığın.*?şeker üretir\./u)[0];
  const [problem, solution] = source.match(/Bir bitkiye su .*?değildir\.|Bitki uzun süre .*?enerji sağlar\./gu);
  const { prep, attempt, node } = state;
  state.tables.documents[0].title = file;
  prep.learning_preferences = width === 360 ? { modalities:["listening"] } : { modality:"listening" };
  state.billingWrites = [];
  const original = { date:prep.exam_date, target:prep.target_score, id:attempt.id };
  const lecture = { type:"text", text:intro };
  const example = { type:"example", example:{prompt:problem,solution} };
  const check = {type:"check",check:{type:"mcq",prompt:"Serada lamba ne sağlar?",
    options:["Enerji","Su","Toprak","Karbondioksit"],answerIndex:0, explanation:"Işık enerji sağlar."}};
  function publish(blocks, pending) {
    attempt.payload = { type:"lesson", ...(pending ? {building:true, builtAt:new Date().toISOString(),previewPending:true} : {}),
      lesson:{format:3,title:"Işık ve fotosentez",screens:[{
        heading:"Işık ve fotosentez",concept:"Işık ve fotosentez",source:{file,page:1},blocks}]} };
  }
  publish([lecture],true);
  const context = await browser.newContext({viewport:{width,height:800},hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
  await context.addCookies([state.cookie]);
  await context.addInitScript(local=>{
    window.spoken=[];
    Object.defineProperty(window,"SpeechSynthesisUtterance",{value:class {constructor(text){this.text=text}}});
    Object.defineProperty(window,"speechSynthesis",{value:{getVoices:()=>[{lang:"tr-TR",localService:local}],cancel(){},
      speak:u=>window.spoken.push(u.text)}});
  },width===360);
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  let progress=0, graded=0, holding=true, release;
  const gate=new Promise(done=>{release=done});
  const unexpected=[];
  await context.route("**/*",async route=>{
    const request=route.request(), url=new URL(request.url());
    if(![base,api].includes(url.origin))return route.abort();
    if(url.pathname==="/api/consent/status")return route.fulfill({json:{ok:true,missing:[],ageNeeded:false,safetyAsk:false}});
    if(request.method()==="POST" && url.pathname===nodeApi){
      const body=request.postDataJSON();
      if(body.action==="progress"){
        progress++;
        if(progress===1){await gate;return route.abort().catch(()=>{});}
        if(progress===2) return route.fulfill({status:503,json:{ok:false}});
        if(holding)publish([lecture,example],true);
      } else if(body.action==="grade-check"){
        graded++;
        assert.equal(body.sectionIndex,0);
        assert.equal(body.attemptId,attempt.id);
      } else if(!["resume","save"].includes(body.action)){
        unexpected.push(body.action);return route.abort();
      }
    } else if(request.method()==="POST" && /^\/api\/(ai|tutor|learning|documents)\//.test(url.pathname) &&
       url.pathname!=="/api/learning/lesson-timing"){unexpected.push(url.pathname);return route.abort();}
    return route.continue();
  });
  const button=name=>page.getByRole("button",{name,exact:true});
  const see=text=>page.getByText(text,{exact:false}).first().waitFor();
  try {
    await page.goto(base+"/ogretmen");
    await button("Reddet").click();
    await page.locator('a[href="'+state.path+'"]:visible').first().click();
    await page.waitForURL(base+state.path);
    await page.locator('a[href="'+state.lessonPath+'"]:visible').first().click();
    await page.waitForURL(base+state.lessonPath);
    await page.locator(".als-slide").first().waitFor();
    await button("Devam et").click();
    await see("Bitki, ışığın");
    await page.waitForTimeout(1000);
    const listen=button("Dinle · cihaz sesi");
    console.log("OPEN",width, {polls:progress, next:await button("Devam et").count(), listen:await listen.count()});
    if(before){
      await page.waitForTimeout(8500);
      console.log("OBSERVE",width,"progress requests",progress, (await page.locator("body").innerText()).slice(-235));
      return;
    }
    await listen.click();
    if(width===360){
      assert.deepEqual(await page.evaluate(()=>window.spoken),[intro]);
      await button("Dinlemeyi durdur").waitFor();
    }else{
      await see("Yerel Türkçe ses kullanılamıyor");
      assert.deepEqual(await page.evaluate(()=>window.spoken),[]);
    }
    await button("Devam et").click();
    await see("Su malzemedir");
    if (width === 360) {
      // A growing preview must not interrupt an active utterance. Replay
      // includes the newly revealed solution, never a hidden assessment.
      await button("Dinlemeyi durdur").click();
      await listen.click();
      assert.deepEqual(await page.evaluate(()=>window.spoken),[intro,[intro,problem,solution].join(" ")]);
      await button("Dinlemeyi durdur").click();
      console.log("PASS 360 synthetic speech continued, replay included source solution");
    }
    assert.ok(progress>=3); assert.equal(graded,0);
    assert.equal(await button("Dersi bitir").count(),0);
    console.log("PASS",width,"first read hung, second 503, example visible before question, no grade");
    release();
    await restart();
    await page.reload();
    await see("Su malzemedir");
    assert.equal(graded,0);
    holding=false;
    publish([lecture,example,check],false);
    await see(check.check.prompt);
    await page.getByText(check.check.options[width===360?0:1],{exact:true}).first().click();
    const verdict=width===360?"Harika!":"Yanlış";
    await see(verdict);
    await page.reload();
    await see(verdict);
    assert.equal(graded,1);
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(state.billingWrites,[]);
    assert.deepEqual({date:prep.exam_date,target:prep.target_score,id:attempt.id},original);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    console.log("PASS",width,"server restart, reload, delayed question at index 0 once,",verdict,"same attempt/date/target, no generation or debit");
  } catch(error) {
    console.log("STATE",progress,graded,unexpected,(await page.locator("body").innerText()).slice(0,580));throw error;
  } finally {release();await context.close();}
}
