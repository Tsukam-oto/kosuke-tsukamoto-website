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
  for(const width of [320,390,1440]){
    const p=await browser.newPage({viewport:{width,height:900}});
    await p.route("**/*",route=>{const url=new URL(route.request().url());return url.origin===BASE && !url.pathname.startsWith("/api/") && route.request().method()==="GET"?route.continue():route.abort();});
    await p.route("**/assets/site-activity.json",route=>route.fulfill({json:{schema:1,reach:{youtube:{count:65,asOf:"2026-12-20"},tiktok:{count:63,asOf:"2026-12-20"}}}}));
    let posts=0;
    await p.route("https://formspree.io/f/xbgjraga",route=>{posts++;return route.fulfill({status:200,contentType:"application/json",body:"{}"});});
    await p.goto(BASE+"/",{waitUntil:"domcontentloaded"});
    const reach=p.locator("#listener-reach");
    await reach.locator(".listener-reach-row").first().waitFor();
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
    await p.close();
  }

 }finally{await browser.close();}
}
console.log("Reach typography and anonymous mock submission passed in Chromium and WebKit");
