import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const base="http://127.0.0.1:8765";
const future={id:"FutureVid01",title:"生徒の言葉で、卒業の歌を。｜卒業記念創作合唱プロジェクト 2025年度《これから》",publishedAt:"2099-12-25T09:00:00Z"};
const released={...future,id:"PublicVid01",publishedAt:"2026-12-25T09:00:00Z"};
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
  for(const width of [320,390,1440]){
   const page=await browser.newPage({viewport:{width,height:900}});
   await page.addInitScript(()=>{Date.now=()=>Date.parse("2026-12-26T00:00:00Z")});
   await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   await page.route("**/assets/site-activity.json",r=>r.fulfill({json:{youtube:[future]}}));
   await page.goto(base+"/music-education/");
   const first=page.locator("#project-practice-2024 [data-context-video]");
   await first.locator(".context-video-action").filter({hasText:"サイト内で再生"}).waitFor();
   assert.equal(await page.locator(".context-video-player iframe").count(),0);
   assert.equal(await page.locator('[data-video-slot="practice2025"]').isVisible(),false);
   assert.equal(await first.locator(".context-video-links a").getAttribute("href"),"https://www.youtube.com/watch?v=iCm050TTERU");
   await first.locator(".context-video-open").click();
   assert.match(await first.locator("iframe").getAttribute("src"),/^https:\/\/www\.youtube-nocookie\.com\/embed\/iCm050TTERU\?/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await first.locator("button").click();assert.equal(await first.locator("iframe").count(),0);
   await page.unroute("**/assets/site-activity.json");await page.route("**/assets/site-activity.json",r=>r.fulfill({json:{youtube:[released]}}));
   await page.reload();
   await page.locator('[data-video-slot="practice2025"] .context-video-open').waitFor();
   assert.equal(await page.locator('[data-video-slot="practice2025"] [data-video-id]').getAttribute("data-video-id"),released.id);
   for(const [path,expected] of [["/works/ongaku-no-fuukei/anata-to/",2],["/works/ongaku-no-fuukei/korekara/",2],["/releases/2026-11-22/",4],["/special-thanks/ucnuc/",1]]){
    await page.goto(base+path);await page.locator("[data-context-video][data-ready]").first().waitFor();
    if(path.includes("korekara"))await page.locator('[data-video-slot="practice2025"] .context-video-open').waitFor();
    assert.equal(await page.locator("[data-context-video]").count(),expected,path);
    assert.equal(await page.locator(".context-video-player iframe").count(),0,path);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path);
   }
   await page.close();
  }
 }finally{await browser.close()}
}
console.log("Contextual video placement, no eager iframe, activation, closure and publication guards passed.");
