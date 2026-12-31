import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Isolated Next and real local source bytes. Never submit registration,
// purchase, accept terms or redirect to an external site.
export async function releaseCheck(args, fresh) {
  const {browser, base, api, time, setTime}=args;
  const biology = "feature-audit/Biyoloji-Fotosentez-ve-Solunum.pdf";
  const pdf = await readFile(join("tests/fixtures",biology));
  await checkDuplicatePdf(args, fresh, pdf);
  const visibleTarget = async (locator, label) => {
    const box = await locator.evaluate(el => {
      const b = el.getBoundingClientRect();
      const blocked = [b.top+2, b.bottom-2].flatMap(y => {
        const hit = document.elementFromPoint(b.left+b.width/2, y);
        return el.contains(hit) ? [] : [{y, tag:hit?.tagName, classes:hit?.className?.toString()}];
      });
      return { width:b.width, height:b.height, viewport:innerHeight, blocked };
    });
    assert.ok(box.width>=44 && box.height>=44 && box.blocked.length===0, label+" "+JSON.stringify(box));
  };
  const capture = async(page, tag)=>{
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    console.log("OBS",tag,new URL(page.url()).pathname,"overflow",overflow);
    if(process.env.CP_CAPTURE) await page.screenshot({path:join(process.env.CP_CAPTURE,tag+".png")});
    assert.ok(overflow<=1,tag);
  };
  for(const [platform,width] of [["android",360],["ios",390]]){
    await setTime(time);
    const row = fresh(args, 890 + width);
    row.tables.plans = ["plus-haftalik", "plus-aylik", "sigma-aylik"].map((slug, i) => ({
      slug, active: true, price_try: (i + 1) * 100, description: "Yerel örnek"
    }));
    const ctx=await browser.newContext({viewport:{width,height:800}, isMobile:true,hasTouch:true,
      userAgent:(platform==="android"?"Mozilla/5.0 (Linux; Android 14) Chrome/129.0.0.0 Mobile":
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148")+" CortexPlusApp/1 ("+platform+")",
      reducedMotion:"reduce",serviceWorkers:"block"});
    const page=await ctx.newPage();
    const cdp=await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
    page.setDefaultTimeout(24000);
    let restores=0;
    const unexpected=[];
    await ctx.route("**/*",route=>{
      const req=route.request(), u=new URL(req.url()), path=u.pathname;
      if(![base,api].includes(u.origin))return route.abort();
      if(path==="/api/payments/status" && req.method()==="GET"){
        restores++;
        return route.fulfill({json:{plus:false}});
      }
      if(path==="/api/consent/status")return route.fulfill({json:{ok:true,missing:[],ageNeeded:false,safetyAsk:false}});
      if(req.method()==="POST" && /^\/api\/(payments|promo|ai|tutor|webhooks|auth|learning|documents)\//.test(path)
         && path!=="/api/learning/lesson-timing"
         && !(path===args.nodeApi && ["resume","grade-check"].includes(req.postDataJSON()?.action))
         && path!=="/api/learning/general-lesson"){
        unexpected.push(path);
        return route.abort();
      }
      return route.continue();
    });
    const open=async path=>{
      const res=await page.goto(base+path);
      assert.equal(res?.status(),200);
      assert.equal(new URL(page.url()).pathname,path);
    };
    const tap=name=>page.getByRole("button",{name,exact:true}).first().tap();
    try{
      await open("/kayit");
      const flow = page.locator(".cpfr");
      const step = n => page.locator('.cpfr[data-step="'+n+'"]');
      const button = name => flow.getByRole("button",{name}).first();
      const go = async (n, action = () => step(n-1).locator(".bot .cta").tap()) => {
        for(let tries=0; tries<3; tries++){
          if(await step(n).isVisible()) return;
          await action();
          try{await step(n).waitFor({timeout:2500}); return;}
          catch(error){if(tries===2) throw error;}
        }
      };
      await step(0).waitFor();
      await capture(page,"ilk-"+width);
      await go(1);
      await flow.getByLabel("Adın").fill("Deniz");
      await go(2);
      await button(/Lise & Yazılı/).tap();
      await go(3);
      await button(/12\. sınıf/).tap();
      await go(4);
      const skip = () => button(/^Atla$/).tap();
      await go(5, skip);
      await go(6, skip);
      await go(7);
      await go(8, () => button("Hedefimi kilitle").press("Enter"));
      await go(9);
      await go(10);
      await go(11, skip);
      await page.locator('.cpfr[data-phase="plan"]').waitFor();
      await button("Planımı kaydet").tap();
      const sheet = flow.getByRole("dialog",{name:"Planını kaydet"});
      await sheet.getByRole("button",{name:"E-posta ile devam et"}).tap();
      await sheet.locator('[data-row="age"][data-missing="true"]').waitFor();
      assert.equal(await sheet.getByRole("button",{name:"Hesabımı aç"}).count(),0);
      await capture(page,"kayit-"+width);
      console.log("PASS",platform,"12 first-run steps, no consent, registration blocked");
      await ctx.addCookies([row.cookie]);
      await open("/onay");
      await page.getByText(/Devam etmeden önce/).first().waitFor();
      assert.ok(await page.getByRole("button",{name:/Onayla ve devam et/i}).first().isDisabled());
      assert.equal(await page.getByRole("radio").count(),2);
      await capture(page,"onay-"+width);
      await open("/ogretmen");
      await tap("Sınav seçmeden devam et");
      await page.locator("[data-native-onboarding]").waitFor({state:"hidden"});
      await tap("Yeni");
      await capture(page,"choice-"+width);
      await page.locator('[data-plus-item="sinavsiz"]').tap();
      await page.locator("#lesson-pdf:enabled").waitFor({state:"attached"});
      const count=row.uploads.size;
      for(const [file,pageNo] of [
        ["sinav-seti/AYT-Biyoloji-Insan-Fizyolojisi.pdf",1],
        ["sinav-seti/AYT-Biyoloji-Insan-Fizyolojisi.pdf",65],
        [biology,2], [biology,3],
      ]){
        const data=await readFile(join("tests/fixtures",file));
        const [picker]=await Promise.all([page.waitForEvent("filechooser"),page.locator('label[for="lesson-pdf"]').tap()]);
        await picker.setFiles({name:"not.pdf",mimeType:"application/pdf",buffer:data});
        await page.locator('.apw-step input[type="number"]').fill(String(pageNo));
        const next=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/learning/general-lesson"&&r.request().method()==="POST");
        const start=Date.now();
        await tap("PDF ile öğren");
        const response=await next;
        assert.deepEqual(response.request().postDataBuffer(),data);
        assert.equal(response.status(),422);
        const body=await response.json();
        assert.ok(["insufficient","too_dense","no_text"].includes(body.reason));
        await page.locator(".apw-step [role=alert]").waitFor();
        console.log("PASS real file",platform,file,data.length,pageNo,body.reason,Date.now()-start,"ms");
        await capture(page,platform+"-"+file.split("/")[0]+"-"+pageNo);
        assert.equal(row.uploads.size,count);
      }
      const [good] = await Promise.all([page.waitForEvent("filechooser"),page.locator('label[for="lesson-pdf"]').tap()]);
      await good.setFiles({name:"not.pdf",mimeType:"application/pdf",buffer:pdf});
      await page.locator('.apw-step input[type="number"]').fill("1");
      const familiar = width === 390;
      await page.locator(".apw-step select").selectOption(familiar ? "familiar" : "new");
      await tap("Uygulamak");
      await capture(page,"upload-"+width);
      await page.locator('.apw-step [type=checkbox]').last().evaluate(e=>e.scrollIntoView({block:"center"}));
      const submit = page.getByRole("button",{name:"PDF ile öğren",exact:true});
      await visibleTarget(submit, "PDF");
      await capture(page,"upload-options-"+width);
      const pending = page.waitForResponse(r=>new URL(r.url()).pathname==="/api/learning/general-lesson"&&r.request().method()==="POST");
      const start = Date.now();
      await tap("PDF ile öğren");
      const enter = page.getByRole("link",{name:"Derse başla",exact:true});
      await enter.waitFor();
      const ready = Date.now();
      await visibleTarget(enter, "Derse başla");
      assert.match(await page.locator(".cp-exam-setup-card").innerText(),/not\.pdf · s\. 1/);
      await capture(page,"start-"+width);
      const response = await pending;
      assert.equal(response.status(),200);
      assert.deepEqual(response.request().postDataBuffer(),pdf);
      assert.equal(row.uploads.size,1);
      assert.equal(row.prep.exam_date,null);
      assert.equal(row.prep.target_score,null);
      await enter.tap();
      const see = t => page.getByText(t,{exact:false}).first().waitFor();
      const [definition] = row.uploads.values();
      const board = page.locator("dialog.lp-board[open]");
      await see("klorofil taşıyan canlıların");
      await see(familiar ? "Aras · " : "Bilge · ");
      assert.equal(definition.general.teacher, familiar ? "aras" : "bilge");
      assert.equal(definition.general.goal,"use");
      assert.equal(await board.count(),0);
      const source = new URL(await page.locator('.lp-step a[target="_blank"]').getAttribute("href"),base);
      assert.equal(source.origin,base);
      assert.equal(source.pathname,"/api/learning/general-lesson");
      assert.equal(source.searchParams.get("documentId"),definition.documentId);
      assert.equal(source.hash,"#page=1");
      const original = await ctx.request.get(source.href,{maxRedirects:0});
      assert.equal(original.status(),200);
      assert.deepEqual(await original.body(),pdf);
      await capture(page,"anlatim-"+width);
      const player = page.locator(".cp-exam-node article.als");
      assert.equal(await player.count(),1);
      assert.equal(await player.locator(".als-toolbar .cx-tface").getAttribute("data-teacher"),definition.general.teacher);
      assert.equal(await player.locator(".als-stars").count(),0);
      await tap("Değiştir");
      await page.getByRole("group",{name:"Yalnız bu dersin öğretmeni"}).waitFor();
      await capture(page,"teacher-"+width);
      await tap("Değiştir");
      await tap("Tahtada anlat");
      await board.waitFor();
      await board.getByText("Şekerin yapımında su ve karbondioksit kullanılır.").first().waitFor();
      await page.waitForTimeout(850);
      await capture(page,"tahta-"+width);
      await page.keyboard.press("Escape");
      await board.waitFor({state:"hidden"});
      const example = page.getByText("Çözümlü örnek",{exact:true}).first();
      await tap("Örneği gör");
      await example.waitFor();
      const shown = Date.now();
      await page.reload();
      await example.waitFor();
      await page.getByRole("link",{name:"Dersi kapat",exact:true}).tap();
      await enter.tap();
      await example.waitFor();
      assert.equal(page.url(),base+row.lessonPath);
      assert.equal(row.uploads.size,1);
      const stepBody = page.locator(".lp-step");
      assert.match(await stepBody.innerText(),/Su ve karbondioksit glikoz yapımında/);
      assert.ok(!(await stepBody.innerText()).includes(definition.transfer.check.prompt));
      const close = page.getByRole("link",{name:"Dersi kapat"});
      const size = await close.boundingBox();
      assert.ok(size.width>=44 && size.height>=44 && size.height<60);
      await capture(page,"ornek-"+width);
      console.log("PASS",platform,"biology PDF p1",pdf.length,"bytes, ready",ready-start,"ms, through example",shown-start,"ms, reload + reentry");
      await tap("Devam et");
      const field = page.locator(".lp-step textarea");
      await field.fill("Işık şekere dönüşür.");
      await page.locator(".lp-step footer button:enabled").waitFor();
      await capture(page,"apply-"+width);
      await page.setViewportSize({width,height:440});
      await page.waitForFunction(() => {
        const player = document.querySelector(".lp-step");
        const top = player.querySelector("header").getBoundingClientRect().bottom;
        const input = player.querySelector("textarea");
        return document.activeElement === input && input.getBoundingClientRect().top >= top &&
          player.querySelector("footer").getBoundingClientRect().bottom <= innerHeight;
      });
      await visibleTarget(field, "keyboard input");
      const submitAnswer = player.locator("footer .als-cta");
      await visibleTarget(submitAnswer, "keyboard submit");
      const action = await submitAnswer.boundingBox();
      const tools = await player.locator("footer + .als-toolbar").boundingBox();
      assert.ok(tools.y >= action.y + action.height, "lesson tools overlap the answer button");
      console.log("PASS", platform, "keyboard input and submit", width, "x 440, toolbar gap", (tools.y - action.y - action.height).toFixed(1), "px");
      assert.equal(await field.inputValue(),"Işık şekere dönüşür.");
      await capture(page,"keyboard-"+width);
      await page.setViewportSize({width,height:800});
      await tap("Yanıtı kontrol et");
      await see("Bir fırında");
      await capture(page,"repair-"+width);
      await tap("Yeni örneği dene");
      await see("Bir fideyi");
      await field.fill("Işık enerji sağlar.");
      await tap("Yanıtı kontrol et");
      await see("Ders tamamlandı");
      const evidence = page.locator('[aria-label="Yanıtların"]');
      assert.match(await evidence.innerText(),/İlk bağımsız yanıt · Yanlış[\s\S]*Destek sonrası · Doğru/);
      const prior = await evidence.innerText();
      await capture(page,"result-"+width);
      await page.locator('.lp-step a[href^="/araclar?ders="]').tap();
      const card = page.locator("[data-study-card]:visible");
      await card.waitFor();
      assert.equal(await card.count(),1);
      assert.match(await card.innerText(),/Bilgi kartı · s. 1/);
      assert.ok(!(await card.textContent()).includes(definition.transfer.check.prompt));
      assert.equal(await card.locator("details p").isVisible(),false);
      await card.locator("summary").press("Enter");
      await card.locator("details p").waitFor();
      assert.match(await card.innerText(),/Su ve karbondioksit glikoz yapımında/);
      // A fixed composer can cover the final lines even with zero horizontal overflow.
      await page.waitForFunction(() => {
        const solution = document.querySelector("[data-study-card] details[open] p");
        if (!solution) return false;
        const {left,width,top,bottom} = solution.getBoundingClientRect();
        return [top+2,bottom-2].every(y => document.elementFromPoint(left+width/2,y)===solution);
      });
      await capture(page,"kart-"+width);
      const back = page.locator("[data-study-lesson]:visible");
      assert.equal(await back.getAttribute("href"),row.lessonPath);
      await back.tap();
      await see("Ders tamamlandı");
      assert.equal(await evidence.innerText(),prior);
      await capture(page,"back-"+width);
      console.log("PASS",platform,definition.general.teacher,"Studio worked example, keyboard and unchanged result");
      await setTime(time+86400000-1);
      await page.reload();
      await see("Ders tamamlandı");
      assert.ok(!(await stepBody.innerText()).includes(definition.transfer.check.prompt));
      await setTime(time+86400000);
      await open("/ogretmen");
      await page.getByRole("link",{name:/Bugünün uygulaması/}).first().tap();
      await see(definition.transfer.check.prompt);
      await capture(page,"ertesi-"+width);
      await field.fill("Enerji sağlar.");
      await tap("Yanıtı kontrol et");
      await see("Konu özeti");
      assert.match(await evidence.innerText(),/24 saat sonra · Doğru/);
      await capture(page,"sonuc-"+width);
      console.log("PASS",platform,"wrong, repair, new check, T−1 ms, T+24h, new daily application");
      await open("/krediler");
      await page.getByText(/Kredi/i).first().waitFor();
      await capture(page,"kredi-"+width);
      await open("/pay");
      await page.locator(".cx-store").waitFor();
      assert.equal(await page.locator(".cx-store-plan").count(),3);
      assert.ok(await page.locator(".cx-store-buy").isDisabled());
      assert.equal(await page.locator('a[href*="paytr.com"]:visible,a[href^="/veli-odeme"]:visible').count(),0);
      assert.equal(await page.locator('a[href="/gizlilik"]:visible').count()>0,true);
      const manage=page.getByRole("link",{name:/aboneliklerini yönet/i});
      const href=await manage.getAttribute("href");
      assert.ok(new URL(href).hostname===(platform==="android"?"play.google.com":"apps.apple.com"));
      console.log("OBS weekly offer",platform,(await page.locator(".cx-store-plan-period").first().innerText()).replace(/\s+/g," "));
      await capture(page,"store-"+width);
      const before=restores;
      await tap("Satın Alımları Geri Yükle");
      await page.getByText(/geri yüklenecek etkin bir abonelik bulunamadı/).first().waitFor();
      assert.equal(restores,before+1);
      await capture(page,"restore-"+width);
      assert.deepEqual(unexpected,[]);
      assert.deepEqual(row.writes,[]);
      assert.deepEqual(row.billingWrites,[]);
      console.log("PASS",platform,width,"4x CPU throttle, synthetic plans, closed payment, account check only, no external store");
    }catch(e){
      if (process.env.CP_CAPTURE) await page.screenshot({path:join(process.env.CP_CAPTURE,"hata-"+width+".png")}).catch(()=>{});
      console.log("FAIL",platform,new URL(page.url()).pathname,unexpected,(await page.locator("body").innerText()).slice(0,345));
      throw e;
    }finally{await ctx.close();}
  }
}

// K009: use the dated student wizard and the actual PDF bytes. Storage, processing and billing stay local.
async function checkDuplicatePdf(args, fresh, pdf) {
  const { browser, api, base } = args;
  const row = fresh(args, 1901);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    serviceWorkers: "block", reducedMotion: "reduce" });
  const documentId = "00000000-0000-4000-8000-000000001901";
  const path = row.user.id + "/" + documentId + "/not.pdf";
  const calls = [], unexpected = [];
  row.pdfRequest = async (target, form) => {
    calls.push("storage");
    assert.equal(target, "/storage/v1/object/upload/sign/documents/" + path);
    const file = [...form.values()].find(value => typeof value !== "string");
    assert.ok(file && pdf.equals(Buffer.from(await file.arrayBuffer())));
    return { Key: path };
  };
  try {
    await ctx.addCookies([row.cookie]);
    await ctx.route("**/*", route => {
      const request = route.request(), url = new URL(request.url()), p = url.pathname;
      if (![api, base].includes(url.origin)) return route.abort();
      const reply = json => route.fulfill({ json });
      if (p.startsWith("/api/consent/")) return reply({ ok: true, missing: [], ageNeeded: false, safetyAsk: false });
      if (p === "/api/learning/exam-prep/draft") return reply({ ok: true, draft: null });
      if (request.method() !== "POST" || !p.startsWith("/api/")) return route.continue();
      calls.push(p);
      if (p === "/api/documents/upload/prepare") {
        const { fileName, mimeType } = request.postDataJSON();
        if (fileName !== "not.pdf") unexpected.push(fileName);
        return reply({ documentId, path, mimeType, token: "local-only" });
      }
      if (p === "/api/documents/upload/complete") return reply({ documentId });
      if (p === "/api/documents/preflight") return reply({ documentId, pageCount: 3, completedPdf: false, scanPricing: true, fits: true });
      if (p === "/api/documents/process") return reply({ documentId, pageCount: 3, status: "completed", phase: "done" });
      unexpected.push(p);
      return route.abort();
    });
    const page = await ctx.newPage();
    await page.goto(api + "/deneme-sinavlari/olustur?mod=sinav");
    await page.getByRole("button", { name: "Reddet", exact: true }).tap();
    const subject = page.locator(".apw-search");
    await subject.fill("Biyoloji");
    await subject.press("Enter");
    await page.locator(".apw-date-chip--on").waitFor();
    const next = page.locator("button.apw-cta").first();
    await next.tap();
    await page.getByLabel("Hedef ustalık yüzdesi").waitFor({ state: "attached" });
    await next.tap();
    await page.locator(".apw-drop input[type=file]").setInputFiles(
      ["not.pdf", "kopya.pdf"].map(name => ({ name, mimeType: "application/pdf", buffer: pdf })),
    );
    await page.getByText("Aynı dosyanın kopyaları bir kez yüklenir.", { exact: true }).first().waitFor();
    await page.getByRole("button", { name: "Devam et", exact: true }).waitFor();
    assert.deepEqual(unexpected, []);
    assert.deepEqual(calls, ["/api/documents/upload/prepare", "storage", "/api/documents/upload/complete",
      "/api/documents/preflight", "/api/documents/process"]);
    assert.deepEqual(row.billingWrites, []);
    console.log("PASS K009 same PDF twice, one storage write and one simulated processing request");
  } finally {
    await ctx.close();
  }
}
