import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const dates = [
  ["16 Nisan 2017", "Anayasa değişiklikleri halkoylamasında kabul edildi."],
  ["24 Haziran 2018", "Milletvekili genel seçimi ve Cumhurbaşkanı seçimi birlikte yapıldı."],
  ["9 Temmuz 2018", "Cumhurbaşkanı yemin etti ve yeni yönetim sistemine geçildi."],
];

// Source bytes are real. Start, account and storage are isolated. No student or provider connection.
export async function notebook({ browser, state, base, api, nodeApi, width, large }) {
  const observe = process.argv.includes("--observe");
  const history = process.argv.includes("--history");
  const dir = process.env.CP_CAPTURE;
  const tag = (history ? "timeline-" : "steps-") + width + (large ? "-large" : "");
  if (dir) await mkdir(dir, { recursive: true });
  const file = "Biyoloji-Fotosentez-ve-Solunum.pdf";
  const pdf = await readFile(process.env.CP_NOTEBOOK_PDF || join("tests/fixtures/feature-audit", file));
  const sha = createHash("sha256").update(pdf).digest("hex");
  assert.equal(sha, "ed6b8c2b4c85f9cfe6b62bf4938dfa8c13ba239c7ca51cf1434c0370b9ae3466");
  const pageText = execFileSync("pdftotext", ["-f","1","-l","1","-","-"], { input: pdf, encoding:"utf8" }).replace(/\s+/g," ");
  const part = (a,b) => {
    const from = pageText.indexOf(a);
    const end = pageText.indexOf(b, from);
    assert.ok(from >= 0 && end > from);
    return pageText.slice(from,end).trim();
  };
  const intro = part("Fotosentez,","Genel denklem");
  const chloroplast = part("Ökaryot hücrelerde","Fotosentetik pigmentler");
  const pigments = part("Klorofil a:", "Klorofil en çok");
  const light = part("Klorofil en çok","Bu nedenle");
  const oxygen = part("Fotosentezde açığa","Cortex Plus");
  const pages = [
    ["Işığın görevi",intro],["Kloroplast",chloroplast],["Pigmentler",pigments],
    ["Işık ve renk",light],["Oksijenin kaynağı",oxygen],
    ["Işığı soğuran pigmentler", [chloroplast,pigments,light,oxygen].join("\n\n")],
    ["Yaprağın rengi", [light,intro,chloroplast,pigments].join("\n\n")],
    ["Kloroplastta fotosentez",[oxygen,chloroplast,pigments,light].join("\n\n")],
    ["Işık enerjisi ve besin",[intro,chloroplast,pigments,light,oxygen].join("\n\n")],
  ];
  const { attempt, node, prep, tables } = state;
  const title = history ? "Anayasa değişiklikleri" : "Fotosentez";
  const timeline = { type:"diagram_card", diagramKind:"timeline", title:"Değişikliklerin zaman sırası",
    items: dates.map(([label,detail]) => ({ label, detail })) };
  const check = {type:"check",check:{type:"mcq",prompt:"Klorofil hangi ışığı daha çok yansıtır?",
    options:["Yeşil","Mavi","Mor","Kırmızı"],answerIndex:0,explanation:"Klorofil yeşil ışığı büyük ölçüde yansıtır."}};
  const screens = history ? pages.map((_,i)=>({ heading:i===2 ? "Üç önemli tarih" : "Zaman sırası " + (i+1), concept:title,
    blocks: i===2 ? [timeline] : [{type:"text", text:dates[i%3][1]}] })) :
    pages.map(([heading,text],i)=>({heading,concept:title,source:{file,page:1},blocks:[
      {type:"text", text}, ...([5,7].includes(i)? [check]:[]) ]}));
  const lesson = {format:3,title,screens};
  attempt.payload = {type:"lesson",lesson};
  tables.exam_prep_node_attempts = [];
  node.title = prep.title = tables.exam_prep_topics[0].label = node.session_meta.topicTitle = title;
  if (history) {
    tables.exam_prep_topics[0].source_refs = [];
    tables.documents = [];
    prep.document_id = null;
    prep.source_document_ids = [];
    node.session_meta.sourcePages = [];
  } else tables.documents[0].title=file;
  state.billingWrites = [];
  const ctx = await browser.newContext({viewport:{width,height:800}, deviceScaleFactor:1, hasTouch:true, isMobile:true, serviceWorkers:"block",
    userAgent:"Mozilla/5.0 (Linux; Android 14) Chrome/129.0.0.0 Mobile CortexPlusApp/1 (android)"});
  await ctx.addCookies([state.cookie]);
  await ctx.addInitScript(() => localStorage.setItem("cp:ders:gorunum","defter"));
  // Aygıt sesi ilk ölçümlere karışmaz. Listeyi en son, gerçek sayfa açıkken getir.
  const proof = process.env.CP_NOTEBOOK_VOICE_PROOF;
  if (proof) {
    const { installSpeech } = await import("../fixtures/notebook-speech.ts");
    await ctx.addInitScript(installSpeech, true);
  }
  const page=await ctx.newPage();
  const cdp=await ctx.newCDPSession(page);
  const errors=[];
  const events=[];
  let starts=0;
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(20000);
  await ctx.route("**/*",async route=>{
    const req=route.request(), url=new URL(req.url());
    if(![base,api].includes(url.origin)) return route.abort();
    if(url.pathname==="/api/consent/status") return route.fulfill({json:{ok:true,missing:[],ageNeeded:false,safetyAsk:false}});
    if(req.method()==="POST" && url.pathname===nodeApi){
      const b=req.postDataJSON();
      events.push(b.action);
      if(b.action==="start"){
        assert.equal(b.prepId,prep.id);
        assert.equal(b.nodeId,node.id);
        starts++;
        tables.exam_prep_node_attempts=[attempt];
        return route.fulfill({json:{ok:true,attemptId:attempt.id,generationId:attempt.generation_id,contentVersion:1,payload:attempt.payload}});
      }
      if(!["resume","grade-check","answer-check","save"].includes(b.action)) return route.abort();
    }
    return route.continue();
  });
  const capture=async (k)=>{ if(dir) await page.screenshot({path:join(dir,tag+"-"+k+".png")}); };
  const next=async()=>page.locator("button.als-cta:visible").last().click();
  const heading=page.locator(".als-heading").first();
  const show=async()=>{
    const button=page.locator(".lw-btn--show");
    if(await button.isVisible()) await button.click();
  };
  const frames = [];
  async function record(start) {
    if(!dir || !process.env.CP_FILM || width!==360 || large || history) return;
    if(start) {
      await cdp.send("Page.startScreencast",{format:"jpeg",quality:86,everyNthFrame:2});
    } else await cdp.send("Page.stopScreencast");
  }
  cdp.on("Page.screencastFrame",event=>{
    frames.push({data:event.data, t:event.metadata.timestamp});
    void cdp.send("Page.screencastFrameAck",{sessionId:event.sessionId}).catch(()=>{});
  });
  async function transition(index, offset) {
    const before=await page.evaluate(({target, offset})=>{
      const button=document.querySelector(".als-feedback .als-cta");
      if(!button) throw Error("missing feedback button");
      button.focus({preventScroll:true});
      window.scrollTo({top:offset,behavior:"instant"});
      const box=document.querySelector(".lw-pen");
      const old={scroll:scrollY,pen:box.style.transform, counter:document.querySelector(".als-count").innerText};
      window.samples=[];
      let start;
      function sample(now) {
        const article=document.querySelector(".als-live");
        const title=article.querySelector(".als-heading");
        const words=article.querySelectorAll(".lw.is-in:not(.lw-block)");
        if(title?.textContent.trim()===target && words.length){
          start ??= now;
          const bar=article.querySelector(".als-top").getBoundingClientRect().bottom;
          const last=words[words.length-1];
          const rect=Array.from(last.getClientRects()).at(-1);
          if(rect) {
            const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
            window.samples.push({ms:Math.round(now-start),line:Math.round(rect.top),bar:Math.ceil(bar),
              title:Math.round(title.getBoundingClientRect().top),scroll:scrollY,word:words.length,
              visible:rect.top>=bar-1 && rect.bottom<=innerHeight+1 && last.contains(hit)});
          }
        }
        if(!start || now-start<1120) requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
      return old;
    },{target:screens[index].heading,offset});
    assert.equal(before.scroll,offset);
    await capture("feedback-"+offset);
    await record(true);
    await page.keyboard.press("Enter");
    await page.waitForFunction(()=>window.samples?.length);
    await capture("entry-"+offset);
    await page.waitForFunction(()=>window.samples.at(-1)?.ms>=1000);
    await capture("one-second-"+offset);
    await record(false);
    const samples=await page.evaluate(()=>window.samples);
    const hidden=samples.filter(r=>!r.visible).length;
    const measure={before,first:samples[0],hidden,count:samples.length,samples};
    report["offset"+offset]=measure;
    console.log("TRACE", tag, JSON.stringify({before,first:samples[0],last:samples.at(-1),hidden,n:samples.length}));
    if(!observe){
      assert.ok(samples[0].title>=samples[0].bar-1);
      assert.equal(hidden,0);
    }
    if(offset===0) {
      await page.mouse.move(130,300);
      await page.mouse.wheel(0,420);
      await page.waitForTimeout(300);
      const moved=await page.evaluate(()=>scrollY);
      await page.waitForTimeout(800);
      const held=await page.evaluate(()=>scrollY);
      report.manual={moved,held};
      if(!observe) { assert.ok(moved>200); assert.equal(held,moved); }
    }
  }
  async function inspectFonts() {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const {root}=await cdp.send("DOM.getDocument");
    const fonts={};
    for(const selector of [".als-heading",".lw-btn--speed"]){
      const {nodeId}=await cdp.send("DOM.querySelector",{nodeId:root.nodeId,selector});
      if(nodeId) fonts[selector]=(await cdp.send("CSS.getPlatformFontsForNode",{nodeId})).fonts;
    }
    return fonts;
  }
  async function timelineMetrics(){
    await page.locator(".als-diagram-card").first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await capture("dates");
    // Only the natural layout is captured. Probe the *same* rendered card at
    // the container boundary too: the lesson itself is capped at 42rem.
    const measure = (delta = null) => page.evaluate(delta => {
      const card = document.querySelector(".als-diagram-card");
      const threshold = 40 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      const original = card.getAttribute("style");
      try {
        if (delta !== null) {
          card.style.boxSizing = "content-box";
          card.style.maxWidth = "none";
          card.style.width = (threshold + delta) + "px";
        }
        const frame = card.querySelector(".als-diagram-stage").getBoundingClientRect();
        const els = [...card.querySelectorAll(".als-diagram-label")].filter(e => e.offsetWidth);
        const boxes = els.map(e => e.getBoundingClientRect());
        const overlaps = boxes.flatMap((a,i) => boxes.slice(i+1).filter(b =>
          a.left < b.right-1 && a.right > b.left+1 && a.top < b.bottom-1 && a.bottom > b.top+1));
        const axis = card.querySelector("svg").getBoundingClientRect().height > 0;
        // Verify actual pairs, not just the CSS display property.
        const aligned = boxes.every((b,i) => {
          if (!i) return true;
          if (!axis) return b.top >= boxes[i-1].bottom-1;
          if (i%2) return b.top >= boxes[i-1].bottom && Math.abs(b.left-boxes[i-1].left)<1;
          return b.left >= boxes[i-2].right-1 && Math.abs(b.bottom-boxes[0].bottom)<1;
        });
        return {mode:axis ? "axis" : "list",contentWidth:frame.width,threshold,aligned,
          overlaps:overlaps.length,labels:els.map(e=>e.innerText),
          overflow:els.filter(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1).length,
          page:document.documentElement.scrollWidth-innerWidth,
          outside:boxes.filter(b=>b.left<frame.left-1 || b.right>frame.right+1 || b.top<frame.top-1 || b.bottom>frame.bottom+1).length};
      } finally {
        if (delta !== null) {
          if (original === null) card.removeAttribute("style");
          else card.setAttribute("style",original);
        }
      }
    },delta);
    const verify = r => {
      assert.deepEqual(r.labels,dates.flat());
      assert.equal(r.mode,r.contentWidth < r.threshold ? "list" : "axis");
      assert.ok(r.aligned);
      assert.equal(r.overlaps+r.outside+r.overflow+r.page,0);
    };
    report.timeline = await measure();
    console.log("DATES",tag,JSON.stringify(report.timeline));
    if (!observe) {
      verify(report.timeline);
      if (width === 900 && !large) {
        report.boundaries = [];
        for (const delta of [-1, 0, 1]) {
          const r = await measure(delta);
          report.boundaries.push(r);
          console.log("BOUNDARY",tag,r.contentWidth,r.threshold,r.mode,r.aligned);
          assert.equal(r.contentWidth,r.threshold+delta);
          verify(r);
        }
        assert.deepEqual(await measure(), report.timeline);
      }
    }
  }
  const report={tag, sha:history ? null : sha, events, errors};
  try {
    await page.goto(base+"/ogretmen");
    const dismiss=page.getByRole("button",{name:"Reddet", exact:true});
    if(await dismiss.isVisible()) await dismiss.click();
    await page.locator('a[href="'+state.lessonPath+'"]:visible').first().waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await capture("home");
    await page.locator('a[href="'+state.lessonPath+'"]:visible').first().click();
    await page.waitForURL(base+state.lessonPath);
    await page.getByRole("button",{name:/Ders oluştur/}).click();
    await page.locator('article.als[data-gorunum="defter"]').waitFor();
    if(large) await page.evaluate(()=>document.documentElement.style.setProperty("font-size","24px","important"));
    if(await page.locator(".als-preface").isVisible()) await next();
    await page.getByText(screens[0].heading,{exact:true}).first().waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(350);
    report.open=await page.evaluate(()=>({y:scrollY,head:document.querySelector(".als-heading").getBoundingClientRect().top,
      pen:!!document.querySelector(".lw-pen.is-on"),tools:[...document.querySelectorAll(".als-toolbar button,.lw-controls button")].map(x=>[x.innerText,x.offsetWidth,x.offsetHeight])}));
    console.log(tag, "OPEN",starts,report.open);
    report.fonts=await inspectFonts();
    // Keep the unassisted opening above. Compare tool geometry at scroll 0
    // on both builds, independent of the pen speed and the CDP font probe.
    if (!history) {
      await page.mouse.move(120, 260);
      await page.mouse.wheel(0, -2000);
      await page.waitForTimeout(120);
    }
    report.geometry=await page.evaluate(resetTop=>{
      // Cancel any pending smooth scroll at the same instant as the measurement.
      if (resetTop) window.scrollTo({ top: 0, behavior: "instant" });
      const rect=el=>{
        const {left:x,top:y,width:w,height:h}=el.getBoundingClientRect();
        return {x,y,w,h};
      };
      const buttons=[...document.querySelectorAll(".als-toolbar > button")].map(b=>({name:b.innerText,...rect(b)}));
      const rows=new Set(buttons.map(b=>Math.round(b.y+b.h/2))).size;
      const heading=rect(document.querySelector(".als-heading"));
      const controls=rect(document.querySelector(".lw-controls"));
      const bar=rect(document.querySelector(".als-top"));
      const area=rect(document.querySelector(".als-toolbar"));
      const tools=[...document.querySelectorAll(".als-toolbar > button,.lw-controls button,.als-top button")];
      const boxes=tools.map(rect);
      const intersects=boxes.flatMap((a,i)=>boxes.slice(i+1).filter(b=>a.x<b.x+b.w-1&&a.x+a.w>b.x+1&&a.y<b.y+b.h-1&&a.y+a.h>b.y+1));
      return {scroll:scrollY,buttons,rows,heading,controls,bar,area,overlaps:intersects.length,overflow:document.documentElement.scrollWidth-innerWidth,
        fits:buttons.reduce((sum,b)=>sum+b.w,0)+2*parseFloat(getComputedStyle(document.querySelector(".als-toolbar")).columnGap)<=area.w+1,
        clipped:tools.filter(b=>b.scrollWidth>b.clientWidth+1).length, min:Math.min(...boxes.map(b=>Math.min(b.w,b.h)))};
    },!history);
    console.log("RECT",tag,JSON.stringify(report.geometry));
    if(!observe && !history && width<=430) {
      const g=report.geometry;
      assert.equal(g.scroll,0);
      assert.ok(g.buttons.every(b=>b.y>=g.bar.y+g.bar.h-1 && b.y+b.h<=g.controls.y+1), "toolbar occluded");
      assert.ok(g.min>=44 && g.overlaps===0 && g.overflow<=1 && g.clipped===0, "tool hit area");
      assert.ok(g.heading.y>=g.controls.y+g.controls.h-1,"tools cover the heading");
      if(g.fits) assert.equal(g.rows,1);
      else assert.ok(g.rows>1, "must wrap instead of clipping");
      if(!large) assert.equal(g.rows,1);
    }
    await capture("open");
    if(!history) {
      const group=page.locator(".als-toolbar").first();
      assert.equal(await group.locator("button").count(),3);
      await group.locator("button").first().focus();
      await page.keyboard.press("Tab");
      assert.ok(await group.locator(".cp-node-sources").evaluate(el=>document.activeElement===el));
      await page.keyboard.press("Tab");
      assert.ok(await group.locator(".als-source-notes").evaluate(el=>document.activeElement===el));
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      await page.locator(".cp-node-sources-modal").waitFor();
      await capture("sources");
      await page.keyboard.press("Escape");
      await page.locator(".cp-node-sources-modal").waitFor({state:"hidden"});
      if(!observe) {
        for(const [,w,h] of report.open.tools) assert.ok(w>=44&&h>=44);
        if(!large && width<=430) assert.ok(report.open.head<320, "title is too low: "+report.open.head);
      }
    }
    assert.equal(starts,1);
    if(process.argv.includes("--geometry-only")) return;
    for(let i=1;i<(history?3:9);i++){
      if(!history && [6,8].includes(i)) await page.locator(".lw-btn--icon").waitFor();
      else await show();
      if(!history && [6,8].includes(i)){
        await page.locator(".als-option").filter({hasText:"Yeşil"}).first().click();
        await page.getByText("Harika!",{exact:false}).first().waitFor();
        await transition(i,i===6?0:600);
      } else await next();
      await page.getByText(screens[i].heading,{exact:true}).first().waitFor();
      console.log(tag,i+1,await heading.innerText());
    }
    await show();
    if(history) await timelineMetrics();
    await capture("end");
    if(!history) {
      const last=page.locator(".als-step-content");
      const nextButton=page.locator("button.als-cta:visible").last();
      await nextButton.scrollIntoViewIfNeeded();
      const button=await nextButton.boundingBox();
      const content=await last.boundingBox();
      report.gap=button.y-content.y-content.height;
      assert.ok(report.gap>=-1 && button.height>=44, "bottom action obscures content");
      await page.getByRole("button",{name:"Geri",exact:true}).first().click();
      await page.getByText(screens[7].heading,{exact:true}).first().waitFor();
      await page.waitForTimeout(350);
      await capture("back");
      // Returning to a dated assessment reopens its choices. Walk back to the
      // preceding reading page and advance without submitting a third answer.
      await page.getByRole("button",{name:"Geri",exact:true}).first().click();
      await page.getByText(screens[6].heading,{exact:true}).first().waitFor();
      await next();
      await page.getByText(screens[7].heading,{exact:true}).first().waitFor();
      assert.equal(await page.locator(".lw-pen.is-on").count(),0);
      assert.equal(events.filter(x=>x==="grade-check").length,2);
      console.log("PASS",tag,"source dialog, back/forward, 2 grades, content gap",report.gap);
    }
    if (proof && width <= 430) {
      await page.evaluate(() => window.enableNotebookVoice());
      await page.locator(".lw-voice-start").click();
      await page.locator(".lw-phrase").first().waitFor();
      assert.equal(await page.locator(".lw-pen.is-on").count(), 0);
      const anchor = await page.evaluate(isTimeline => {
        if (isTimeline) {
          // 16 Nisan, açıklama, 24 Haziran. Tek bir zamanlayıcıyla ilerletme.
          window.notebookSpeech.at(-1).end();
          window.notebookSpeech.at(-1).end();
        }
        const part = window.notebookSpeech.at(-1);
        const at = isTimeline ? 0 : (part.text.match(/^\S+\s+/u)?.[0].length ?? 0);
        part.word(at);
        return { expected: isTimeline ? "24 Haziran 2018" : part.text.slice(at).split(/\s/u)[0],
          marked: document.querySelector(".lw-spoken")?.textContent.trim() };
      }, history);
      assert.ok(anchor.expected && anchor.marked?.includes(anchor.expected), JSON.stringify(anchor));
      await page.locator(".lw-pen.is-on").waitFor();
      if (history) {
        // Tarihin kalem ucu alttaki açıklamaya değmemeli.
        const aligned = await page.evaluate(() => {
          const mark = document.querySelector(".als-timeline .lw-spoken");
          const nib = document.querySelector(".lw-pen.is-on .lw-pen-body").getBoundingClientRect();
          const next = mark.nextElementSibling.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(mark);
          return nib.left >= range.getBoundingClientRect().right && nib.bottom <= next.top + 1;
        });
        assert.ok(aligned, "timeline nib must be beside the date, clear of the description");
      }
      await page.waitForTimeout(450);
      const visual = await page.evaluate(() => {
        const marker = document.querySelector(".lw-spoken").getBoundingClientRect();
        const bar = document.querySelector(".als-top").getBoundingClientRect();
        return { visible: marker.top >= bar.bottom && marker.bottom <= innerHeight,
          overflow: document.documentElement.scrollWidth - innerWidth,
          controls: [...document.querySelectorAll(".lw-voice button")].map(el=>[el.offsetWidth, el.offsetHeight]) };
      });
      assert.ok(visual.visible && visual.overflow <= 1 && visual.controls.length === 3 &&
        visual.controls.every(([w,h])=>w>=44 && h>=44),JSON.stringify(visual));
      await mkdir(proof,{recursive:true});
      await page.screenshot({path:join(proof,tag+"-voice.png")});
      await page.locator(".lw-voice-stop").click();
      assert.equal(await page.locator(".lw-spoken, .lw-phrase, .lw-pen.is-on").count(),0);
      console.log("VOICE", tag, JSON.stringify(visual));
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(state.billingWrites,[]);
  }catch(e){
    console.log("STATE",tag,events,(await page.locator("body").innerText()).slice(-650));
    throw e;
  }finally{
    if(dir) await writeFile(join(dir,tag+".json"),JSON.stringify(report,null,2));
    if(frames.length){
      const path=join(dir,"frames");
      await mkdir(path,{recursive:true});
      for(const [i,f] of frames.entries()) await writeFile(join(path,i+".jpg"),Buffer.from(f.data,"base64"));
      await writeFile(join(path,"times.json"),JSON.stringify(frames.map(f=>f.t)));
    }
    await ctx.close();
  }
}
