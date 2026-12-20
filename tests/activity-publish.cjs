"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {validate,validateTransition,eligible,successfulRun}=require("../.github/scripts/activity-publish.cjs");
const now=Date.parse("2026-12-10T03:40:00Z");
const sample={schema:1,youtube:[{id:"YqVxMTh4jkU",title:"公開動画",publishedAt:"2026-12-09T09:00:01+00:00"}],voice:{received:13,asOf:"2026-12-10",basis:"verified-mail-notifications"},views:{youtube:{views:1207,asOf:"2026-12-08"},tiktok:{views:3019,asOf:"2026-12-10"}}};
test("valid partial source update preserves other source",()=>{const d=structuredClone(sample);d.views.tiktok.views++;validateTransition(sample,d,now);});
for(const [name,mutate] of [
  ["rollback",d=>d.views.tiktok.views--],
  ["historical removal",d=>d.youtube=[]],
  ["duplicate",d=>d.youtube.push(d.youtube[0])],
  ["future",d=>d.youtube[0].publishedAt="2026-12-18T00:00:00Z"],
  ["private data",d=>d.voice.email="private"],
  ["invalid date",d=>d.voice.asOf="2026-11-31"],
  ["voice rollback",d=>d.voice.received--],
  ["stale source",d=>d.views.youtube.asOf="2026-12-07"],
  ["missing source",d=>delete d.views.youtube]
])test("reject "+name,()=>{const d=structuredClone(sample);mutate(d);assert.throws(()=>validateTransition(sample,d,now));});
const repo={owner:{id:321794681},full_name:"Tsukam-oto/kosuke-tsukamoto-website"};
const pr={draft:false,state:"open",base:{ref:"main"},user:{id:321794681},head:{ref:"activity-sync-20261210",sha:"abc",repo:{full_name:repo.full_name}},title:"活動実績同期 2026-12-10",changed_files:1};
test("only authorized data update PR",()=>{assert.ok(eligible(pr,repo));assert.ok(!eligible({...pr,user:{id:1}},repo));assert.ok(!eligible({...pr,changed_files:2},repo));assert.ok(!eligible({...pr,head:{...pr.head,ref:"design"}},repo));});
test("exact successful QA required",()=>{const run={head_sha:"abc",head_repository:{full_name:repo.full_name},event:"pull_request",name:"First Single Browser QA",status:"completed",conclusion:"success"};assert.ok(successfulRun(run,pr,repo));assert.ok(!successfulRun({...run,head_sha:"def"},pr,repo));assert.ok(!successfulRun({...run,conclusion:"failure"},pr,repo));assert.ok(!successfulRun({...run,status:"in_progress"},pr,repo));});
test("only the configured GitHub App bot can publish a data PR", () => {
  const bot = "official-site-activity-sync[bot]";
  const appPr = {...pr, user:{id:42, type:"Bot", login:bot}};
  assert.ok(eligible(appPr, repo, bot));
  assert.ok(!eligible(appPr, repo));
  assert.ok(!eligible(appPr, repo, "other-app[bot]"));
  assert.ok(!eligible({...appPr, user:{...appPr.user, type:"User"}}, repo, bot));
  assert.ok(!eligible({...appPr, changed_files:2}, repo, bot));
  assert.ok(!eligible({...appPr, head:{...appPr.head, repo:{full_name:"someone/fork"}}}, repo, bot));
});


test("reach snapshot: independent counts, legitimate later decreases, no stale dates or private fields",()=>{
 const before=structuredClone(sample);before.reach={youtube:{count:65,asOf:"2026-12-09"},tiktok:{count:63,asOf:"2026-12-09"}};
 const next=structuredClone(before);next.reach.youtube={count:64,asOf:"2026-12-10"};validateTransition(before,next,now);
 for(const mutate of [d=>delete d.reach,d=>d.reach.youtube=null,d=>d.reach.youtube.asOf="2026-12-08",d=>d.reach.youtube.count=-1,d=>d.reach.youtube.email="private",d=>d.reach.youtube.asOf="2099-01-01"]){const bad=structuredClone(before);mutate(bad);assert.throws(()=>validateTransition(before,bad,now));}
 const old=structuredClone(sample);validateTransition(old,before,now);
});
