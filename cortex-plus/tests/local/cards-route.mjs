// Next /flashcardlar and its POST handler. Identity, PostgREST, calendar advance
// and Web Speech are isolated fixtures. No real student, TTS or purchase.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

export async function cardsRoute(args, fresh) {
  const { browser, base, api } = args;
  const offset = 86_400_000;
  const now = Date.now();
  const day = n => new Date(now + n * offset + 3 * 3600_000).toISOString().slice(0,10);
  const setId = randomUUID(), doc = randomUUID(), exam = randomUUID();
  const state = fresh(args, 950);
  state.cardWrites = [];
  const owner = { user_id: state.user.id };
  const cards = [
    ["Bugün · Karenin alanı", "Kenarın karesi."],
    ["Yarın · Karenin çevresi", "Kenarın dört katı."],
    ["Dün · Dikdörtgenin alanı", "Kısa kenar ile uzun kenarın çarpımı."],
  ].map(([front_text,back_text],i) => ({ id: randomUUID(), sort_order:i, front_text, back_text }));
  state.tables.flashcard_sets = [{ ...owner, id:setId, document_id:doc, title:"Alan ve çevre", flashcards:cards }];
  state.tables.exam_preps = [{ ...owner, id:exam, document_id:doc, exam_date:day(4), title:"Geometri" }];
  const reviews = state.tables.flashcard_reviews = cards.map((card,i)=>({
    ...owner, card_source:"studio", card_key:"studio:" + setId + ":" + card.id,
    ease:2.5, reps:3, interval_days:8, lapses:0, last_reviewed_at:new Date(now-9*offset).toISOString(),
    due_at:day([0,1,-1][i])+"T12:00:00+03:00",
  }));
  const context = await browser.newContext({ viewport:{ width:390, height:844 }, isMobile:true,
    ...(process.argv.includes("--android") ? {
      userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
    } : {}),
    hasTouch:true, reducedMotion:"reduce", serviceWorkers:"block", timezoneId:"Europe/Istanbul" });
  await context.addCookies([state.cookie]);
  const errors = [], requests = [];
  const endpoint = "/api/learning/flashcards/review";
  await context.route("**/*", route => {
    const req = route.request(), {origin, pathname} = new URL(req.url());
    if (![base,api].includes(origin)) return route.abort();
    if (pathname === "/api/consent/status") return route.fulfill({json:{ok:true,missing:[],ageNeeded:false,safetyAsk:false}});
    if (req.method() === "POST" && pathname === endpoint) requests.push(req.postDataJSON());
    else if (req.method() === "POST" && /^\/api\/(ai|payments|learning|tutor|documents)\//.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    return route.continue();
  });
  await context.addInitScript(() => {
    for (const key of ["CapacitorStorage.cp.native.onboarding.v1","cp.native.onboarding.done","cortex-gamification-v1"]) {
      localStorage.setItem(key,"1");
    }
    window.spoken = [];
    const voice = { name:"test", lang:"tr-TR", localService:true };
    Object.defineProperty(window,"SpeechSynthesisUtterance",{value:class { constructor(text) { this.text=text; } }});
    Object.defineProperty(window,"speechSynthesis",{value:{getVoices:()=>[voice],cancel(){},speak:u=>window.spoken.push(u.text)}});
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const see = text => page.getByText(text,{exact:true}).first().waitFor();
  const button = name => page.getByRole("button",{name,exact:true}).first();
  page.on("pageerror",e => errors.push(e.message));
  const cdp = await context.newCDPSession(page);
  async function grade(i, right) {
    await see(cards[i].front_text);
    const front = page.locator(".cs-flashcard-face--front");
    const back = page.locator(".cs-flashcard-face--back");
    assert.equal(await back.getAttribute("aria-hidden"),"true");
    assert.equal(await back.evaluate(el=>getComputedStyle(el).opacity),"0");
    await button("Kartı cevaba çevir").evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
    await button("Kartı cevaba çevir").tap();
    const face = button("Kartı soruya çevir");
    await face.evaluate(el=>el.scrollIntoView({ block:"center", behavior:"instant" }));
    assert.equal(await front.getAttribute("aria-hidden"),"true");
    assert.equal(await front.evaluate(el=>getComputedStyle(el).opacity),"0");
    assert.equal(await back.evaluate(el=>getComputedStyle(el).opacity),"1");
    if (process.env.CP_CAPTURE && i === 2) await page.screenshot({path:join(process.env.CP_CAPTURE,"cevap-390.png")});
    const rect = await face.boundingBox();
    const x = Math.round(rect.x + rect.width/2), y = Math.round(rect.y + rect.height/2);
    const saved = page.waitForResponse(res => new URL(res.url()).pathname === endpoint);
    for (const [type,dx] of [["touchStart",0],["touchMove",right?86:-86],["touchEnd",0]]) {
      await cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:x+dx,y}]});
    }
    const response = await saved;
    assert.equal(response.status(),200,await response.text());
    assert.deepEqual(requests.at(-1),{cardId:cards[i].id, setId, examId:exam, knew:right});
  }
  try {
    await page.goto(base+"/flashcardlar");
    await see("Bugünkü tekrar · 2 kart");
    if (process.argv.includes("--android")) {
      await page.locator("html.cx-native").waitFor();
      if (await button("Reddet").isVisible()) await button("Reddet").tap();
    } else await button("Reddet").tap();
    await see(cards[2].front_text);
    await button("Dinle · cihaz sesi").tap();
    await page.waitForFunction(()=>window.spoken.length===1);
    assert.match(await page.evaluate(()=>window.spoken[0]),/Dikdörtgenin alanı/);
    await grade(2,false);
    // Do not mistake the next deliberate tap for the compatibility click after touchend.
    await page.waitForTimeout(400);
    await grade(0,true);
    assert.equal(reviews[2].interval_days,1);
    assert.equal(reviews[0].interval_days,3);
    assert.deepEqual(state.cardWrites,[reviews[2].card_key,reviews[0].card_key]);
    await page.reload();
    await see(cards[0].front_text);
    assert.equal(await page.getByText(/Bugünkü tekrar ·/).count(),0);
    await page.clock.setFixedTime(new Date(day(1)+"T00:00:02+03:00"));
    await page.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
    await button("Bugünkü tekrarı aç · 2 kart").tap();
    await see(cards[1].front_text);
    assert.equal(await page.getByText(cards[0].front_text).count(),0);
    await button("Kartı cevaba çevir").scrollIntoViewIfNeeded();
    if (process.env.CP_CAPTURE) await page.screenshot({path:join(process.env.CP_CAPTURE,"tekrar-390.png")});
    assert.equal(requests.length,2);
    assert.deepEqual(state.billingWrites,[]);
    assert.deepEqual(errors,[]);
    console.log("PASS K050 /flashcardlar: overdue, today, local voice stub, left/right, 1/3 days before exam, reload and next day, no debit");
  } finally {
    await context.close();
  }
}
