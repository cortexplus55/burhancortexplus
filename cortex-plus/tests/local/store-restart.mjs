// Linux only. Uses disposable Chromium profiles. Never opens a real URL or a store.
// Run from cortex-plus: CHROMIUM_PATH=/usr/bin/chromium node tests/local/store-restart.mjs
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

assert.equal(process.platform, "linux");
const base = "https://test.invalid/";
const modules = {
  "next/navigation": "export const useRouter = () => ({ refresh() {} });",
  "next/link": 'import React from "react"; export default ({href,children}) => React.createElement("a",{href},children);',
  sonner: "export const toast = Object.assign(() => {}, {error(){},success(){}});",
  "@/lib/credits/wallet-store": "export const refreshCredits = async () => { window.audit.refresh++ };",
  "@revenuecat/purchases-capacitor": `
    export const PRODUCT_CATEGORY = { SUBSCRIPTION:"subscription", NON_SUBSCRIPTION:"consumable" };
    export const PURCHASES_ERROR_CODE = {};
    const product = {identifier:"ek_kredi_200", productType:"CONSUMABLE", productCategory:"NON_SUBSCRIPTION",
      priceString:"199 TL",subscriptionPeriod:null};
    export const Purchases = {
      isConfigured: async () => ({isConfigured:false}),
      configure: async ({appUserID}) => { if(appUserID!=="owner") throw Error("wrong account"); },
      getProducts: async ({productIdentifiers}) => ({products:productIdentifiers.includes(product.identifier)?[product]:[]}),
      purchaseStoreProduct: async ({product:p}) => {
        if(p.identifier!==product.identifier) throw Error("wrong SKU");
        window.audit.buy++;
        return new Promise(()=>{});
      },
      getAppUserID: async () => ({appUserID:"owner"}),
      invalidateCustomerInfoCache: async () => {},
      getCustomerInfo: async () => {
        window.audit.history++;
        return {customerInfo:{nonSubscriptionTransactions:[{
          productIdentifier:product.identifier, purchaseDate:new Date().toISOString(), transactionIdentifier:"mock-only",
        }]}};
      },
    };`,
};

const code = `
  import {createRoot} from "react-dom/client";
  import {NativeSubscriptionScreen} from "@/components/billing/native-subscription-screen";
  import {storeOffersFromPlans,storeConsumableOffers} from "@/lib/billing/store-products";
  import {loadStoreIntent} from "@/lib/billing/pending-store";
  window.audit = {buy:0,history:0,status:0,refresh:0};
  window.pending = () => loadStoreIntent("owner");
  window.fetch = async (url, options) => {
    const {transactionId, productId} = JSON.parse(options.body);
    if(url!=="/api/payments/store-status" || transactionId!=="mock-only" || productId!=="ek_kredi_200") throw Error();
    window.audit.status++;
    return Response.json({state:"credits"});
  };
  const platform = navigator.userAgent.includes("(ios)") ? "ios" : "android";
  const offers = storeOffersFromPlans([{slug:"plus-aylik",price_try:59900,active:true}]);
  const consumables = storeConsumableOffers([{slug:"ek-kredi-200",price_try:19900,active:true}]);
  createRoot(document.body.appendChild(document.createElement("main"))).render(
    <NativeSubscriptionScreen platform={platform} offers={offers} consumables={consumables}
      billing={{live:true,apiKey:"local-mock"}} userId="owner" currentPlan="Sigma"
      returnTo="/deneme-sinavlari/prep-1/dugum/node-1?private=secret" />
  );
`;
const bundle = await build({
  stdin: {contents:code,loader:"tsx",resolveDir:process.cwd()},
  platform:"browser", alias:{"@":resolve("src")}, format:"iife", bundle:true, write:false, jsx:"automatic",
  loader:{".css":"empty"}, define:{"process.env.NODE_ENV":'"production"'},
  plugins:[{name:"only-fakes",setup(builder) {
    builder.onResolve({filter:/.*/}, args => Object.hasOwn(modules,args.path) ? {path:args.path,namespace:"fake"} : null);
    builder.onLoad({filter:/.*/,namespace:"fake"}, args => ({contents:modules[args.path],resolveDir:process.cwd()}));
  }}],
});
let external = 0;
async function launch(profile, platform) {
  const browser = await chromium.launchPersistentContext(profile, {
    executablePath:process.env.CHROMIUM_PATH,
    args:["--disable-background-networking","--disable-breakpad","--disable-crash-reporter","--host-resolver-rules=MAP * ~NOTFOUND"],
    userAgent:"CortexPlusApp/1 ("+platform+")", serviceWorkers:"block",
  });
  await browser.route("**/*", route => {
    if (route.request().url() === base) return route.fulfill({status:200,contentType:"text/html",body:"<!doctype html><title>QA</title>"});
    external++;
    return route.abort();
  });
  const page = browser.pages()[0] || await browser.newPage();
  await page.goto(base);
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const cdp = await browser.browser().newBrowserCDPSession();
  const pid = (await cdp.send("SystemInfo.getProcessInfo")).processInfo.find(proc => proc.type==="browser").id;
  return {page, browser, pid};
}

async function check(platform, pause) {
  const profile = mkdtempSync(join(tmpdir(),"cp-checkout-"));
  const first = await launch(profile,platform);
  let next;
  try {
    await first.page.locator('[data-product="ek_kredi_200"]').click({timeout:5000});
    await first.page.waitForFunction(() => window.audit.buy===1, null, {timeout:3000});
    const prior = await first.page.evaluate(() => window.pending());
    assert(prior.attemptId && prior.productId==="ek_kredi_200");
    assert.equal(prior.returnTo,"/deneme-sinavlari/prep-1/dugum/node-1");
    if (pause < 0) await first.browser.close();
    else {
      if (pause) await wait(pause);
      const args = readFileSync("/proc/"+first.pid+"/cmdline","utf8").split("\0");
      assert(args.includes("--user-data-dir="+profile));
      const closed = first.browser.waitForEvent("close",{timeout:12000});
      process.kill(first.pid,"SIGKILL");
      await closed;
      await wait(350);
    }
    next = await launch(profile, platform);
    assert.notEqual(first.pid,next.pid);
    const add = next.page.locator('[data-product="ek_kredi_200"]');
    await add.waitFor({timeout:6000});
    assert(!await add.isEnabled(), "Purchase available before recovery");
    const retry = next.page.getByRole("button",{name:"Tekrar kontrol et",exact:true});
    await retry.waitFor({timeout:6000});
    assert.deepEqual(await next.page.evaluate(() => window.pending()),prior);
    assert(!await add.isEnabled());
    await retry.click({timeout:3000});
    await next.page.waitForFunction(() => window.audit.refresh===1,null,{timeout:3000});
    assert.deepEqual(await next.page.evaluate(() => window.audit), {buy:0,history:1,status:1,refresh:1});
    assert.equal(await next.page.evaluate(() => window.pending()),null);
    console.log("PASS", platform, pause < 0 ? "clean" : "kill+"+pause, "recovered once, second purchase 0");
  } finally {
    await first.browser.close();
    await next?.browser.close();
    rmSync(profile,{recursive:true,force:true,maxRetries:3});
  }
}
for (let repeat=0; repeat<3; repeat++) {
  for (const platform of ["android","ios"]) for (const pause of [0,-1,2000]) await check(platform,pause);
}
assert.equal(external,0);
