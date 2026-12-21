import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {chromium,webkit} from "playwright";
import publisher from "../.github/scripts/activity-publish.cjs";
const path="assets/site-activity.json";
const base=process.env.ACTIVITY_BASE_SHA;
assert.match(base||"",/^[0-9a-f]{40}$/,"exact pull request base required");
assert.equal(execFileSync("git",["diff","--name-only",base,"HEAD"],{encoding:"utf8"}).trim(),path,"only public activity JSON may use this test");
const previous=JSON.parse(execFileSync("git",["show",base+":"+path],{encoding:"utf8"}));
const candidate=JSON.parse(readFileSync(path,"utf8"));
publisher.validateTransition(previous,candidate);
const origin="http://127.0.0.1:8765";
const format=n=>n.toLocaleString("ja-JP");
for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true});
 try{
  for(const width of [320,1440]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block"});
   // Never call external services, count actual pageviews, or submit production forms.
   await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||url.pathname.startsWith("/api/")||route.request().method()!=="GET")return route.abort();
    return route.continue();
   });
   const page=await context.newPage();
   const response=await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
   assert.ok(response?.ok());
   await page.waitForFunction(()=>document.documentElement.dataset.activityReady==="true");
   await page.locator("#listener-reach .reach-details summary").click();
   assert.equal(await page.locator("#social-views-youtube").innerText(),format(candidate.views.youtube.views));
   assert.equal(await page.locator("#social-views-tiktok").innerText(),format(candidate.views.tiktok.views));
   assert.equal(await page.locator("#social-views-total").innerText(),format(candidate.views.youtube.views+candidate.views.tiktok.views)+" 回");
   if(candidate.reach){
    const expected=["youtube","tiktok"].filter(k=>candidate.reach[k]).map(k=>format(candidate.reach[k].count)+"人");
    if(expected.length){
     await page.locator("#listener-reach .listener-reach-row").first().waitFor();
     assert.deepEqual(await page.locator("#listener-reach .listener-reach-count").allTextContents(),expected);
     assert.equal(await page.locator("#listener-reach img,#listener-reach svg").count(),0);
    }
   }
   const date=(await page.locator("#social-views-date").innerText());
   for(const source of ["youtube","tiktok"])assert.ok(date.includes(candidate.views[source].asOf.replace(/-/g,".")),"source date displayed");
   assert.equal(await page.locator("#footer-voice-received").innerText(),format(candidate.voice.received)+" 件");
   const ids=await page.locator("#news [data-youtube-id]").evaluateAll(nodes=>nodes.map(el=>el.dataset.youtubeId));
   for(const row of candidate.youtube)assert.equal(ids.filter(id=>id===row.id).length,1,"public video represented once: "+row.id);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1.5),"home no horizontal overflow");
   await page.goto(origin+"/voices/",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>document.documentElement.dataset.activityReady==="true");
   assert.equal(await page.locator("#voice-received-count").innerText(),String(candidate.voice.received));
   await context.close();
  }
 }finally{await browser.close()}
}
console.log("Verified activity JSON transition and actual site rendering passed");
