import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
import {chromium,webkit} from "playwright";
const BASE="http://127.0.0.1:8765";
const output="test-results/first-single";
mkdirSync(output,{recursive:true});
for(const [engine,engineType] of [["chromium",chromium],["webkit",webkit]]){
 const browser=await engineType.launch({headless:true});
 try{
  // Confirm the new public reach rendering and isolated, mock-only quick feedback.
  for(const width of [320,375,390,430,768,1440]){
    const p=await browser.newPage({viewport:{width,height:900}});
    await p.route("**/*",route=>{const url=new URL(route.request().url());return url.origin===BASE && !url.pathname.startsWith("/api/") && route.request().method()==="GET"?route.continue():route.abort();});
    await p.route("**/assets/site-activity.json",route=>route.fulfill({json:{schema:1,watchTime:{youtube:{seconds:width===320?5*3600+15*60:width===375?26*3600:width===390?8*86400:367*86400,through:"2026-12-20"}},reach:{youtube:{count:65,asOf:"2026-12-20"},tiktok:{count:63,asOf:"2026-12-20"}}}}));
    await p.route("**/api/pageview",route=>route.request().method()==="GET"?route.fulfill({json:{count:4116}}):route.abort());
    let posts=0;
    await p.route("https://formspree.io/f/xbgjraga",route=>{posts++;return route.fulfill({status:200,contentType:"application/json",body:"{}"});});
    await p.goto(BASE+"/",{waitUntil:"domcontentloaded"});
    // Static CI server does not run Cloudflare HTMLRewriter; inject the same production script.
    await p.addScriptTag({url:BASE+"/assets/pageview.js"});
    const reach=p.locator("#listener-reach");
    await reach.locator(".listener-reach-row").first().waitFor();
    assert.equal(await p.locator("#featured-ep + #listener-reach").count(),1);
    assert.equal(await p.locator("#spotify-listen #listener-reach").count(),0);
    assert.equal(await p.locator(".home-listen-grid").evaluate(el=>getComputedStyle(el).alignItems),"start");
    const shown = width===320?"5時間 15分":width===375?"1日 2時間":width===390?"1週 1日":"1年 2日";
    assert.match(await reach.locator("[data-watch-time]").innerText(),new RegExp(shown));
    assert.equal(await reach.locator(".watch-source").count(),1,"missing TikTok duration stays absent");
    await p.waitForFunction(()=>document.querySelector("#page-view-count")?.textContent==="4,116");
    assert.equal(await reach.locator("#page-view-count").count(),1);
    assert.equal(await p.locator("footer #page-view-count").count(),0);
    assert.equal(await reach.locator(".reach-metrics").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length),width<=760?2:4);
    assert.equal(await reach.locator(".reach-details").evaluate(el=>el.open),false);
    await reach.locator(".reach-details summary").click();
    assert.equal(await reach.locator(".reach-details").evaluate(el=>el.open),true);
    assert.equal(await reach.locator("[data-reach-dates] small").count(),2);
    assert.match(await reach.locator("[data-watch-dates]").innerText(),/2026\.12\.20/);
    await reach.locator(".reach-details summary").click();

    assert.deepEqual(await reach.locator(".listener-reach-count").allTextContents(),["65人","63人"]);
    assert.equal(await reach.locator(".listener-reach-person, .listener-reach-people, img, svg").count(),0,"typography only");
    assert.equal(await reach.locator(".listener-reach-phrase").count(),1,"shared scale is not repeated");
    assert.equal(await reach.locator(".listener-reach-phrase").first().textContent(),"教室ひとつ分を越えて。");
    const form=p.locator("#home-quick-voice");
    assert.equal(await form.locator('[name="publication"]').inputValue(),"掲載しない");
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1.5),"reach page no overflow");
    if(width===390){
      await form.locator("textarea").fill("試験");
      await form.locator('button[type="submit"]').click();
      await form.locator('[data-state="success"]').waitFor();
      assert.equal(posts,1,"mock only");
      assert.equal(await form.locator('button[type="submit"]').isDisabled(),true);
    }
    await reach.screenshot({path:output+"/"+engine+"-listener-reach-"+width+".png",animations:"disabled"});
    if ([390,768,1440].includes(width)) await p.screenshot({path:output+"/"+engine+"-home-full-"+width+".png",fullPage:true,animations:"disabled"});
    await p.close();
  }

 }finally{await browser.close();}
}
console.log("Reach typography and anonymous mock submission passed in Chromium and WebKit");
