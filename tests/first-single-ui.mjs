// First Single — local browser regression tests (runs only against a local HTTP server).
// node tests/first-single-ui.mjs
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";

const BASE = process.env.UI_BASE_URL || "http://127.0.0.1:8765";
const output = "test-results/first-single";
await mkdir(output, { recursive: true });
const log = (name, detail="") => console.log("PASS "+name+(detail?" : "+detail:""));

async function checkColumn(page, engine, width) {
  const coords = await page.locator(".release-words .secret-char").evaluateAll(els =>
    els.map(el=>({x:el.getBoundingClientRect().left,y:el.getBoundingClientRect().top,text:el.textContent.trim()})));
  assert.equal(coords.length,8, "exactly eight selectable letters");
  assert.equal(coords.map(o=>o.text).join(""),"けっこんしました");
  const spread = Math.max(...coords.map(o=>o.x)) - Math.min(...coords.map(o=>o.x));
  assert.ok(spread <= 1.25, engine+" at "+width+": column drift "+spread.toFixed(2)+"px");
  if(width<=700){
    assert.equal(await page.locator(".release-words").evaluate(el=>el.classList.contains("secret-active")),false,"the eight character column is formed in untouched normal text");
    const steps=coords.slice(1).map((o,i)=>o.y-coords[i].y);
    const variance=Math.max(...steps)-Math.min(...steps);
    assert.ok(variance<=2.0,engine+" "+width+"px: uneven original-state vertical rhythm "+variance.toFixed(2)+"px");
    const layout=await page.locator(".release-words").evaluate(el=>getComputedStyle(el).gridAutoRows);
    assert.equal(layout,"1fr",engine+" untouched prose must use equal-height grid tracks");
    assert.ok(await page.locator(".release-words .note-line").first().evaluate(el=>el.textContent.includes("大切に思っていても")),"long prose is fully present in untouched state");
  }
  const viewport = await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  assert.ok(viewport.scroll<=viewport.client+1.5,engine+" at "+width+": horizontal overflow");
  log(engine+" "+width+"px", "column drift "+spread.toFixed(2)+"px; no overflow");
}

async function checkWrappedTailSlots(browser,engine){
 for(const width of [240,320,375,430]){
  const page=await browser.newPage({viewport:{width,height:820},reducedMotion:"reduce"});
  await page.goto(BASE+"/releases/2026-11-22/#for-this-release",{waitUntil:"domcontentloaded"});
  await page.evaluate(async()=>{await document.fonts.ready;});
  await page.waitForFunction(()=>document.querySelectorAll(".release-words .note-line.has-tail-skip").length>0);
  const measurements=await page.evaluate(()=>{
   const noteLines=[...document.querySelectorAll(".release-words .note-line")];
   const original=["私には音楽を届けたい人がいます。どれだけ大切に思っていても、","会える時間はあっという間に過ぎていきます。","離れていても、この曲を聴いてもらえたら嬉しいです。","これまでたくさんの人との出会いと別れがありました。","思い出を大切にしていても、少しずつ忘れてしまうかもしれません。それでも、","音楽が私たちのまいにちに彩りを、あたたかさを与えてくれると信じます。","今いる場所が少しずつ変わっても、音楽を続けていきます。あなたには、","どこにいても、ただ元気でいてほしいと思います。"];
   const rows=[];
   noteLines.forEach((line,i)=>{
    if(line.textContent!==original[i])throw Error("A sentence changed at "+i+": "+line.textContent);
    const mark=line.querySelector(".secret-char").getBoundingClientRect();
    for(const slot of line.querySelectorAll(".tail-continuation")){
     const left=slot.querySelector(".tail-before").getBoundingClientRect();
     const gap=slot.querySelector(".tail-hole").getBoundingClientRect();
     const right=slot.querySelector(".tail-after").getBoundingClientRect();
     rows.push({markX:mark.left,gapX:gap.left,gapWidth:gap.width,leftX:left.left,lineX:line.getBoundingClientRect().left,rightX:right.left,gapRight:gap.right});
    }
   });
   return {rows,scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth};
  });
  assert.ok(measurements.rows.length>0,engine+" at "+width+" at least one sentence should wrap");
  for(const row of measurements.rows){
    assert.ok(Math.abs(row.markX-row.gapX)<=1.5,engine+" wrapped line must reserve the hidden character's exact column");
    assert.ok(Math.abs(row.leftX-row.lineX)<=1.5,engine+" continuation must still use the seven readable cells before the hidden slot");
    assert.ok(row.rightX>=row.gapRight-1.5,engine+" continuation text resumes after the blank eighth cell");
  }
  assert.ok(measurements.scrollWidth<=measurements.clientWidth+1.5,engine+" at "+width+" no sideways overflow from reserved slots");
  if(width===375)await page.locator("#for-this-release").screenshot({path:output+"/"+engine+"-reserved-eighth-slot-375.png",animations:"disabled"});
  await page.locator(".secret-char").nth(2).click();
  assert.equal(await page.locator(".release-words .tail-continuation").count(),0,"tapped secret restores original markup before showing animation");
  await page.locator("#secret-clear").click();
  await page.waitForFunction(()=>document.querySelectorAll(".release-words .tail-continuation").length>0);
  await page.close();
  log(engine+" "+width+"px wrap","continued prose skips exactly the eighth column and remains readable");
 }
}

async function checkLandscapeStatement(browser,engine){
  for(const [width,height] of [[667,375],[844,390],[956,440]]){
    const page=await browser.newPage({viewport:{width,height},reducedMotion:"reduce"});
    await page.goto(BASE+"/releases/2026-11-22/#for-this-release",{waitUntil:"domcontentloaded"});
    const lines=page.locator(".release-words .note-line");
    await lines.first().waitFor();
    const textBefore=await lines.allTextContents();
    assert.equal(textBefore.length,8,"all eight original lines remain visible in landscape");
    const measurements=await page.evaluate(()=>{
      const block=document.querySelector("#for-this-release");
      const words=document.querySelector(".release-words");
      const chars=[...words.querySelectorAll(".secret-char")].map(el=>({x:el.getBoundingClientRect().x,y:el.getBoundingClientRect().y}));
      return {font:parseFloat(getComputedStyle(words).fontSize),layout:getComputedStyle(words).gridAutoRows,
        blockHeight:block.getBoundingClientRect().height,
        scrollWidth:document.documentElement.scrollWidth,viewportWidth:document.documentElement.clientWidth,
        xDrift:Math.max(...chars.map(x=>x.x))-Math.min(...chars.map(x=>x.x)),
        steps:chars.slice(1).map((p,i)=>p.y-chars[i].y)};
    });
    assert.ok(measurements.font>=14&&measurements.font<=16.1,engine+" horizontal phone text must remain readable without desktop scaling "+width+"x"+height);
    assert.equal(measurements.layout,"1fr",engine+" horizontally rotated phone still aligns its eight natural text lines");
    assert.ok(measurements.xDrift<=1.25,engine+" landscape secret text column remains straight");
    assert.ok(Math.max(...measurements.steps)-Math.min(...measurements.steps)<=2,engine+" landscape line rhythm must remain even");
    assert.ok(measurements.scrollWidth<=measurements.viewportWidth+1.5,engine+" landscape document must not scroll sideways");
    if(width>=844)assert.ok(measurements.blockHeight<=height,engine+" landscape statement should fit a short viewport: "+measurements.blockHeight);
    if(width===844)await page.locator("#for-this-release").screenshot({path:output+"/"+engine+"-landscape-before-844.png",animations:"disabled"});
    await page.locator(".release-words .secret-char").nth(2).click();
    assert.equal(await page.locator(".release-words").evaluate(el=>el.classList.contains("secret-active")),true);
    const activated=await page.locator(".release-words .secret-char").evaluateAll(els=>els.map(el=>({x:el.getBoundingClientRect().x,y:el.getBoundingClientRect().y})));
    assert.ok(Math.max(...activated.map(a=>a.x))-Math.min(...activated.map(a=>a.x))<=1.25,engine+" touched landscape characters form a straight column");
    assert.ok(activated[7].y-activated[0].y<=250,engine+" touched eight-letter reveal remains compact in landscape");
    assert.deepEqual(await lines.allTextContents(),textBefore,"landscape touch does not mutate original prose");
    if(width===844)await page.locator("#for-this-release").screenshot({path:output+"/"+engine+"-landscape-revealed-844.png",animations:"disabled"});
    await page.locator("#secret-clear").click();
    assert.equal(await page.locator(".release-words").evaluate(el=>el.classList.contains("secret-active")),false);
    assert.deepEqual(await lines.allTextContents(),textBefore,"landscape clear restores the original full text");
    await page.close();
    log(engine+" landscape "+width+"x"+height,"legible original text, aligned eight letters, touch/share behavior preserved");
  }
}

async function exerciseShare(page,engine) {
  const sourceLines=await page.locator(".release-words .note-line").allTextContents();
  assert.equal(sourceLines.length,8,"the original editorial note remains eight complete lines");
  await page.locator(".secret-char").nth(2).click();
  assert.equal(await page.locator(".release-words").evaluate(el=>el.classList.contains("secret-active")),true);
  await page.waitForTimeout(1300);
  const column=await page.locator(".release-words .secret-char").evaluateAll(els=>els.map(el=>({x:el.getBoundingClientRect().left,y:el.getBoundingClientRect().top,height:el.getBoundingClientRect().height,letter:el.textContent.trim()})));
  assert.equal(column.map(ch=>ch.letter).join(""),"けっこんしました","the original eight buttons still spell the exact secret");
  assert.ok(Math.max(...column.map(ch=>ch.x))-Math.min(...column.map(ch=>ch.x))<=1.25,"touch reveal has a straight vertical character column");
  assert.ok(column.every((ch,i)=>i===0||(ch.y-column[i-1].y>=30&&ch.y-column[i-1].y<=48)),"mobile reveal has compact, regularly spaced rows");
  assert.ok(column[7].y-column[0].y<=350,"all eight touched characters fit in one mobile viewport");
  assert.deepEqual(await page.locator(".release-words .note-line").allTextContents(),sourceLines,"all original text stays unchanged after reveal");
  assert.equal(await page.locator(".release-words .note-line .tail").first().evaluate(el=>getComputedStyle(el).textOverflow),"ellipsis","long prose is visually clipped, not deleted, during reveal");
  await page.locator("#for-this-release").screenshot({path:output+"/"+engine+"-revealed-words.png",animations:"disabled"});
  await page.locator("#secret-open").waitFor({state:"visible"});
  await page.locator("#secret-open").click();
  assert.equal(await page.locator("#release-share-modal").isVisible(),true);
  const assertImage = async (layout,dimensions)=>{
    const img = page.locator("#release-generated-image");
    const oldSrc = await img.getAttribute("src");
    await page.locator('[data-image-layout="'+layout+'"]').click();
    await img.waitFor({state:"visible"});
    await page.waitForFunction(prev=>{const i=document.getElementById("release-generated-image");return i.getAttribute("src")!==prev&&i.complete&&i.naturalWidth>0;},oldSrc);
    const actual = await img.evaluate(i=>[i.naturalWidth,i.naturalHeight]);
    assert.deepEqual(actual,dimensions,engine+" "+layout+" image size");
    const href = await page.locator("#release-download").getAttribute("href");
    assert.ok(href.startsWith("blob:"),"download should contain PNG");
    const [download]=await Promise.all([
      page.waitForEvent("download"),
      page.locator("#release-download").click()
    ]);
    await download.saveAs(output+"/"+engine+"-"+layout+"-export.png");
    log(engine+" "+layout+" PNG",actual.join("×")+"; download verified");
  };
  await assertImage("feed",[1080,1350]);
  await assertImage("story",[1080,1920]);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#release-share-modal").isVisible(),false);
  await page.locator("#secret-clear").click();
  assert.equal(await page.locator(".release-words").evaluate(el=>el.classList.contains("secret-active")),false);
  assert.deepEqual(await page.locator(".release-words .note-line").allTextContents(),sourceLines,"clearing restores original prose");
  assert.notEqual(await page.locator(".release-words .note-line .tail").first().evaluate(el=>getComputedStyle(el).textOverflow),"ellipsis","full lines are readable again after clear");
  log(engine+" reveal/share/escape/clear");
}

async function checkTeaser(browser,engine){
 const url=BASE+"/releases/2026-11-22/";
 const fixture={
   youtubeChannelUrl:"https://www.youtube.com/channel/UC3mLzMQottVyAoX3goOAouA",
   teasers:[{id:"intro",title:"《これからも》 INTRO",youtubeUrl:"https://www.youtube.com/watch?v=AbC_123xYz0",audioUrl:null},
     {id:"chorus",title:"《これからも》 CHORUS",youtubeUrl:null,audioUrl:null}]
 };
 {
  const page=await browser.newPage({viewport:{width:375,height:840}});
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.locator("#teaser").waitFor({state:"visible"});
  assert.equal(await page.locator("#hero-teaser-link").isVisible(),true,"actual published Shorts teaser is linked");
  assert.equal(await page.locator(".release-teaser-item").count(),1,"exactly one verified teaser is published");
  assert.equal(await page.locator(".release-teaser-item h3").innerText(),"1st EP TEASER");
  assert.equal(await page.locator(".release-teaser-item a").first().getAttribute("href"),"https://youtube.com/shorts/9sHQVSQfBnc");
  assert.equal(await page.locator(".release-youtube-channel").isVisible(),true,"YouTube channel link always visible");
  assert.equal(await page.locator(".hero ~ #for-this-release").count(),1,"release essay remains after hero");
  assert.ok(await page.locator('a[href="#for-this-release"]').count()>0,"release essay retains direct access");
  await page.close();
  log(engine+" published Shorts teaser","YouTube short 9sHQVSQfBnc is linked, no placeholder videos");
 }
 {
  const page=await browser.newPage({viewport:{width:375,height:840}});
  await page.route("**/assets/releases/first-single-media.json",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(fixture)}));
  await page.route("**/www.youtube-nocookie.com/**",route=>route.abort());
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.locator("#teaser").waitFor({state:"visible"});
  assert.equal(await page.locator("#hero-teaser-link").isVisible(),true);
  assert.equal(await page.locator(".release-teaser-item").count(),1,"only released teaser should appear");
  assert.equal(await page.locator(".release-teaser-item a").first().getAttribute("href"),fixture.teasers[0].youtubeUrl);
  await page.locator(".release-teaser-player button").first().click();
  assert.ok((await page.locator(".release-teaser-player iframe").getAttribute("src")).includes("AbC_123xYz0"));
  await page.close();
  log(engine+" teaser published","direct watch URL + lazy playback + no pending chorus");
 }
 {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route("**/assets/releases/first-single-media.json",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({teasers:[{id:"intro",title:"《これからも》 INTRO",youtubeUrl:null,audioUrl:"/assets/releases/teaser.mp3"}]})}));
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.locator("#teaser").waitFor({state:"visible"});
  assert.equal(await page.locator(".release-teaser-player audio").count(),1);
  assert.equal(await page.locator(".release-teaser-player iframe").count(),0);
  await page.close();
  log(engine+" audio teaser","HTML audio control is offered for a valid configured audio file");
 }
 {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route("**/assets/releases/first-single-media.json",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(fixture)}));
  await page.goto(BASE+"/releases/",{waitUntil:"domcontentloaded"});
  await page.locator("#releases-teaser-link").waitFor({state:"visible"});
  assert.deepEqual((await page.locator("main .release-secondary-link").evaluateAll(nodes=>nodes.map(a=>a.getAttribute("href")))).sort(),["/releases/2026-11-22/#teaser","/releases/2026-11-22/#listener-poll-title","/lyric-clips/","https://www.youtube.com/channel/UC3mLzMQottVyAoX3goOAouA","https://www.tiktok.com/@tsukam.oto.kos"].sort(),"five verified catalog secondary destinations during suspension");
   assert.equal(await page.locator('.release-secondary-link[href="/lyric-clips/"]').count(),1,"Lyric Clips archive stays linked from releases");
  assert.equal(await page.locator('.release-secondary-link[href="https://www.tiktok.com/@tsukam.oto.kos"]').count(),1,"official TikTok destination remains available");
  assert.equal(await page.locator('.release-secondary-link[href="https://www.youtube.com/channel/UC3mLzMQottVyAoX3goOAouA"]').count(),1,"official YouTube destination remains available");
  await page.close();
  log(engine+" releases listing","teaser and channel paths visible");
 }
 {
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
  const page=await context.newPage();
  await page.route("**/assets/releases/first-single-media.json",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(fixture)}));
  await page.addInitScript(()=>{
   const NativeDate=Date;
   class FixedDate extends NativeDate{
     constructor(...args){super(...(args.length?args:["2026-11-22T12:00:00+09:00"]));}
     static now(){return new NativeDate("2026-11-22T12:00:00+09:00").valueOf();}
   }
   globalThis.Date=FixedDate;
  });
  await page.goto(BASE+"/",{waitUntil:"domcontentloaded"});
  await page.locator("#first-single-popup-teaser").waitFor({state:"visible"});
  assert.equal(await page.locator("#first-single-popup-teaser").getAttribute("href"),fixture.teasers[0].youtubeUrl);
  await context.close();
  log(engine+" popup teaser","release-day direct teaser CTA");
 }
 {
  // A YouTube channel URL is not a playable video; it must not activate a teaser CTA.
  const bad={teasers:[{id:"intro",title:"《これからも》 INTRO",youtubeUrl:"https://www.youtube.com/",audioUrl:null}]};
  for(const [path,selector] of [
    ["/releases/2026-11-22/","#hero-teaser-link"],
    ["/releases/","#releases-teaser-link"]
  ]){
    const page=await browser.newPage({viewport:{width:375,height:844}});
    await page.route("**/assets/releases/first-single-media.json",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(bad)}));
    await page.goto(BASE+path,{waitUntil:"networkidle"});
    assert.equal(await page.locator(selector).isVisible(),false,engine+" invalid video URL must not show "+selector);
    await page.close();
  }
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
  const page=await context.newPage();
  await page.route("**/assets/releases/first-single-media.json",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(bad)}));
  await page.addInitScript(()=>{
    const NativeDate=Date;class FixedDate extends NativeDate{
      constructor(...args){super(...(args.length?args:["2026-11-22T12:00:00+09:00"]));}
      static now(){return new NativeDate("2026-11-22T12:00:00+09:00").valueOf();}
    }globalThis.Date=FixedDate;
  });
  await page.goto(BASE+"/",{waitUntil:"networkidle"});
  assert.equal(await page.locator("#first-single-popup-teaser").isVisible(),false,"invalid popup teaser URL must remain hidden");
  await context.close();
  log(engine+" invalid teaser URLs","no false playable links on release, catalog, or homepage");
 }
 {
  // The local audio file must remain usable when a video URL is invalid.
  const fixture={teasers:[{id:"intro",title:"《これからも》 INTRO",youtubeUrl:"https://www.youtube.com/",audioUrl:"/assets/releases/teaser.mp3"}]};
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route("**/assets/releases/first-single-media.json",route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(fixture)}));
  await page.goto(BASE+"/releases/",{waitUntil:"networkidle"});
  assert.equal(await page.locator("#releases-teaser-link").isVisible(),true,"valid audio must activate catalog teaser CTA");
  await page.close();
  log(engine+" teaser audio fallback","valid audio survives invalid video URL");
 }
}

async function checkEPFeedback(browser,engine){
 for(const width of [320,375,768,1440]){
  const page=await browser.newPage({viewport:{width,height:860},reducedMotion:"reduce"});
  await page.goto(BASE+"/releases/2026-11-22/",{waitUntil:"domcontentloaded"});
  const form=page.locator("#ep-feedback-form");
  assert.equal(await form.count(),1,engine+" one dedicated EP feedback form");
  assert.equal(await form.getAttribute("method"),"POST");
  assert.equal(await form.getAttribute("action"),"https://formspree.io/f/xbgjraga");
  assert.equal(await page.locator('.release-hero-actions .release-feedback-link[href="#ep-message"]').count(),1,"EP hero links directly to feedback");
  assert.equal(await page.locator('#listen .release-feedback-link[href="#ep-message"]').count(),1,"EP listening section also links directly to feedback");
  assert.equal(await form.locator('input[name="email"]').count(),0,"no contact info required from commenters");
  assert.equal(await form.locator('textarea[name="voice"]').getAttribute("required"),"","EP feedback text required");
  assert.equal(await form.locator('input[name="publication"]:checked').getAttribute("value"),"掲載しない","default to no public sharing");
  assert.equal(await form.evaluate(el=>el.checkValidity()),false,"cannot submit blank comment");
  const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);
  assert.ok(dims[0]<=dims[1]+1.5,engine+" EP form mobile overflow at "+width);
  await page.close();
 }
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});
 await page.goto(BASE+"/releases/2026-11-22/",{waitUntil:"domcontentloaded"});
 await page.locator("#ep-feedback-message").fill("ティザーを見ました。配信が楽しみです。");
 await page.locator("#ep-feedback-form details summary").click();
 await page.locator("#ep-feedback-track").selectOption({label:"これから"});
 await page.locator("#ep-feedback-name").fill("音楽ファン");
 await page.locator('#ep-feedback-form input[name="publication"][value="匿名で掲載してよい"]').check();
 assert.equal(await page.locator("#ep-feedback-form").evaluate(el=>el.checkValidity()),true);

 let posts=[];
 await page.route("https://formspree.io/f/xbgjraga",async route=>{
  posts.push(route.request().postData()||"");
  await route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:'{"ok":true}'});
 });
 await page.locator("#ep-feedback-form button[type=submit]").click();
 await page.locator("#ep-feedback-status[data-state=success]").waitFor();
 assert.equal(posts.length,1,"EP feedback submitted exactly once");
 for(const value of ["first-ep-2026-11-22","1st EP / 感想・メッセージ","あなたと、これから、これからも","ティザーを見ました。配信が楽しみです。","これから","音楽ファン","匿名で掲載してよい"]){
  assert.ok(posts[0].includes(value),"EP FormData contains "+value);
 }
 assert.equal(await page.locator("#ep-feedback-form button[type=submit]").isDisabled(),true,"sent form locked to prevent duplicates");
 assert.ok(page.url().includes("/releases/2026-11-22/"),"success confirmation stays on EP site");
 await page.close();
 log(engine+" EP message intake","4 widths; anonymous option; private by default; intercepted Formspree POST");
}


async function checkFeedbackHandling(browser,engine){
 const cases=[
  {url:"/releases/2026-11-22/",selector:"#ep-feedback-form",text:"#ep-feedback-message",status:"#ep-feedback-status",tag:"first-ep-2026-11-22"},
  {url:"/voice-box/",selector:"#voice-form",text:"#voice-message",status:"#voice-feedback-status",tag:"voice-box"},
  {url:"/contact/",selector:".contact-form",text:"#contact-message",status:"#contact-feedback-status",tag:"website-contact"}
 ];
 for(const item of cases){
  const page=await browser.newPage({viewport:{width:375,height:844}});
  await page.goto(BASE+item.url,{waitUntil:"domcontentloaded"});
  const form=page.locator(item.selector);
  assert.equal(await form.getAttribute("data-ajax-feedback"),"","shared handler is installed");
  assert.equal(await page.locator(item.status).getAttribute("role"),"status","accessible submission status");
  if(item.selector==="#voice-form"){
   await form.locator("details.voice-optional summary").click();
   await page.locator("#voice-theme").selectOption({label:"作品の感想"});
   assert.equal(await form.locator('input[name="publication"]:checked').getAttribute("value"),"掲載しない","privacy by default");
  }
  if(item.selector===".contact-form"){
   await page.locator("#contact-name").fill("テスト依頼者");
   await page.locator("#contact-email").fill("test@example.com");
   await page.locator("#contact-category").selectOption({label:"作曲"});
  }
  await page.locator(item.text).fill("フォームの入力保持・送信テストです");
  let requests=0,mode="server",payload="";
  await page.route("https://formspree.io/f/xbgjraga",async route=>{
    requests++;
    payload=route.request().postData()||"";
    if(mode==="network")return route.abort("internetdisconnected");
    return route.fulfill({status:mode==="success"?200:503,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:'{"ok":true}'});
  });
  await form.locator('button[type="submit"]').click();
  await page.locator(item.status+'[data-state="error"]').waitFor();
  assert.ok(await form.locator('button[type="submit"]').isEnabled(),"retry permitted after server error");
  assert.equal(await page.locator(item.text).inputValue(),"フォームの入力保持・送信テストです");
  assert.ok(payload.includes(item.tag),engine+" category is attached to "+item.selector);
  mode="network";
  await form.locator('button[type="submit"]').click();
  await page.locator(item.status+'[data-state="uncertain"]').waitFor();
  assert.equal(await page.locator(item.text).inputValue(),"フォームの入力保持・送信テストです");
  assert.ok((await page.locator(item.status).innerText()).includes("重複"),"uncertain responses discourage resends");
  mode="success";
  await form.locator('button[type="submit"]').click();
  await page.locator(item.status+'[data-state="success"]').waitFor();
  assert.equal(requests,3,"three intercepted test submissions; none reaches Formspree");
  assert.equal(await form.locator('button[type="submit"]').isDisabled(),true,"sent form stays locked");
  assert.equal(await page.locator(item.text).inputValue(),"フォームの入力保持・送信テストです");
  await page.close();
 }
 log(engine+" Formspree controls","EP, VOICE BOX and contact: success, errors, uncertainty, privacy");
}

async function checkArtworkContest(browser,engine){
 const widths=[240,320,375,768,1440];
 for(const width of widths){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  await page.goto(BASE+"/releases/artwork-project/",{waitUntil:"domcontentloaded"});
  assert.equal(await page.locator("h1").innerText(),"ジャケットを\n募集します。");
  assert.equal(await page.locator(".track-card").count(),2);
  assert.equal(await page.locator(".track-card .track-links a").count(),4);
  assert.equal(await page.locator("form#artwork-entry-form").getAttribute("method"),"POST");
  assert.equal(await page.locator("form#artwork-entry-form").getAttribute("action"),"https://formspree.io/f/xbgjraga");
  assert.equal(await page.locator('input[name="artwork_url"]').count(),0,"no image URL request at initial contact");
  assert.equal(await page.locator('input[type="file"]').count(),0,"no artwork file request");
  assert.equal(await page.locator("#graduation-consent").count(),1);
  assert.equal(await page.locator("#unpaid-confirm").count(),0,"no compulsory unpaid agreement");
  assert.ok((await page.locator("main").innerText()).includes("制作を始める前に金額と条件を決めます"));
  assert.ok(!(await page.locator("main").innerText()).includes("無償でのご協力"));
  assert.ok((await page.locator("main").innerText()).includes("中学校を卒業された方"));
  const bounds=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);
  assert.ok(bounds[0]<=bounds[1]+1.5,engine+" contest horizontal overflow "+width);
  assert.equal(await page.locator("#artwork-entry-form").evaluate(form=>form.checkValidity()),false,"empty message must fail");
  assert.equal(await page.locator("#artwork-message").getAttribute("required"),null,"interest form does not demand an elaborate proposal");
 assert.equal(await page.locator("#data-consent").count(),1,"data-handling disclosure must be accepted");
  assert.ok((await page.locator("#data-policy").innerText()).includes("Formspree"));
  assert.ok((await page.locator("#data-policy").innerText()).includes("削除"));
  if(width===375)await page.screenshot({path:output+"/"+engine+"-artwork-contest-375.png",fullPage:true,animations:"disabled"});
  await page.close();
 }
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});
 await page.goto(BASE+"/releases/artwork-project/",{waitUntil:"domcontentloaded"});
 await page.locator("#artist-name").fill("Test Artist");
 await page.locator("#artist-email").fill("sample@example.com");
 await page.locator("#artwork-song").selectOption("両方");
 await page.locator("#artwork-message").fill("二曲のジャケットを描いてみたいです。ご連絡ください。");
 await page.locator("#graduation-consent").check();
 await page.locator("#data-consent").check();
 await page.locator("#artwork-message").fill("");
 assert.equal(await page.locator("#artwork-entry-form").evaluate(form=>form.checkValidity()),true,"artwork interest can be submitted without a full proposal");
 await page.locator("#artwork-message").fill("二曲のジャケットを描いてみたいです。ご連絡ください。");
 assert.equal(await page.locator("#artwork-entry-form").evaluate(form=>form.checkValidity()),true,"interest message valid after privacy and graduation checks");
 assert.equal(await page.locator("#artwork-entry-form").evaluate(form=>form.checkValidity()),true,"valid interest message");

 let posts=[];
 await page.route("https://formspree.io/f/xbgjraga",async route=>{
  posts.push(route.request().postData()||"");
  await route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:'{"ok":true}'});
 });
 await page.locator("#artwork-entry-form button[type=submit]").click();
 await page.locator("#artwork-form-status[data-state=success]").waitFor();
 assert.equal(posts.length,1,"artwork interest is submitted once");
 for(const value of ["first-single-artwork-interest-2026","ARTWORK PROJECT｜制作希望メッセージ","Test Artist","sample@example.com","両方","二曲のジャケットを描いてみたいです。ご連絡ください。"]){
  assert.ok(posts[0].includes(value),"artwork FormData contains "+value);
 }
 assert.equal(posts[0].includes("unpaid_project_confirmed"),false);
 assert.equal(posts[0].includes("artwork_url"),false);
 assert.equal(await page.locator("#artwork-entry-form button[type=submit]").isDisabled(),true,"sent artwork interest cannot be duplicated");
 assert.ok(page.url().includes("/releases/artwork-project/"),"artwork confirmation remains in-page");
 await page.close();
 const listing=await browser.newPage({viewport:{width:390,height:844}});
 await listing.goto(BASE+"/releases/",{waitUntil:"domcontentloaded"});
 assert.equal(await listing.locator('a[href="/releases/artwork-project/"]').count(),1,"catalog interest link");
 await listing.close();
 log(engine+" artwork interests","5 widths; graduate-only interest message; intercepted POST; catalog link");
}

async function checkCoverWhenAvailable(browser,engine){
 // The real album cover is supplied later. Mock a valid image at the exact planned path.
 const artwork=await readFile("assets/share-works.png");
 for(const item of [
  {path:"/releases/",img:"#releases-artwork",pending:"#releases-cover-pending"},
  {path:"/releases/2026-11-22/",img:"#release-cover-image",pending:"#release-cover-pending"}
 ]){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route("**/assets/releases/first-single-2026-cover.webp",route=>route.fulfill({status:200,contentType:"image/png",body:artwork}));
  await page.goto(BASE+item.path,{waitUntil:"networkidle"});
  await page.locator(item.img).waitFor({state:"visible"});
  assert.equal(await page.locator(item.pending).isVisible(),false,"placeholder must disappear when artwork loads");
  assert.ok(await page.locator(item.img).evaluate(el=>el.naturalWidth>0),"real image dimensions loaded");
  if(item.path.includes("2026-11-22"))assert.equal(await page.locator("#release-cover-label").innerText(),"JACKET ARTWORK");
  await page.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
 const page=await context.newPage();
 await page.route("**/assets/releases/first-single-2026-cover.webp",route=>route.fulfill({status:200,contentType:"image/png",body:artwork}));
 await page.addInitScript(()=>{
  const NativeDate=Date;class FixedDate extends NativeDate{
   constructor(...args){super(...(args.length?args:["2026-11-22T12:00:00+09:00"]));}
   static now(){return new NativeDate("2026-11-22T12:00:00+09:00").valueOf();}
  }globalThis.Date=FixedDate;
 });
 await page.goto(BASE+"/",{waitUntil:"networkidle"});
 await page.locator("#first-single-announcement-cover").waitFor({state:"visible"});
 assert.equal(await page.locator("#first-single-announcement-placeholder").isVisible(),false);
 assert.ok(await page.locator("#first-single-announcement-cover").evaluate(el=>el.naturalWidth>0));
 assert.equal(await page.locator(".release-announcement-art-note").isVisible(),true,"artwork note should accompany a loaded cover");
 await context.close();
 log(engine+" album artwork replacement","all three release surfaces display the image and hide placeholders");
}

async function checkUcnucThanks(browser,engine){
 for(const width of [320,375,768,1440]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  await page.goto(BASE+"/special-thanks/ucnuc/",{waitUntil:"domcontentloaded"});
  assert.equal(await page.locator("h1").innerText(),"UCNUC");
  assert.ok((await page.locator("main").innerText()).includes("marty / ヤスタケ"));
  assert.equal(await page.locator('a[href="https://www.ucnuc.jp/blog/post079"]').count(),1);
  assert.ok((await page.locator("main").innerText()).includes("ヤスタケさんに担当"));
  assert.ok((await page.locator("main").innerText()).includes("レコーディングはmartyさん"));
  assert.equal(await page.locator('a[href="https://ucnuc.jp/"]').count(),1);
  assert.equal(await page.locator('a[href="/releases/2026-11-22/"]').count()>=1,true);
  assert.ok((await page.locator("main").innerText()).includes("ミックスとマスタリングはヤスタケさんに担当"),"studio-confirmed mixing and mastering credit");
  const doc=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);
  assert.ok(doc[0]<=doc[1]+1.5,engine+" UCNUC horizontal overflow "+width);
  if(width===375)await page.screenshot({path:output+"/"+engine+"-ucnuc-375.png",fullPage:true,animations:"disabled"});
  await page.close();
 }
 for(const width of [320,375,768,1440]){
  const index=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  await index.goto(BASE+"/special-thanks/#jacket-artwork-thanks",{waitUntil:"domcontentloaded"});
  assert.equal(await index.locator('a[href="/special-thanks/ucnuc/"]').count(),1,"SPECIAL THANKS retains UCNUC");
  assert.equal(await index.locator('#ep-recording-thanks a[href="https://ucnuc.jp/"]').count(),1,"studio homepage accessible directly from thanks");
  assert.deepEqual(await index.locator("#ep-recording-thanks .studio-credit-links a").evaluateAll(nodes=>nodes.map(a=>a.getAttribute("href"))),["https://www.ucnuc.jp/blog/post079","/special-thanks/ucnuc/","https://ucnuc.jp/"],"direct blog and studio links");
  assert.equal(await index.locator("#ep-recording-thanks .studio-credit-links a").evaluateAll(nodes=>new Set(nodes.map(a=>getComputedStyle(a).fontFamily)).size),1,"consistent studio link typeface");
  assert.equal(await index.locator('a[href="/special-thanks/eastgate/"]').count(),1,"SPECIAL THANKS retains the choir");
  assert.deepEqual(await index.locator("article.person > div:first-child > h3").evaluateAll(nodes=>nodes.map(n=>n.textContent.replace(/\s/g,""))),["UCNUC","ジャケットイラスト","北千住イーストゲート合唱団"],"credit order is consistent with home");
  assert.equal(await index.locator("#choir-thanks audio").count(),1,"live audio belongs to choir credit");
  assert.equal(await index.locator(".hero audio").count(),0,"hero does not privilege a single credit");
  assert.ok((await index.locator("#ep-recording-thanks h3").evaluate(el=>getComputedStyle(el).fontFamily)).includes("Helvetica Neue"),"Latin title font role");
  const thanksSizes=await index.evaluate(()=>Object.fromEntries([".hero h1",".hero .hero-copy","#ep-recording-thanks h3","#ep-recording-thanks .alias"].map(s=>[s,parseFloat(getComputedStyle(document.querySelector(s)).fontSize)])));
  const smallThanks=width<=760;
  assert.ok(thanksSizes[".hero h1"]>=(smallThanks?26:32)-.1 && thanksSizes[".hero h1"]<=(smallThanks?30:40)+.1,"bounded page title");
  assert.ok(thanksSizes["#ep-recording-thanks h3"]>=(smallThanks?18:20)-.1 && thanksSizes["#ep-recording-thanks h3"]<=(smallThanks?20:24)+.1,"bounded person heading");
  assert.equal(thanksSizes["#ep-recording-thanks .alias"],12,"consistent credit metadata");
  const jacket=index.locator("#jacket-artwork-thanks");
  assert.equal(await jacket.count(),1,"2026 EP artwork credit must be available");
  assert.ok((await jacket.innerText()).includes("ジャケットイラスト"),"anonymous artwork credit is visible");
  assert.ok((await jacket.innerText()).includes("あなたと、これから、これからも"),"artwork credit links to the correct EP");
  assert.equal(await jacket.locator('a[href^="https://"]').count(),0,"anonymous artwork section must not link to any artist profile");
  assert.equal(await jacket.locator('a[href="/releases/2026-11-22/"]').count(),1,"artwork acknowledgement links to EP");
  const bounds=await index.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth]);
  assert.ok(bounds[0]<=bounds[1]+1.5,engine+" thanks index mobile overflow at width "+width);
  if(width===375)await index.screenshot({path:output+"/"+engine+"-special-thanks-artwork-375.png",fullPage:true,animations:"disabled"});
  await index.close();
 }
 const home=await browser.newPage({viewport:{width:375,height:840}});
 await home.goto(BASE+"/",{waitUntil:"domcontentloaded"});
 await home.waitForFunction(()=>document.documentElement.dataset.activityReady==="true");
 const orderedTopics=await home.locator("#news > .wrap > .news-list > .news-item").evaluateAll(els=>els.map(el=>el.querySelector("time").getAttribute("datetime")));
 assert.equal(orderedTopics.length,3,"current TOPICS remains compact");
 assert.deepEqual(orderedTopics,[...orderedTopics].sort((a,b)=>b.localeCompare(a)),"current TOPICS sorted by publication date");
 for(const id of ["release-date-topic","lyric-clip-01-topic","voices-new-topic"])assert.equal(await home.locator("#"+id).count(),1,"existing manual topic retained: "+id);
 assert.equal(await home.locator("#news .topics-history #first-single-topic").count(),1,"old EP notice remains in history");
 assert.equal(await home.locator("#news .topics-history #artwork-contest-topic").count(),1,"artwork announcement remains in history");
 assert.equal(await home.locator('#special-thanks-ep-topic a[href="/special-thanks/#jacket-artwork-thanks"]').count(),1,"updated TOPICS links directly to anonymous artwork credit");
 await home.close();
 const release=await browser.newPage();
 await release.goto(BASE+"/releases/2026-11-22/",{waitUntil:"domcontentloaded"});
 assert.equal(await release.locator('.ucnuc-credit a[href="/special-thanks/ucnuc/"]').count(),1,"release links to recording acknowledgement");
 assert.equal(await release.locator('.ucnuc-credit a[href="https://ucnuc.jp/"]').count(),1,"studio homepage accessible directly from release");
 await release.close();
 log(engine+" credits and TOPICS","4 widths; UCNUC, unnamed artwork, choir and topic archive preserved");
}

async function checkSiteActivity(browser,engine){
 const mock={schema:1,youtube:[
 {id:"sh1ZZZ8I-xQ",title:"束元康介「これから」｜Lyric Clip 01",publishedAt:"2026-12-05T11:25:24Z"},
 {id:"IGanC1qqLKc",title:"Existing manual clip",publishedAt:"2026-11-29T10:48:56Z"},
 {id:"sh1ZZZ8I-xQ",title:"duplicate",publishedAt:"2026-12-05T11:25:24Z"},
 {id:"9sHQVSQfBnc",title:"Official Teaser",publishedAt:"2026-11-21T15:00:26Z"},
 {id:"future00000",title:"Scheduled",publishedAt:"2099-12-31T00:00:00Z"},
 {id:"bad/id",title:"Invalid",publishedAt:"2026-12-06T00:00:00Z"}
 ],voice:{received:13,asOf:"2026-12-08",basis:"verified-mail-notifications"},views:{youtube:{views:1207,asOf:"2026-12-08"},tiktok:{views:2335,asOf:"2026-12-08"}}};
 for(const width of [320,1440]){
  const page=await browser.newPage({viewport:{width,height:840}});
  await page.addInitScript(()=>{const NativeDate=Date;class TestDate extends NativeDate{constructor(...args){super(...(args.length?args:["2026-12-08T08:00:00+09:00"]))}static now(){return new NativeDate("2026-12-08T08:00:00+09:00").valueOf()}}globalThis.Date=TestDate});
  await page.route("**/assets/site-activity.json",route=>route.fulfill({json:mock}));
  await page.goto(BASE+"/",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.documentElement.dataset.activityReady==="true");
  assert.deepEqual(await page.locator("#news > .wrap > .news-list > .news-item").evaluateAll(rows=>rows.map(x=>x.id)),["korekara-mv-topic","dec29-karaoke","dec24-karaoke"]);
   assert.equal(await page.locator("#news .topics-history #dec18-RELEASE").count(),1,"original release announcement remains in history");
   assert.equal(await page.locator('#news #dec24-karaoke a[href="https://tsukanomarecords.pages.dev/news/#karaoke-20261224"]').count(),1,"karaoke announcement links to the label notice");
  assert.equal(await page.locator("#news [data-youtube-id='IGanC1qqLKc']").count(),1,"manual and automatic clip deduplicated");
  assert.equal(await page.locator("#youtube-sh1ZZZ8I-xQ").count(),1);
  assert.equal(await page.locator("#youtube-future00000").count(),0);
  assert.equal(await page.locator("#news .topics-history #voices-new-topic").count(),1);
  assert.equal(await page.locator("#news .topics-history #youtube-9sHQVSQfBnc").count(),1);
  assert.equal(await page.locator("#home-latest-primary").count(),0,"duplicate latest strip stays removed");
   assert.equal(await page.locator('#news #dec18-RECORDS a[href="/releases/2026-12-18-records/"]').count(),1,"release news retains its destination");
  assert.equal(await page.locator("#news #dec18-RECORDS time").getAttribute("datetime"),"2026-12-18");
  assert.equal(await page.locator("#social-views-total").innerText(),"3,542 回");
  await page.locator("#listener-reach .reach-details summary").click();
  assert.equal(await page.locator("#social-views-youtube").innerText(),"1,207");
  assert.equal(await page.locator("#social-views-tiktok").innerText(),"2,335");
  assert.equal(await page.locator("#page-view-count").count(),1,"site page views remain separate");
  assert.equal(await page.locator("#footer-voice-received").innerText(),"13 件");
  const metrics=await page.locator("#listener-reach .reach-metrics .footer-metric:not([data-watch-time])").evaluateAll(els=>els.map(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,top:el.getBoundingClientRect().top,id:el.querySelector("strong").id,size:getComputedStyle(el.querySelector("strong")).fontSize,weight:getComputedStyle(el.querySelector("strong")).fontWeight})));
  assert.deepEqual(metrics.map(x=>x.id),["social-views-total","page-view-count","footer-voice-received"],"reach owns the three existing counters");
  assert.ok(metrics.every(x=>x.size==="18px"&&x.weight==="500"),"quiet equal-weight activity figures");
  assert.equal(await page.locator("#listener-reach .reach-metrics .footer-metric").count(),4,"reach owns all four metrics");
  assert.equal(await page.locator("footer #page-view-count, footer .footer-activity").count(),0,"no duplicate counter in footer");
  assert.equal(await page.locator(".footer-metric-voice").getAttribute("href"),"/voices/");
  assert.ok(await page.locator(".footer-metric-voice").evaluate(el=>el.getBoundingClientRect().height>=44),"voice link touch target");
  assert.equal(await page.locator('.footer-routes a[href="https://www.tiktok.com/@tsukam.oto.kos"]').count(),1);
  assert.equal(await page.locator('.footer-routes a[href="https://www.youtube.com/channel/UC3mLzMQottVyAoX3goOAouA"]').count(),1);
  await page.locator("footer.home-footer").screenshot({path:output+"/"+engine+"-footer-"+width+".png",animations:"disabled"});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1.5));
  await page.goto(BASE+"/voices/",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.documentElement.dataset.activityReady==="true");
  assert.equal(await page.locator("#voice-received-count").innerText(),"13");
  assert.equal(await page.locator("#voice-published-count").innerText(),"7");
  await page.locator(".filter-btn[data-filter=ep]").click();
  assert.equal(await page.locator("#voice-published-count").innerText(),"7","filter must not change total published");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1.5));
  await page.unroute("**/assets/site-activity.json");
  await page.route("**/assets/site-activity.json",route=>route.fulfill({status:503,body:"unavailable"}));
  await page.goto(BASE+"/voices/",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.documentElement.dataset.activityReady==="true");
  assert.equal(await page.locator("#voice-received-count").innerText(),"—","never show a fabricated zero");
  assert.equal(await page.locator("#voice-published-count").innerText(),"7");
  await page.goto(BASE+"/",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.documentElement.dataset.activityReady==="true");
  assert.equal(await page.locator("#social-views-total").innerText(),"—");
  assert.equal(await page.locator("#footer-voice-received").innerText(),"—");
  await page.unroute("**/assets/site-activity.json");
  await page.route("**/assets/site-activity.json",route=>route.fulfill({json:{...mock,views:{youtube:mock.views.youtube}}}));
  await page.goto(BASE+"/",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.documentElement.dataset.activityReady==="true");
  await page.locator("#listener-reach .reach-details summary").click();
  assert.equal(await page.locator("#social-views-youtube").innerText(),"1,207");
  assert.equal(await page.locator("#social-views-tiktok").innerText(),"—");
  assert.equal(await page.locator("#social-views-total").innerText(),"—","do not publish a misleading partial combined total");
  await page.close();
 }
 log(engine+" site activity","public uploads only, sorting, deduplication, aggregate counts, failure fallback");
}

async function checkLyrics(page,engine){
  await page.goto(BASE+"/lyrics/#korekaramo",{waitUntil:"domcontentloaded"});
  await page.locator("#korekaramo").waitFor();
  assert.equal(await page.locator(".lyrics-item").count(),12);
  const originalViewport=page.viewportSize();
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:840});
    const rows=await page.locator(".poetry-index-grid a").evaluateAll(nodes=>nodes.map(a=>{
      const ar=a.getBoundingClientRect(),nr=a.firstElementChild.getBoundingClientRect(),tr=a.lastElementChild.getBoundingClientRect();
      return {left:ar.left,number:nr.left,title:tr.left,right:ar.right,titleRight:tr.right,height:ar.height,align:getComputedStyle(a).textAlign,href:a.getAttribute("href")};
    }));
    assert.equal(rows.length,12,"poetry index retains every poem");
    for(const row of rows){
      assert.ok(Math.abs(row.number-row.left)<1.5,"poem number starts at left edge");
      assert.ok(Math.abs(row.title-row.left-32)<1.5,"poem titles start in fixed column");
      assert.equal(row.align,"left");
      assert.ok(row.titleRight<=row.right+1.5,"poem title fits its column");
      assert.ok(row.height>=44,"poem index touch target");
      assert.equal(await page.locator(row.href).count(),1,"poem index target preserved");
    }
  }
  if(originalViewport)await page.setViewportSize(originalViewport);

  assert.equal(await page.locator("#korekaramo").evaluate(el=>el.open),true,"direct link should expand lyrics");
  const authorPoems=JSON.parse(await readFile(new URL("./poetry-author-text.json",import.meta.url),"utf8"));
  const actual=await page.locator(".lyrics-item").evaluateAll(items=>Object.fromEntries(items.map(item=>[item.id,Array.from(item.querySelectorAll(".poem-text > span")).map(el=>el.classList.contains("poem-gap")?"":el.textContent)])));
  assert.deepEqual(actual,authorPoems,"all author-edited lines, punctuation, repetitions, spaces and stanza breaks match the approved manuscript");
  const readingViewport=page.viewportSize();
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:840});
    for(const id of Object.keys(authorPoems)){
      const item=page.locator("#"+id);
      const opened=await item.evaluate(el=>el.open);
      await item.evaluate(el=>el.open=true);
      const fit=await item.locator(".poem-line").evaluateAll(lines=>lines.every(el=>el.scrollWidth<=el.clientWidth+2&&getComputedStyle(el).whiteSpace==="pre-wrap"));
      assert.ok(fit,engine+" "+width+"px: "+id+" lines fit");
      await item.evaluate((el,open)=>el.open=open,opened);
    }
  }
  if(readingViewport)await page.setViewportSize(readingViewport);
  assert.equal(await page.locator('#korekaramo a[href="/releases/2026-11-22/"]').count(),1,"Korekaramo links to its EP feature");
  const releaseMeta=await page.locator("#korekaramo .poem-meta").innerText();
  assert.ok(releaseMeta.includes("1st EP"),"Korekaramo metadata uses 1st EP branding");
  assert.ok(!releaseMeta.includes("1st Single"),"obsolete release branding is not shown");
  await page.locator("#korekaramo .poem-share-begin").click();
  await page.locator("#korekaramo .poem-line").first().click();
  await page.locator("#phrase-share").click();
  assert.equal(await page.locator("#share-modal").isVisible(),true,"existing lyric share modal opens");
  log(engine+" lyric share","12 poems; deep-link; selection");
}

async function checkHomepage(browser,engine){
  async function freshWithDate(iso,width=390,height=840){
    const context=await browser.newContext({viewport:{width,height},reducedMotion:"reduce"});
    const page=await context.newPage();
    await page.addInitScript(({fixed})=>{
      const NativeDate=Date;
      class FixedDate extends NativeDate {
        constructor(...args){super(...(args.length?args:[fixed]));}
        static now(){return new NativeDate(fixed).valueOf();}
      }
      globalThis.Date=FixedDate;
    },{fixed:iso});
    await page.goto(BASE+"/",{waitUntil:"domcontentloaded"});
    return {context,page};
  }

  // The release popup is historic and must not appear before the 2026-11-22 announcement.
  {
    const {context,page}=await freshWithDate("2026-11-21T12:00:00+09:00");
    assert.equal(await page.locator("#first-single-announcement").isVisible(),false);
    assert.deepEqual(await page.locator("#lyric-box .lyric-stat strong").allInnerTexts(),["534","12"],"LYRIC BOX remains intact");
    assert.ok((await page.content()).includes('"source":"これからも"'),"Korekaramo source exists in LYRIC BOX");
    assert.ok((await page.content()).includes('"これからも": "korekaramo"'),"Korekaramo LYRIC BOX maps to lyrics page");
    assert.equal(await page.locator("#artwork-contest-topic").getAttribute("hidden"),"","artwork contest cannot be shown before release");
    assert.equal(await page.locator("#news .topics-history").evaluate(el=>el.open),false,"old announcements start collapsed");
    assert.ok((await page.locator("#news .topics-history").textContent()).includes("2026.10.29"),"October archive retained");
    await context.close();
    log(engine+" pre-release page state","no spoiler popup; historical archive retained");
  }

  // A visitor seeing the site in the current period gets a compact first screen, not two EP banners.
  for(const width of [320,375,390,430,768,1440]){
    const {context,page}=await freshWithDate("2026-11-30T07:30:00+09:00",width,844);
    assert.equal(await page.locator("#first-single-announcement").isVisible(),false,"old release popup stays hidden");
    assert.equal(await page.locator("#countdown").count(),0,"expired 11/22 countdown must not return");
    assert.equal(await page.locator("#top > .home-ep-launch").count(),0,"old black EP banner is removed");
    assert.equal(await page.locator("#top > .home-feature-ep").count(),1,"EP appears once as compact feature");
    assert.equal(await page.locator("#top > .mv-home-feature").count(),1);
    assert.equal(await page.locator("#top > .mv-home-feature .mv-home-apply").getAttribute("href"),"https://tsukanomarecords.pages.dev/korekara-mv/");
    assert.ok(await page.locator("#top > .mv-home-feature").evaluate(el=>el.getBoundingClientRect().top<document.querySelector(".karaoke-feature").getBoundingClientRect().top));
    assert.ok(await page.locator(".mv-home-apply").evaluate(el=>el.getBoundingClientRect().height>=44));
    assert.equal(await page.locator("#top > .karaoke-feature").count(),1,"one independent karaoke schedule");
    assert.ok(await page.locator("#top > .karaoke-feature").evaluate(el=>el.getBoundingClientRect().top<document.querySelector("#featured-ep").getBoundingClientRect().top),"karaoke announcement precedes EP");
    assert.equal(await page.locator('#top .karaoke-feature a[href="https://tsukanomarecords.pages.dev/news/#karaoke-20261229"]').count(),1,"canonical karaoke notice link");
    assert.equal(await page.locator("#top .karaoke-dates time").count(),2);
    assert.ok((await page.locator("#top .karaoke-feature").innerText()).includes("3曲とも配信中"),"artist-confirmed karaoke availability");
    assert.equal(await page.locator("#top .home-feature-ep-date").getAttribute("datetime"),"2027-01-19");
    assert.equal(await page.locator('#top .home-feature-ep-listen a[href="https://link-map.jp/links/g0cbpeV-"]').count(),0,"old LinkMAP is not offered during suspension");
    const services=page.locator("#top .home-feature-ep-listen a");
    assert.equal(await services.count(),1,"studio article while Spotify is unavailable");
     assert.equal(await services.filter({hasText:"YouTubeを見る"}).count(),0,"channel link belongs outside the EP listening links");
     assert.equal(await page.locator('#featured-ep .home-ep-notice a[href="/releases/2026-12-20-accompaniment/"]').getAttribute("href"),"/releases/2026-12-20-accompaniment/");
    assert.equal(await services.filter({hasText:"Apple Musicで聴く"}).count(),0,"old Apple Music link is absent");
    assert.equal(await services.evaluateAll(nodes=>new Set(nodes.map(a=>getComputedStyle(a).fontSize)).size),1,"services use equal-size links");
    assert.equal(await page.locator("#top .ep-download-button").count(),0,"no oversized purchase button");
    assert.equal(await page.locator('#top .home-feature-ep-listen a[href="https://www.ucnuc.jp/blog/post079"]').count(),1,"UCNUC feature article accessible directly from EP frame");
    assert.ok(await page.locator('#top .home-feature-ep-listen a[href="https://www.ucnuc.jp/blog/post079"]').evaluate(el=>el.getBoundingClientRect().height)>=44,"UCNUC article touch target");
    assert.equal(await page.locator("#news #dec18-RELEASE time").getAttribute("datetime"),"2026-12-18","release date retained in news");
    assert.equal(await page.locator("#top > .home-creative-project").count(),1,"permanent central project feature");
    assert.deepEqual(await page.locator("#top .home-creative-project a").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("href"))),["/music-education/"],"one central project overview link");
    assert.equal(await page.locator("#top > .home-feature-artwork").count(),0,"obsolete artwork banner stays removed");
    assert.equal(await page.locator('#top > .home-artwork-call a[href="/releases/artwork-project/"]').count(),1,"approved compact recruitment call");
    assert.match(await page.locator("#top .home-artwork-count").innerText(),/応募受付\s*\d+件/,"dated application count");
    assert.equal(await page.locator("#spotify-listen iframe").count(),0,"Spotify embed suspended");
    assert.equal(await page.locator("#spotify-listen [data-listener-poll]").count(),1,"one listener poll");
    assert.equal(await page.locator("#top > .home-worklist").count(),0,"work categories belong on the works page");
    assert.equal(await page.locator("#top .hero .site05-entrances").count(),1,"protected four-entrance navigation is restored");
    assert.deepEqual(await page.locator("#top .site05-entrances a:not(.entrance-thanks)").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("href"))),["/works/","/lyrics/","/music-education/","/voice-box/"],"four protected destinations");
    assert.equal(await page.locator("#top .site05-entrances a").count(),5,"four entries and one SPECIAL THANKS");
    assert.equal(await page.locator("#top .site05-entrances a [aria-hidden=true]").count(),0,"no decorative arrows in entrance cards");
    assert.equal(await page.locator("#top .home-sub-links").count(),0,"no duplicate text navigation");
    assert.equal(await page.locator("#top .home-artwork-arrow, #top .home-worklist [aria-hidden=true]").count(),0,"no redundant arrows");
    assert.equal(await page.locator("#top .home-thanks-card").count(),0,"credit details belong on SPECIAL THANKS");
    assert.equal(await page.locator("#home-thanks").getAttribute("href"),"/special-thanks/","visible acknowledgement entrance retained");
    assert.equal(await page.locator("#top .home-thanks-grid audio").count(),0,"recording remains on its dedicated page");
    assert.ok((await page.locator("#top .home-feature-ep-title").evaluate(el=>getComputedStyle(el).fontFamily)).includes("Hiragino Mincho ProN"),"EP title uses serif role");
    for(const selector of ["#top .home-creative-copy h2","#top .site05-entrances a:not(.entrance-thanks) strong"]){
      const families=await page.locator(selector).evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).fontFamily));
      assert.ok(families.length>0&&families.every(f=>f.includes("Hiragino Mincho ProN")),"editorial entrance uses serif role: "+selector);
    }

    assert.equal(await page.locator("#home-latest-primary").count(),0,"no duplicate latest headline");
    assert.equal(await page.locator("#home-latest-secondary").count(),0,"a second latest headline is not advertised");
    assert.equal(await page.locator(".home-latest-update").count(),0,"obsolete latest strip stays removed");
    assert.equal(await page.locator("#news > .wrap > .news-list > .news-item").count(),3,"current TOPICS are compact");
    assert.equal(await page.locator("#news .topics-history").evaluate(el=>el.open),false,"previous updates remain collapsed");
    assert.equal(await page.locator("#lyric-draw").count(),1,"LYRIC BOX retains interaction");
    assert.equal(await page.locator("#deai-live").getAttribute("href"),"/special-thanks/eastgate/","legacy recording anchor leads to dedicated recording");
    for(const route of ["/releases/2026-11-22/","/releases/artwork-project/","/works/","/special-thanks/","/music-education/"]){
      assert.ok(await page.locator('#top a[href="'+route+'"]').count(),engine+" at "+width+": route "+route+" is visible in homepage DOM");
    }
    const positions=await page.evaluate(()=>{
      const selectors=[".home-feature-ep",".home-artwork-call","#spotify-listen",".hero",".news",".home-creative-project",".lyric-box-section"];
      return selectors.map(selector=>document.querySelector("#top > "+selector).getBoundingClientRect().top);
    });
    assert.ok(positions.every((top,i)=>i===0||top>=positions[i-1]),engine+" at "+width+": main sections must be in visual order");
    const rails=await page.evaluate(()=>["#featured-ep","#listener-reach",".home-artwork-call","#spotify-listen","#top>.hero","#news>.wrap",".home-creative-project"].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left,r.right]}));
    assert.ok(rails.every(([l,r])=>Math.abs(l-rails[0][0])<2&&Math.abs(r-rails[0][1])<2),engine+" "+width+": common content rail "+JSON.stringify(rails));
    const documentWidth=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
    assert.ok(documentWidth.scroll<=documentWidth.client+1.5,engine+" at "+width+": homepage horizontal overflow");
    const small=width<=760;
    const sizeContract=[
      ["#top>.hero h1",small?28:36,small?34:48],
      ["#top>.hero .hero-sub",small?15:16,small?15:16],
      ["#top>.news .section-title",small?20:24,small?24:28],
      ["#top .home-creative-copy h2",small?20:24,small?24:28],
      ["#top .home-creative-description",small?15:16,small?15:16],
      ["#top .lyric-box-section .lyric-box-intro .section-title",small?20:24,small?24:28],
      ["#top .home-feature-ep-title",small?20:24,small?24:28],
      ["#top .site05-entrances a:not(.entrance-thanks) strong",16,small?18:20],
      ["#top .lyric-box-section #lyric-stage .fragment-text",small?18:20,small?20:24]
    ];
    for(const [selector,min,max] of sizeContract){
      const sizes=await page.locator(selector).evaluateAll(nodes=>nodes.map(el=>parseFloat(getComputedStyle(el).fontSize)));
      assert.ok(sizes.length>0 && sizes.every(n=>n>=min-.1&&n<=max+.1),engine+" "+width+"px: "+selector+" font sizes "+sizes.join(",")+" outside "+min+"–"+max);
    }
    assert.ok(await page.locator("#home-thanks").evaluate(el=>el.getBoundingClientRect().height)>=44,"SPECIAL THANKS touch area");
    const epHeight=await page.locator("#top > .home-feature-ep .home-feature-ep-link").evaluate(el=>el.getBoundingClientRect().height);
    assert.ok(epHeight>=44,engine+" at "+width+": EP link touch area");
    assert.equal(await page.locator("#top .home-feature-chevron").count(),0,"EP uses a readable text label instead of an arrow");
    assert.deepEqual(await page.locator(".site-menu nav a").evaluateAll(nodes=>nodes.map(el=>el.getAttribute("href"))),["/releases/","/lyric-clips/","https://tsukanomarecords.pages.dev/","/music-education/","/special-thanks/","/works/","/lyrics/","/#lyric-box","/voice-box/","/profile/","/contact/"],"primary destinations in shared menu");
    assert.equal(await page.locator(".site-menu nav a[href=\"/releases/\"]").count(),1,"one release menu destination");
    assert.ok(await page.locator('#top .home-feature-ep-listen a[href="https://www.ucnuc.jp/blog/post079"]').evaluate(el=>el.getBoundingClientRect().height)>=44,"studio article touch area");
    for(const a of await page.locator("#top .site05-entrances a").all()){
      const height=await a.evaluate(el=>el.getBoundingClientRect().height);
      assert.ok(height>=44,engine+" at "+width+": work link touch area");
    }
    const introLayout=await page.evaluate(()=>{const copy=document.querySelector("#top>.hero .hero-copy").getBoundingClientRect(), image=document.querySelector("#top>.hero .hero-visual").getBoundingClientRect(), entries=document.querySelector("#top .site05-entrances").getBoundingClientRect();return {copyRight:copy.right,imageLeft:image.left,imageTop:image.top,entryBottom:entries.bottom};});
    if(width>760)assert.ok(introLayout.imageLeft>=introLayout.copyRight-1,"portrait is to the right of the introduction");
    else assert.ok(introLayout.imageTop>=introLayout.entryBottom-1,"portrait is below the entrances on mobile");
    assert.equal(await page.locator("#top .portrait-frame img").getAttribute("src"),"assets/conducting-scene.webp","original illustration preserved");
    if(width<=430){
      const portraitHeight=await page.locator("#top > .hero .portrait-frame img").evaluate(el=>el.getBoundingClientRect().height);
      assert.ok(portraitHeight<=220,engine+" at "+width+": portrait remains compact on mobile");
    }
    if([390,1440].includes(width)){
      await page.screenshot({path:output+"/"+engine+"-homepage-new-"+width+".png",fullPage:true,animations:"disabled"});
    }
    await context.close();
    log(engine+" homepage "+width+"px","one EP; four entrances; compact project; no overflow");
  }

  // The original announcement modal remains backward-compatible on its launch date.
  {
    const {context,page}=await freshWithDate("2026-11-22T12:00:00+09:00");
    const modal=page.locator("#first-single-announcement");
    await modal.waitFor({state:"visible"});
    assert.equal(await page.locator("#first-single-topic").getAttribute("hidden"),null,"Nov22 EP news is published");
    assert.equal(await page.locator("#artwork-contest-topic").getAttribute("hidden"),null,"Nov22 artwork project is public");
    assert.equal(await page.locator("#news .topics-history").evaluate(el=>el.open),false,"past announcements initially collapsed");
    assert.ok((await modal.innerText()).includes("2026年12月18日（金）配信開始"));
    assert.equal(await page.locator(".release-announcement-content h2").innerText(),"配信開始。","historical preview uses the current release copy");
    await page.locator("#first-single-announcement-close").click();
    assert.equal(await modal.isVisible(),false,"popup closes");
    await page.locator("#news .topics-history summary").click();
    assert.equal(await page.locator("#news .topics-history").evaluate(el=>el.open),true,"archive is accessible");
    await page.reload({waitUntil:"domcontentloaded"});
    assert.equal(await modal.isVisible(),false,"popup appears once per visitor");
    await context.close();
    log(engine+" historical launch modal","dismissal and archive remain functional");
  }
}

async function checkReleaseMetadata(browser,engine){
 const expected="https://kosuke-tsukamoto-website.pages.dev/assets/releases/first-single-2026-og.jpg";
 for(const path of ["/releases/","/releases/2026-11-22/","/releases/artwork-project/"]){
  const page=await browser.newPage();
  await page.goto(BASE+path,{waitUntil:"domcontentloaded"});
  assert.equal(await page.locator('meta[property="og:image"]').getAttribute("content"),expected,"release OGP uses dedicated image");
  assert.equal(await page.locator('meta[property="og:image:width"]').getAttribute("content"),"1200");
  assert.equal(await page.locator('meta[property="og:image:height"]').getAttribute("content"),"630");
  assert.equal(await page.locator('meta[name="twitter:card"]').getAttribute("content"),"summary_large_image");
  await page.close();
 }

 const home=await browser.newPage();
 await home.goto(BASE+"/",{waitUntil:"domcontentloaded"});
 assert.equal(await home.locator('meta[property="og:image"]').getAttribute("content"),expected,"homepage shares EP artwork");
 assert.ok((await home.locator('meta[property="og:title"]').getAttribute("content")).includes("1st EP"),"homepage preview announces the EP");
 assert.ok((await home.locator('meta[property="og:description"]').getAttribute("content")).includes("2026年12月18日（金）配信開始"),"social metadata announces the scheduled date");
 await home.close();
 log(engine+" release metadata","1200x630 social artwork configured on three pages");
}

async function checkLocalPreview(browser,engine){
 const page=await browser.newPage({viewport:{width:375,height:812}});
 const baseOrigin=new URL(BASE);
 if(!["localhost","127.0.0.1"].includes(baseOrigin.hostname))return;
 await page.goto(BASE+"/?preview-first-single=1",{waitUntil:"domcontentloaded"});
 await page.locator("#first-single-announcement").waitFor({state:"visible"});
 await page.locator("#first-single-announcement-close").click();
 assert.equal(await page.locator("#first-single-announcement").isVisible(),false);
 await page.reload({waitUntil:"domcontentloaded"});
 await page.locator("#first-single-announcement").waitFor({state:"visible"});
 await page.close();
 log(engine+" localhost-only preview","release announcement may be reviewed locally without date changes");
}

async function checkReleaseInternalLinks(browser,engine){
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const origin=new URL(BASE).origin;
 const sources=["/releases/artwork-project/","/releases/2026-11-22/","/releases/","/special-thanks/ucnuc/"];
 const checked=new Set();
 try{
  for(const source of sources){
   await page.goto(BASE+source,{waitUntil:"domcontentloaded"});
   const hrefs=await page.locator("a[href]").evaluateAll(els=>els.map(el=>el.getAttribute("href")).filter(Boolean));
   for(const href of hrefs){
    const target=new URL(href,BASE+source);
    if(target.origin!==origin)continue;
    const path=target.pathname+target.search;
    if(!checked.has(path)){
     const response=await page.request.get(origin+path);
     assert.ok(response.ok(),engine+" broken local link from "+source+" -> "+href+" (HTTP "+response.status()+")");
     checked.add(path);
    }
    if(target.pathname===new URL(source,origin).pathname&&target.hash&&target.hash!=="#"){
     const id=decodeURIComponent(target.hash.slice(1));
     assert.equal(await page.evaluate(id=>!!document.getElementById(id),id),true,engine+" missing on-page anchor "+source+" -> "+href);
    }
   }
  }
  log(engine+" internal release links",checked.size+" unique local routes returned HTTP 200; on-page anchors verified");
 }finally{await page.close();}
}

async function testEngine(engineType,engine){
 const browser=await engineType.launch({headless:true});
 try{
  for(const width of [240,320,375,390,430,768,1024,1440]){
   const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
   await page.goto(BASE+"/releases/2026-11-22/",{waitUntil:"domcontentloaded"});
   await page.locator(".release-words .secret-char").first().waitFor();
   assert.equal(await page.locator("h2.release-statement-heading").innerText(),"FOR THIS RELEASE");
   assert.equal(await page.locator(".track").count(),6,"the first EP contains six planned tracks");
   assert.equal(await page.locator('.new-song-lyrics a[href="/lyrics/#korekaramo"]').count(),1,"new song lyrics receive the first visible tracklist CTA");
   assert.ok((await page.locator(".new-song-lyrics h3").innerText()).includes("これからも"),"the new song is highlighted above the tracklist");
   assert.equal(await page.locator("#tracks details.track[open]").count(),0,"song details must be collapsed by default");
   assert.equal(await page.locator("#tracks details.track").count(),3,"three sung tracks retain optional credits and lyrics");
   const firstTrack=page.locator("#tracks details.track").first();
   await firstTrack.locator("summary").click();
   assert.equal(await firstTrack.evaluate(el=>el.open),true,"credits remain accessible on demand");
   assert.equal(await firstTrack.locator('a[href="/lyrics/#anata-to"]').count(),1,"prior song lyrics remain available");
   await firstTrack.locator("summary").click();
   assert.equal(await firstTrack.evaluate(el=>el.open),false,"details can be collapsed again");

   assert.equal((await page.locator(".hero h1").innerText()).replace(/\s/g,""),"あなたと、これから、これからも","the release title is the primary heading");
   assert.equal(await page.locator(".release-date-display time").getAttribute("datetime"),"2027-01-19");
   assert.equal(await page.locator('.release-music-link a[href="https://open.spotify.com/artist/7piw19SqBEuCOztAAoUMus"]').count(),0,"Spotify profile link suspended in EP listening area");
   assert.ok((await page.locator(".release-date-display").innerText()).includes("再配信予定"));
   assert.ok((await page.locator(".hero .summary").innerText()).includes("全6曲の1st EP"));
   assert.ok((await page.locator(".hero .eyebrow").innerText()).includes("修正版審査通過・再配信準備中"));
   assert.ok((await page.locator(".ep-distribution-notice").innerText()).includes("審査を通過"));
   assert.equal(await page.locator(".ep-distribution-notice a").count(),3);
   const heroLinks=page.locator(".release-hero-actions a");
   assert.deepEqual((await heroLinks.allTextContents()).map(s=>s.replace(/\s+/g," ").trim()),["視聴・配信情報","収録曲・歌詞","制作背景","ティザーを見る","映像を見る","ひとことを送る","ジャケット募集","YouTubeチャンネルを見る","TikTokを見る"]);
    assert.equal(await page.locator('.release-hero-actions a[href="#lyric-clips"]').count(),1,"video section anchor is present");
   assert.equal(await page.locator("#artwork-project #ep-feedback-form").count(),1,"anonymous feedback is reachable");
   assert.equal(await page.locator("#artwork-project a[href=\"/releases/artwork-project/\"]").count(),1,"artwork participation is distinct");
   const decorativeArrows=await page.locator("a[href], button").evaluateAll(nodes=>nodes.filter(el=>/[↗↓→]/.test(el.textContent)).map(el=>el.textContent.trim()));
   assert.deepEqual(decorativeArrows,[],"EP contains no decorative link or button arrows");
   assert.equal(await page.locator('.release-hero-actions a[href="https://www.tiktok.com/@tsukam.oto.kos"]').count(),1,"TikTok is accessible from first ep hero");
   assert.ok((await page.locator(".eyebrow").innerText()).includes("1st EP"),"release is identified as first EP");
   assert.equal(await page.locator(".track-title").count(),6);
   assert.equal(await page.locator('a[href="/lyrics/#korekaramo"]').count()>0,true,"EP feature links to the full Korekaramo lyrics");
   assert.equal(await page.locator(".track-title").filter({hasText:"Piano Instrumental"}).count(),3,"three piano-only versions are listed");
   assert.equal(await page.locator(".track-version").count(),3,"instrumental subtitle remains a secondary text label");
   assert.equal(await page.locator(".track-instrumental summary,.track-instrumental .plus,.track-instrumental .track-description").count(),0,"instrumentals are compact informational rows");
   const titleSize=await page.locator(".track-instrumental .track-title").first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
   assert.ok(titleSize<=27,engine+" instrumental title is visually restrained at width "+width);
   const versionSize=await page.locator(".track-version").first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
   assert.ok(versionSize<titleSize,engine+" Piano Instrumental subtitle must be smaller than the title");
   assert.ok((await page.locator("#listen .credit-line").innerText()).includes("全6曲"),"EP track count is accurate");
   assert.equal(await page.locator("#preview").count(),0,"premature preview removed");
   assert.equal(await page.locator("h2:has-text('まず、音楽から。')").count(),0,"unwanted heading removed");
   assert.equal(await page.locator(".hero ~ #for-this-release.editorial-note").count(),1,"the editorial statement follows the release hero");
   const fontSize=await page.locator(".release-words").evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
   assert.ok(fontSize>=15,"release statement is visually legible at width "+width);
   if(width===375||width===768||width===1440){
     await page.locator(".hero").screenshot({path:output+"/"+engine+"-hero-"+width+".png",animations:"disabled"});
     await page.locator("#artwork-project").screenshot({path:output+"/"+engine+"-participation-"+width+".png",animations:"disabled"});
     await page.locator("#for-this-release").screenshot({path:output+"/"+engine+"-statement-"+width+".png",animations:"disabled"});
   }
   await checkColumn(page,engine,width);
   if(width===375){
    await exerciseShare(page,engine);
    await page.screenshot({path:output+"/"+engine+"-mobile.png",fullPage:true,animations:"disabled"});
   }
   if(width===768)await page.screenshot({path:output+"/"+engine+"-ipad.png",fullPage:true,animations:"disabled"});
   if(width===1440)await page.screenshot({path:output+"/"+engine+"-desktop.png",fullPage:true,animations:"disabled"});
   await page.close();
  }
  await checkWrappedTailSlots(browser,engine);
  await checkLandscapeStatement(browser,engine);
  const page=await browser.newPage({viewport:{width:375,height:860}});
  await checkLyrics(page,engine);
  await page.close();
  await checkHomepage(browser,engine);
  await checkSiteActivity(browser,engine);
  await checkLocalPreview(browser,engine);
  await checkReleaseMetadata(browser,engine);
  for(const route of ["/works/","/works/kotoba-wo-tebanashite/","/works/ongaku-no-fuukei/","/school-song/","/voice-box/","/releases/","/profile/","/lyrics/","/releases/artwork-project/","/lyric-clips/","/voices/","/works/aoiro-no-shi/","/works/ongaku-no-fuukei/anata-to/"]){
    for(const width of [390,1440]){
      const p=await browser.newPage({viewport:{width,height:900}});
      await p.goto(BASE+route,{waitUntil:"domcontentloaded"});
      const size=await p.locator("main h1").first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
      assert.ok(size>=(width<=760?26:32)-.1&&size<=(width<=760?30:40)+.1,route+" page title size "+size);
      assert.equal(await p.locator("main a[href],main button").evaluateAll(nodes=>nodes.filter(el=>/[→↗↓]/.test(el.textContent)).length),0,route+" decorative arrows");
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1.5),route+" overflow");
      await p.close();
    }
  }
  for(const width of [320,390,1440]){
    const project=await browser.newPage({viewport:{width,height:900}});
    await project.goto(BASE+"/music-education/",{waitUntil:"domcontentloaded"});
    assert.equal(await project.locator("h1").innerText(),"卒業記念創作合唱プロジェクト");
    for(const id of ["concept","works","process","questions","reflections","records"])assert.equal(await project.locator("#"+id).count(),1);
    assert.equal(await project.locator(".practice-process li").count(),5);
    assert.equal(await project.locator("#questions ul li").count(),3);
    assert.equal(await project.locator('main a[href="/works/ongaku-no-fuukei/anata-to/"]').count(),1);
    assert.equal(await project.locator('main a[href="/works/ongaku-no-fuukei/korekara/"]').count(),1);
    assert.ok(await project.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1.5),"project page no overflow");
    await project.close();
  }
  await checkTeaser(browser,engine);
  await checkCoverWhenAvailable(browser,engine);
  await checkEPFeedback(browser,engine);
  await checkArtworkContest(browser,engine);
  await checkFeedbackHandling(browser,engine);
  await checkUcnucThanks(browser,engine);
  await checkReleaseInternalLinks(browser,engine);
 }finally{await browser.close();}
}
await testEngine(chromium,"chromium");
await testEngine(webkit,"webkit");
console.log("ALL FIRST SINGLE BROWSER TESTS PASSED");

// During redistribution, old album URLs must not be offered in the active release pages.
for(const path of ["index.html","releases/index.html","releases/2026-11-22/index.html"]){const html=await (await import("node:fs/promises")).readFile(path,"utf8");assert.ok(!html.includes("https://link-map.jp/links/g0cbpeV-")&&!html.includes("https://open.spotify.com/album/2B1gyuFNzXnQeRwxR0ARTt")&&!html.includes("https://music.apple.com/jp/album/%E3%81%82%E3%81%AA%E3%81%9F%E3%81%A8-%E3%81%93%E3%82%8C%E3%81%8B%E3%82%89-%E3%81%93%E3%82%8C%E3%81%8B%E3%82%89%E3%82%82-ep/6840855201")&&!html.includes("https://open.spotify.com/embed/album/2B1gyuFNzXnQeRwxR0ARTt"),"obsolete release URL in "+path);assert.ok(html.includes("審査を通過"),"missing review update "+path);}

for(const path of ["index.html","releases/index.html","releases/2026-11-22/index.html","releases/2026-12-20-accompaniment/index.html"]){const html=await (await import("node:fs/promises")).readFile(path,"utf8");assert.ok(html.includes("2027年1月19日（火）")&&html.includes("遅れる場合"),"redistribution date and store delay notice missing "+path);}

for(const path of ["index.html","releases/index.html","releases/2026-11-22/index.html"]){const html=await (await import("node:fs/promises")).readFile(path,"utf8");assert.ok(!html.includes("https://open.spotify.com/embed/"),"no unavailable Spotify player "+path);assert.ok(html.includes('<br><span class="ep-title-unit">これからも</span>'),"EP title break "+path);}
