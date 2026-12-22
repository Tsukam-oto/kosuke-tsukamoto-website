import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
const base="http://127.0.0.1:8765";
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
  for(const width of [320,390,1440]){
   const page=await browser.newPage({viewport:{width,height:900}});
   await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   await page.goto(base+"/works/");
   await page.locator("#work-search").waitFor();
   assert.equal(await page.locator("h1").innerText(),"作品一覧");
   assert.equal(await page.locator('#work-list .fact a[href="/works/fanfare-sora/"]').count(),1);
   assert.equal(await page.locator('#work-list .fact a[href="/works/clarinet-piano-fukei/"]').count(),1);
   assert.equal(await page.locator("#work-list .work-duration").count(),22);
   await page.locator("#work-search").fill("あなたと");
   assert.equal(await page.locator("#work-list .fact:visible").count(),1);
   await page.locator("#work-search").fill("");
   await page.locator("#genre-filter").selectOption("CHORAL");
   assert.equal(await page.locator("#work-list .fact:visible").count(),10);
   await page.locator("#view-timeline").click();
   assert.equal(await page.locator("#timeline .fact:visible").count(),10);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.goto(base+"/lyric-clips/");
   await page.locator("#video-category").waitFor();
   assert.equal(await page.locator("h1").innerText(),"映像一覧");
   assert.ok(await page.locator("#clip-list .clip").count()>=9);
   assert.equal(await page.locator("#other-video-list [data-video-id='zLlpkOeISsE']").count(),0);
   assert.equal(await page.locator("#other-video-list [data-video-id='J3HpMBqQKaY']").count(),0);
   await page.locator("#video-category").selectOption("education");
   assert.equal(await page.locator("#short-video-section").isVisible(),false);
   const practice=page.locator("#other-video-list [data-video-id='iCm050TTERU']");
   assert.ok(await practice.isVisible());assert.equal(await page.locator(".context-video-player iframe").count(),0);
   await practice.locator(".context-video-open").click();
   assert.equal(await practice.locator("iframe").count(),1);
   await page.locator("#video-category").selectOption("clip");
   assert.equal(await page.locator(".context-video-player iframe").count(),0);
   assert.ok(await page.locator("#short-video-section").isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.goto(base+"/works/ongaku-no-fuukei/anata-to/");
   assert.equal(await page.locator('#related-work-title').innerText(),"関連作品");
   assert.equal(await page.locator('section[aria-labelledby="related-work-title"] a[href="/works/ongaku-no-fuukei/korekara/"]').count(),1);
   assert.equal(await page.locator("audio#listen source").count(),1);
   await page.close();
  }
 }finally{await browser.close()}
}
console.log("Works and video archive tests passed.");
