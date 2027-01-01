import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pageviewPath } from "../lib/pageview-routes.mjs";
import { japanDay, recordView } from "../lib/pageview-store.mjs";
import { onRequestGet, onRequestPost } from "../functions/api/pageview.js";
import { onRequestGet as report } from "../functions/api/pageview-report.js";

function createD1() {
  const sqlite = new DatabaseSync(":memory:");
  const statement = (sql, args = []) => ({
    bind: (...parameters) => statement(sql, parameters),
    first: async () => sqlite.prepare(sql).get(...args),
    execute: () => {
      const query = sqlite.prepare(sql);
      if (/^SELECT/i.test(sql)) return { results: query.all(...args) };
      query.run(...args);
      return { results: [] };
    }
  });
  return {
    sqlite,
    prepare: statement,
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const result = statements.map(query => query.execute());
        sqlite.exec("COMMIT");
        return result;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };
}

const origin = "https://kosuke-tsukamoto-website.pages.dev";
const secret = "local-only-test-token-for-the-admin-report";
const env = { DB: createD1(), ANALYTICS_ADMIN_TOKEN: secret };
const before = Date.parse("2020-12-08T14:59:59Z");
const after = before + 1000;
assert.equal(japanDay(before), "2020-12-08");
assert.equal(japanDay(after), "2020-12-09");
assert.equal(pageviewPath("/works/index.html"), "/works/");
assert.equal(pageviewPath("/korekara-mv/index.html"), "/korekara-mv/");
assert.equal(pageviewPath("/chi-no-toshokan/music-library.html"), "/chi-no-toshokan/music-library/");

const routes = JSON.parse(readFileSync("_routes.json", "utf8"));
const dispatches = path => routes.include.some(rule => rule.endsWith("*") ? path.startsWith(rule.slice(0, -1)) : path === rule);
const files = execFileSync("git", ["ls-files", "*.html"], { encoding: "utf8" }).trim().split("\n");
const excluded = /^(?:404\.html$|admin\/|rec-note\/|google[^/]+\.html$|chi-no-toshokan\/(?:editor-room|quality)\.html$)/;
for (const file of files) {
  const path = "/" + file;
  if (excluded.test(file)) assert.equal(pageviewPath(path), null, file);
  else {
    assert.ok(pageviewPath(path), "Public HTML is missing from analytics: " + file);
    assert.ok(dispatches(path), "Public HTML skips middleware: " + file);
  }
}
for (const entry of readdirSync("assets")) assert.equal(dispatches("/assets/" + entry), false);

const counters = "CREATE TABLE counters(counter_name TEXT PRIMARY KEY, value INTEGER NOT NULL DEFAULT 0)";
env.DB.sqlite.exec(counters);
await assert.rejects(recordView(env.DB, "unseeded", "/", before, after));
assert.equal((await onRequestGet({ env })).status, 404);
assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM counters").get().n, 0);
env.DB.sqlite.exec("INSERT INTO counters VALUES ('total', 3433)");
assert.equal(await recordView(env.DB, "retry", "/", before, after + 1), 3434);
assert.equal(await recordView(env.DB, "retry", "/", after, after + 1), 3434);
assert.equal(await recordView(env.DB, "other", "/works/", after, after + 1), 3435);
assert.equal(env.DB.sqlite.prepare("SELECT SUM(views) AS n FROM pv_daily").get().n, 2);
assert.equal(env.DB.sqlite.prepare("SELECT day FROM pv_daily WHERE path = '/works/'").get().day, "2020-12-09");

function post(referer, headers = {}, requestOrigin = origin, body) {
  return onRequestPost({ env, request: new Request(requestOrigin + "/api/pageview", {
    method: "POST",
    body: body ?? JSON.stringify({ id: "00000000-0000-4000-8000-000000000000", started: Date.now() }),
    headers: {
      "content-type": "application/json", origin, referer, "sec-fetch-site": "same-origin",
      "user-agent": "Mozilla/5.0", ...headers
    }
  }) });
}
assert.equal((await post(origin + "/unknown/")).status, 400);
assert.equal((await post("https://example.com/")).status, 400);
assert.equal((await post(origin + "/", { "sec-fetch-site": "cross-site" })).status, 403);
assert.equal((await post(origin + "/", {}, "https://preview.example.com")).status, 403);
assert.equal((await post(origin + "/", {}, origin, "null")).status, 400);
assert.equal((await (await post(origin + "/", { "user-agent": "Googlebot" })).json()).count, 3435);
assert.equal((await (await post(origin + "/", { cookie: "x=1; pv_opt_out=1" })).json()).count, 3435);
assert.equal((await (await post(origin + "/?analytics=off")).json()).count, 3435);
assert.equal((await (await post(origin + "/", { "content-type": "text/plain" })).json()).count, 3435);
const attempts = await Promise.all(Array.from({ length: 10 }, () => post(origin + "/releases/")));
for (const result of attempts) assert.equal((await result.json()).count, 3436);
assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM pv_events").get().n, 1, "expired receipts cleared, retaining new receipt");

const reportUrl = origin + "/api/pageview-report";
assert.equal((await report({ env, request: new Request(reportUrl) })).status, 401);
const headers = { Authorization: "Bearer " + secret };
const result = await report({ env, request: new Request(reportUrl, { headers }) });
assert.equal(result.status, 200);
const data = await result.json();
assert.equal(data.count, 3436);
assert.equal(data.history, 3433);
assert.equal(data.tracked.views, 3);
assert.ok(data.pages.some(row => row.path === "/releases/" && row.views === 1));
const filtered = await report({ env, request: new Request(reportUrl + "?days=90&page=%2Freleases%2F", { headers }) });
assert.deepEqual((await filtered.json()).timeline, [{ day: japanDay(), views: 1 }]);
assert.equal((await report({ env, request: new Request(reportUrl + "?days=999", { headers }) })).status, 400);
console.log("PASS analytics routes, D1 migration, counter continuity, deduplication, bot/preview exclusion, and protected report");
const send = (id,kind) => post(origin+"/",{},origin,JSON.stringify({id,kind,started:Date.now()}));
for(let i=0;i<10;i++) await send(crypto.randomUUID());
const clickId=crypto.randomUUID();
for(let i=0;i<10;i++) assert.equal((await send(clickId,"stream")).status,200);
const stats=await (await report({env,request:new Request(reportUrl,{headers})})).json();
assert.equal(stats.count,3446);
assert.equal(stats.clicks[0].clicks,1);
assert.equal(stats.monthly[japanDay().slice(0,7)],11);

// The legacy MV page remains in source for recovery, but old public URLs redirect to the canonical intake.
const {onRequest:mvRedirect}=await import("../functions/_middleware.js");
for(const path of ["/korekara-mv","/korekara-mv/","/korekara-mv/index","/korekara-mv/index.html"]){const r=await mvRedirect({request:new Request(origin+path),env:{},next:()=>{throw Error("legacy form must not render");}});assert.equal(r.status,302);assert.equal(r.headers.get("Location"),"https://tsukanomarecords.pages.dev/korekara-mv/");}
