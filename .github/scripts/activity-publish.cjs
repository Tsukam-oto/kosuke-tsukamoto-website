"use strict";
const {setTimeout: delay} = require("node:timers/promises");
const PATH = "assets/site-activity.json";
const BRANCH = /^activity-sync-\d{8}(?:-[a-z0-9-]+)?$/;
function requireValid(ok, reason) { if (!ok) throw new Error(reason); }
function keys(value, expected) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).sort().join(",") === expected.split(",").sort().join(",");
}
function validDate(day, today) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return false;
  const t = Date.parse(day+"T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === day;
}
function validate(data, now=Date.now()) {
  const today = new Date(now + 9*3600000).toISOString().slice(0,10);
  const nonnegative = n=>Number.isSafeInteger(n)&&n>=0;
  const baseFields = "schema,youtube,voice,views" + (Object.hasOwn(data,"reach") ? ",reach" : "");
  requireValid(keys(data,baseFields+(Object.hasOwn(data,"watchTime")?",watchTime":"")) && data.schema===1 && Array.isArray(data.youtube),"schema");
  if (Object.hasOwn(data,"reach")) {
    requireValid(keys(data.reach,"youtube,tiktok"),"reach schema");
    for (const key of ["youtube","tiktok"]) {
      const row=data.reach[key];
      requireValid(row===null || (keys(row,"count,asOf") && nonnegative(row.count) && validDate(row.asOf,today)),"reach count or date");
    }
  }
  if (Object.hasOwn(data,"watchTime")) {
    const watch = data.watchTime;
    const methods = {youtube:"youtube-analytics",tiktok:"tiktok-studio-export"};
    requireValid(watch && Object.keys(watch).length>0 && Object.keys(watch).every(k=>Object.hasOwn(methods,k)),"watch-time sources");
    for (const [source,row] of Object.entries(watch)) {
      requireValid(keys(row,"seconds,from,through,fetchedAt,method") && nonnegative(row.seconds)
        && validDate(row.from,today) && validDate(row.through,today) && row.from<=row.through
        && typeof row.fetchedAt==="string" && /^\d{4}-\d{2}-\d{2}T/.test(row.fetchedAt)
        && Number.isFinite(Date.parse(row.fetchedAt)) && Date.parse(row.fetchedAt)<=now
        && (row.method===methods[source] || (source==="tiktok" && row.method==="windsor-tiktok-organic") || (source==="youtube" && row.method==="youtube-studio")),"watch-time observation");
    }
  }
  const ids = new Set();
  for (const row of data.youtube) {
    requireValid(keys(row,"id,title,publishedAt") && typeof row.id==="string" && /^[A-Za-z0-9_-]{11}$/.test(row.id) && !ids.has(row.id),"video id");
    requireValid(typeof row.title==="string" && row.title.trim().length>0 && row.title.length<=220,"video title");
    requireValid(typeof row.publishedAt==="string" && /^\d{4}-\d{2}-\d{2}T/.test(row.publishedAt) && Number.isFinite(Date.parse(row.publishedAt)) && Date.parse(row.publishedAt)<=now,"publication date");
    ids.add(row.id);
  }
  requireValid(keys(data.voice,"received,asOf,basis") && nonnegative(data.voice.received) && validDate(data.voice.asOf,today) && data.voice.basis==="verified-mail-notifications","voice count");
  requireValid(keys(data.views,"youtube,tiktok"),"views schema");
  for(const source of ["youtube","tiktok"]) {
    const row=data.views[source];
    requireValid(keys(row,"views,asOf") && nonnegative(row.views) && validDate(row.asOf,today),"views count or date");
  }
  requireValid(Number.isSafeInteger(data.views.youtube.views+data.views.tiktok.views),"sum");
}
function validateTransition(previous,next,now=Date.now()) {
  validate(previous,now);validate(next,now);
  if (previous.reach) {
    requireValid(next.reach,"reach history missing");
    for (const key of ["youtube","tiktok"]) {
      const old=previous.reach[key], row=next.reach[key];
      if (old) requireValid(row && row.asOf>=old.asOf && (row.asOf>old.asOf || row.count>=old.count),"reach observation rollback");
    }
  }
  for (const [source,old] of Object.entries(previous.watchTime || {})) {
    const row = next.watchTime?.[source];
    requireValid(row && row.seconds>=old.seconds && row.from<=old.from && row.through>=old.through
      && Date.parse(row.fetchedAt)>=Date.parse(old.fetchedAt),"watch-time observation rollback");
  }
  const ids = new Map(next.youtube.map(row=>[row.id,row]));
  for(const old of previous.youtube) requireValid(ids.get(old.id)?.publishedAt===old.publishedAt,"historical video removed or publication date changed");
  requireValid(next.voice.received>=previous.voice.received && next.voice.asOf>=previous.voice.asOf,"voice rollback");
  for(const source of ["youtube","tiktok"]) {
    requireValid(next.views[source].views>=previous.views[source].views && next.views[source].asOf>=previous.views[source].asOf,"views rollback");
  }
}
function eligible(pr,repo,appBot) {
  const owner = pr.user?.id === repo.owner.id;
  const app = Boolean(appBot) && pr.user?.type === "Bot" && pr.user.login === appBot;
  return !pr.draft && pr.state==="open" && pr.base.ref==="main" &&
    (owner || app) &&
    pr.head.repo?.full_name.toLowerCase()===repo.full_name.toLowerCase() &&
    BRANCH.test(pr.head.ref) && pr.title.startsWith("活動実績同期 ") &&
    pr.changed_files===1;
}
function successfulRun(run,pr,repo) {
  return run && run.head_sha===pr.head.sha && run.head_repository?.full_name.toLowerCase()===repo.full_name.toLowerCase() &&
    run.event==="pull_request" && run.name==="First Single Browser QA" &&
    run.status==="completed" && run.conclusion==="success";
}
async function publish({github,context,core,appBot}) {
  const params=context.repo;
  const {data:repo}=await github.rest.repos.get(params);
  const open=await github.paginate(github.rest.pulls.list,{...params,state:"open",base:"main",per_page:100});
  async function readText(ref){
    const {data}=await github.rest.repos.getContent({...params,path:PATH,ref});
    requireValid(data.type==="file"&&data.encoding==="base64","activity file unavailable");
    return Buffer.from(data.content,"base64").toString("utf8");
  }
  const read = async ref => JSON.parse(await readText(ref));
  let published = false;
  for(const row of open){
    if(!BRANCH.test(row.head.ref)||!row.title.startsWith("活動実績同期 "))continue;
    const number=row.number;
    try{
      const {data:pr}=await github.rest.pulls.get({...params,pull_number:number});
      if(!eligible(pr,repo,appBot)){core.warning("PR #"+number+": outside activity-only contract");continue;}
      const {data:files}=await github.rest.pulls.listFiles({...params,pull_number:number,per_page:100});
      if(files.length!==1||files[0].filename!==PATH||files[0].status!=="modified"){core.warning("PR #"+number+": not JSON-only");continue;}
      const {data:history}=await github.rest.actions.listWorkflowRuns({...params,workflow_id:"first-single-ui.yml",head_sha:pr.head.sha,event:"pull_request",per_page:10});
      const latest=history.workflow_runs[0];
      if(!successfulRun(latest,pr,repo)){
        core.info("PR #"+number+": QA "+(latest?.conclusion || latest?.status || "not found")+" for "+pr.head.sha);
        continue;
      }
      if(pr.mergeable!==true){core.warning("PR #"+number+": mergeability not confirmed");continue;}
      const {data:base}=await github.rest.git.getRef({...params,ref:"heads/main"});
      const previous=await read(base.object.sha),next=await read(pr.head.sha);
      validateTransition(previous,next);
      const {data:stillBase}=await github.rest.git.getRef({...params,ref:"heads/main"});
      if(stillBase.object.sha!==base.object.sha){core.warning("PR #"+number+": main advanced; retry later");continue;}
      const {data:merged}=await github.rest.pulls.merge({...params,pull_number:number,sha:pr.head.sha,merge_method:"squash"});
      requireValid(merged.merged===true,"merge rejected");
      published = true;
      core.info("PR #"+number+": merged "+merged.sha);
    }catch(error){
      const message = "PR #"+number+": "+(error.status?"GitHub HTTP "+error.status:error.message);
      if ([401, 403].includes(error.status)) core.setFailed(message);
      else core.warning(message);
    }
  }
  const attempts = published ? 15 : 1;
  let productionError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await delay(8000);
    try {
      const {data:base} = await github.rest.git.getRef({...params,ref:"heads/main"});
      const expected = await readText(base.object.sha);
      validate(JSON.parse(expected));
      const path = "https://kosuke-tsukamoto-website.pages.dev/assets/site-activity.json";
      const response = await fetch(path + "?verify=" + base.object.sha, {
        cache: "no-store", signal: AbortSignal.timeout(8000)
      });
      requireValid(response.ok, "production HTTP " + response.status);
      const live = await response.text();
      validate(JSON.parse(live));
      requireValid(live === expected, "production JSON differs from main " + base.object.sha);
      core.info("Production activity JSON matches main " + base.object.sha);
      return;
    } catch (error) {
      productionError = error.status ? "GitHub HTTP " + error.status : error.message;
    }
  }
  core.setFailed("Production check: " + productionError);
}
module.exports={validate,validateTransition,eligible,successfulRun,publish};
