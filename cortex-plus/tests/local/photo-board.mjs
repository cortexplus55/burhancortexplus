// Real anonymous PNG and student routes. No camera, OCR, provider or wallet.
// The two NDJSON events and the board script are deterministic test doubles.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { tsImport } from "tsx/esm/api";

export async function photoBoard({ browser, base, api, ...args }, fresh) {
  const dir = "tests/fixtures/photo-solve";
  const task = JSON.parse(await readFile(join(dir, "questions.json"), "utf8")).items.find(item => item.id === "matematik-bileske");
  const file = join(dir, task.id + ".png");
  const png = await readFile(file);
  const question = task.lines.join(" ");
  const solution = { readable: true, subject: task.subject, question, kind: "mcq",
    options: task.options.map(choice => ({ letter: choice[0], text: choice.slice(3) })),
    intro: "İçteki fonksiyondan başlayalım.", given: [], asked: "(f∘g)(2)",
    steps: [
      { title: "Önce g", say: "İkinin karesinden bir çıkarınca üç buluruz.", math: "g(2) = 4 - 1 = 3" },
      { title: "Ardından f", say: "Üçü ikiyle çarpıp üç ekleyince dokuz buluruz.", math: "f(3) = 6 + 3 = 9" },
    ],
    answer: { letter: task.answer, value: task.value, text: "Sonuç dokuzdur." },
    optionsWhy: [], trap: "İşlem sırası önemlidir.", tip: "", check: "",
  };
  assert.deepEqual(solution.options.filter(o => Number(o.text) === 2 * (2 ** 2 - 1) + 3), [{ letter: "B", text: "9" }]);
  const { layoutBoard } = await tsImport("../../src/lib/board/layout.ts", import.meta.url);
  const { model, severe } = layoutBoard({ title: "Bileşke", question, summary: ["Önce içteki fonksiyon hesaplanır."],
    steps: [
      {type:"say",text:solution.steps[0].say}, {type:"formula",id:"g",tex:"g(2) = 4 - 1 = 3"},
      {type:"say",text:solution.steps[1].say}, {type:"formula",id:"f",tex:"f(3) = 6 + 3 = 9"},
      {type:"ask",id:"ilk",question:"f(g(3)) işleminde ilk neyi hesaplarız?",options:["g(3)","f(3)","f(2)"],correct:0,
        hint:"En içteki parantezi bul.",explanation:"İçte g(3) vardır. Onun sonucunu f içinde kullanırız."},
    ] });
  assert.deepEqual(severe, []);
  const { SOLVE_UNREADABLE_PHOTO } = await tsImport("../../src/lib/solve/solve-image.ts", import.meta.url);
  for (const width of [360, 390, 430]) {
    const unreadable = width === 430;
    // Deliberately supply a giveaway in the same data used for direct solving.
    const guided = width === 360;
    const output = guided ? {...solution, intro:"Doğru cevap B."} : solution;
    const row = fresh(args, 1300 + width);
    const ctx = await browser.newContext({ viewport: {width, height:800}, hasTouch:true, isMobile:true,
      reducedMotion:"reduce", serviceWorkers:"block" });
    await ctx.addCookies([row.cookie]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    const calls = [], errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const shot = async stage => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.evaluate(() => document.fonts.ready);
      if (process.env.CP_CAPTURE) await page.screenshot({path:join(process.env.CP_CAPTURE, stage+"-"+width+".png"), animations:"disabled"});
    };
    // Chromium can omit file bytes in intercepted request metadata. Compare both
    // multipart payloads at the loopback receiver, before returning a fixture.
    row.photoRequest = async (path, body) => {
      const upload = body.get("file");
      assert.equal(upload?.type, "image/png");
      assert.equal(upload.name, task.id + ".png");
      assert.ok(png.equals(Buffer.from(await upload.arrayBuffer())), "PNG bytes changed");
      calls.push(path);
      if (path === "/api/ai/solve/detect") return {
        type: "application/json", body: JSON.stringify(unreadable ? {state:"unreadable",numbers:[]} : {state:"ready",numbers:["1"]}),
      };
      assert.match(body.get("operationId"), /^[0-9a-f-]{36}$/);
      if (unreadable) return {type:"application/x-ndjson",body: JSON.stringify({
        type:"error",code:"unreadable",status:422,message:SOLVE_UNREADABLE_PHOTO,
      })+"\n"};
      return {type:"application/x-ndjson",body:[
        {type:"solution",solution:output,status:"checked",ms:340}, {type:"verified",confirmed:true,ms:380},
      ].map(item=>JSON.stringify(item)+"\n").join("")};
    };
    await ctx.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (![base, api].includes(url.origin)) return route.abort();
      if (url.pathname === "/api/consent/status") return route.fulfill({json:{ ok:true, missing:[], ageNeeded:false, safetyAsk:false }});
      if (req.method() !== "POST") return route.continue();
      if (["/api/ai/solve", "/api/ai/solve/detect"].includes(url.pathname)) {
        return route.continue({ url: api + url.pathname });
      }
      if (url.pathname === "/api/learning/board") {
        calls.push(req.postDataJSON());
        return route.fulfill({json:{boardId:randomUUID(),mode:"board",model,token:null,teacherName:"Bilge",saved:true}});
      }
      if (/^\/api\/(payments|ai|tutor|learning|documents|webhooks)\//.test(url.pathname)) {
        errors.push("unexpected POST "+url.pathname);
        return route.abort();
      }
      return route.continue();
    });
    try {
      await page.goto(base + "/soru-coz");
      const consent = page.getByRole("button", {name:"Reddet",exact:true});
      await consent.tap();
      await consent.waitFor({state:"hidden"});
      assert.match(await page.locator(".cp-solver-hero-quota").innerText(), /Soru başına 2 Kredi/i);
      const note = page.locator(".cp-solver-page textarea").first();
      await note.fill("Üç ile yedinin toplamı nedir?");
      assert.match(await page.locator(".cp-solver-go").innerText(), /Soru başına 2 Kredi/i);
      await note.fill("");
      const gallery = page.getByRole("button",{name:"Galeriden seç"});
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"),gallery.tap()]);
      await chooser.setFiles(file);
      const solve = page.locator(".cp-solver-go");
      await page.locator(".cp-solver-go:enabled").waitFor();
      assert.deepEqual(calls, []);
      if (guided) await page.getByRole("radio",{name:/Sokratik/}).tap();
      await shot("fotograf");
      assert.match(await solve.innerText(), /2 Kredi/i);
      await solve.tap();
      const link = page.locator("[data-board-solution]");
      if (unreadable) {
        const alert = page.locator(".cp-solver-error[role=alert]");
        await alert.waitFor();
        assert.match(await alert.innerText(), /yeniden çek/i);
        assert.equal(await link.count(), 0);
        assert.deepEqual(calls, ["/api/ai/solve/detect","/api/ai/solve"]);
        assert.deepEqual(row.billingWrites, []);
        assert.deepEqual(errors, []);
        await shot("yeniden-cek");
        console.log("PASS real PNG, simulated unreadable response, retake prompt and no board", width);
        continue;
      }
      if (guided) {
        const hint = page.locator(".cp-solver-hintline");
        await hint.waitFor();
        const answer = page.locator(".cp-solver-answer-value");
        const next = page.locator(".cp-solver-next");
        assert.doesNotMatch(await hint.textContent(), /doğru cevap|sonuç dokuz/iu);
        assert.equal(await answer.textContent(),"");
        assert.equal(await page.locator(".cp-solver-step").count(),0);
        await shot("ipucu");
        await next.tap();
        await page.locator(".cp-solver-step").first().waitFor();
        assert.equal(await answer.textContent(),"");
        await next.tap();
        await page.locator(".cp-solver-answer:not(.cp-solver-answer--locked)").waitFor();
        assert.match(await answer.innerText(),/9/);
        console.log("PASS guided photo answer hidden until second reveal, no extra solve");
      }
      await link.waitFor();
      await shot("cozum");
      assert.deepEqual(calls, ["/api/ai/solve/detect","/api/ai/solve"]);
      await link.tap();
      const start = page.locator("[data-board-start]");
      await start.waitFor();
      assert.equal(new URL(page.url()).pathname,"/tahta");
      assert.equal(await page.locator("#cx-board-question").inputValue(),question);
      assert.match(await start.innerText(),/5 Kredi/i);
      await shot("onay");
      assert.equal(calls.length, 2);
      if (width === 360) {
        await page.getByRole("link",{name:"Kapat",exact:true}).tap();
        await page.waitForURL(base + "/ogretmen");
        assert.equal(calls.length,2);
      } else {
        await start.tap();
        await page.locator(".cx-board-paper").waitFor();
        await shot("tahta");
        // The first frame can still be blank. Confirm both visible operations
        // in the finished board, independently of the solution response.
        const show = page.locator("[data-board-show-all]");
        await show.tap();
        await show.waitFor({ state: "detached" });
        const math = page.locator(".cx-board-formula-body:visible");
        await math.nth(1).waitFor();
        await page.waitForFunction(() => Array.from(document.querySelectorAll(".cx-board-formula"))
          .every(el => getComputedStyle(el).opacity === "1" && getComputedStyle(el).visibility === "visible"));
        await shot("yazili");
        const seen = (await math.allInnerTexts()).map(s => s.replaceAll("−", "-").replaceAll(/\s+/g, ""));
        assert.deepEqual(seen, ["g(2)=4-1=3", "f(3)=6+3=9"]);
        console.log("PASS visible photo equations 3 and 9", width);
        assert.equal(calls.length,3);
        assert.equal(calls[2].boardQuestion,question);
        assert.ok(!("question" in calls[2]));
        assert.equal(calls[2].approvedCredits, 5);
        assert.match(calls[2].solution,/f\(3\) = 6 \+ 3 = 9/);
        assert.ok(calls[2].requestId);
        await page.reload();
        await page.locator("[data-board-recover]").waitFor();
        assert.equal(calls.length,3);
      }
      assert.deepEqual(row.billingWrites, []);
      assert.deepEqual(errors, []);
      console.log("PASS real PNG + student routes, simulated solve and board",width,width===360?"cancel":"approval, one request, reload");
    } catch (e) {
      console.log("PHOTO", width, calls.length, errors, (await page.locator("body").innerText()).slice(0, 500));
      throw e;
    } finally {
      await ctx.close();
    }
  }
}
