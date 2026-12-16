import { analyticsOrigin, pageviewPath } from "../../lib/pageview-routes.mjs";
import { japanDay, recordView, totalQuery } from "../../lib/pageview-store.mjs";

const bot = /bot\b|crawler|spider|headless|lighthouse|preview|monitoring|slurp|curl|wget/i;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const maxAge = 15 * 60 * 1000;

export function json(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
  });
}

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ error: "d1_binding_missing" }, 503);
  try {
    const row = await env.DB.prepare(totalQuery).first();
    if (!Number.isSafeInteger(row?.count)) return json({ error: "counter_not_initialized" }, 404);
    return json(row);
  } catch (error) {
    console.error("D1 pageview read failed", error);
    return json({ error: "counter_read_failed" }, 503);
  }
}

export async function onRequestPost({ env, request }) {
  const url = new URL(request.url);
  const headers = request.headers;
  const origin = analyticsOrigin(env);
  // Old cached clients can still show the public count without bypassing deduplication.
  if (!/^application\/json(?:;|$)/i.test(headers.get("content-type") || "")) {
    return onRequestGet({ env });
  }
  if (url.origin !== origin || headers.get("origin") !== origin ||
      (headers.has("sec-fetch-site") && headers.get("sec-fetch-site") !== "same-origin")) {
    return json({ error: "origin_not_allowed" }, 403);
  }
  let referer;
  try {
    referer = new URL(headers.get("referer") || "");
  } catch {
    return json({ error: "page_not_allowed" }, 400);
  }
  const path = referer?.origin === origin && pageviewPath(referer.pathname);
  if (!path) return json({ error: "page_not_allowed" }, 400);
  const userAgent = headers.get("user-agent");
  if (!userAgent || bot.test(userAgent) || request.cf?.botManagement?.verifiedBot ||
      referer.searchParams.get("analytics") === "off" ||
      headers.get("cookie")?.split(/;\s*/).includes("pv_opt_out=1")) {
    return onRequestGet({ env });
  }
  if (!env.DB) return json({ error: "d1_binding_missing" }, 503);
  let event;
  try {
    if (Number(headers.get("content-length")) > 128) return json({ error: "invalid_event" }, 400);
    const body = await request.text();
    if (body.length > 128) return json({ error: "invalid_event" }, 400);
    event = JSON.parse(body);
  } catch {
    return json({ error: "invalid_event" }, 400);
  }

  const now = Date.now();
  if (typeof event?.id !== "string" || !uuid.test(event.id) ||
      !Number.isSafeInteger(event.started) || event.started < now - maxAge ||
      event.started > now + 60_000) {
    return json({ error: "invalid_event" }, 400);
  }

  try {
    if (event.kind !== undefined) {
      if (!["stream", "booth", "site", "site_music", "site_scores", "site_films", "site_education", "site_ep", "site_about", "site_contact", "site_article"].includes(event.kind)) return json({error:"invalid_event"},400);
      await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS click_events(id TEXT PRIMARY KEY, day TEXT NOT NULL,path TEXT NOT NULL,kind TEXT NOT NULL)"),
        env.DB.prepare("INSERT OR IGNORE INTO click_events VALUES(?,?,?,?)").bind(event.id,japanDay(now),path,event.kind)
      ]);
      return json({ok:true});
    }
    const count = await recordView(env.DB, event.id, path, now, now + maxAge + 60_000);
    return json({ count });
  } catch (error) {
    console.error("D1 pageview write failed", error);
    return json({ error: "counter_write_failed" }, 503);
  }
}
