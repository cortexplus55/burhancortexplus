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
  for (const width of [360, 390]) {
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
    await ctx.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (![base, api].includes(url.origin)) return route.abort();
      if (url.pathname === "/api/consent/status") return route.fulfill({json:{ ok:true, missing:[], ageNeeded:false, safetyAsk:false }});
      if (req.method() !== "POST") return route.continue();
      if (url.pathname.startsWith("/api/ai/solve")) {
        const body = req.postDataBuffer();
        if (!body?.includes(Buffer.from('name="file"')) || body.length < 1024) errors.push("missing photo");
        calls.push(url.pathname);
        if (url.pathname === "/api/ai/solve/detect") return route.fulfill({json:{state:"ready",numbers:["1"]}});
        return route.fulfill({contentType:"application/x-ndjson",body:[
          {type:"solution",solution,status:"checked",ms:340}, {type:"verified",confirmed:true,ms:380},
        ].map(item=>JSON.stringify(item)+"\n").join("")});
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
      if (await consent.isVisible()) await consent.tap();
      const gallery = page.getByRole("button",{name:"Galeriden seç"});
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"),gallery.tap()]);
      await chooser.setFiles(file);
      const solve = page.locator(".cp-solver-go");
      await page.locator(".cp-solver-go:enabled").waitFor();
      assert.deepEqual(calls, []);
      await shot("fotograf");
      assert.match(await solve.innerText(), /2 Kredi/i);
      await solve.tap();
      const link = page.locator("[data-board-solution]");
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
        assert.equal(calls.length,3);
        assert.equal(calls[2].question,question);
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
