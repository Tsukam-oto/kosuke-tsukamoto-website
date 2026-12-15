import { json } from "./pageview.js";
import { analyticsOrigin, pageviewPath } from "../../lib/pageview-routes.mjs";
import { isMissingTable, japanDay, totalQuery } from "../../lib/pageview-store.mjs";

const periods = new Set([30, 90, 365]);

async function authorized(request, secret) {
  const header = request.headers.get("Authorization") || "";
  if (secret.length < 32 || !header.startsWith("Bearer ") || header.length > 512) return false;
  const encoder = new TextEncoder();
  const digest = async value => new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
  const [expected, actual] = await Promise.all([digest(secret), digest(header.slice(7))]);
  return expected.reduce((diff, byte, i) => diff | (byte ^ actual[i]), 0) === 0;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  if (url.origin !== analyticsOrigin(env)) return json({ error: "not_found" }, 404);
  if (!env.ANALYTICS_ADMIN_TOKEN || !await authorized(request, env.ANALYTICS_ADMIN_TOKEN)) {
    return json({ error: "unauthorized" }, 401);
  }
  if (!env.DB) return json({ error: "d1_binding_missing" }, 503);

  const days = Number(url.searchParams.get("days") || 30);
  const path = url.searchParams.get("page") || "";
  if (!periods.has(days) || (path && pageviewPath(path) !== path)) {
    return json({ error: "invalid_filter" }, 400);
  }
  const now = Date.now();
  const from = japanDay(now - (days - 1) * 86_400_000);
  const to = japanDay(now);
  try {
    let clicks = [];
    try {
      const result = await env.DB.prepare("SELECT day,path,kind,COUNT(*) AS clicks FROM click_events WHERE day BETWEEN ? AND ? AND (? IS NULL OR path=?) GROUP BY day,path,kind ORDER BY day").bind(from,to,path||null,path||null);
      const [rows] = await env.DB.batch([result]);
      clicks = rows.results;
    } catch(error) {
      if (!isMissingTable(error,"click_events")) throw error;
    }
    const trend = env.DB.prepare(path
      ? "SELECT day, views FROM pv_daily WHERE day BETWEEN ? AND ? AND path = ? ORDER BY day"
      : "SELECT day, SUM(views) AS views FROM pv_daily WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day");
    const [total, tracking, pages, timeline] = await env.DB.batch([
      env.DB.prepare(totalQuery),
      env.DB.prepare("SELECT started_at AS startedAt, views FROM pv_tracking WHERE id = 1"),
      env.DB.prepare(`SELECT path, SUM(views) AS views FROM pv_daily
        WHERE day BETWEEN ? AND ? GROUP BY path ORDER BY views DESC, path`).bind(from, to),
      path ? trend.bind(from, to, path) : trend.bind(from, to)
    ]);
    const count = total.results[0]?.count;
    const tracked = tracking.results[0];
    if (!Number.isSafeInteger(count) || !tracked || count < tracked.views) {
      return json({ error: "counter_read_failed" }, 503);
    }
    return json({
      count, history: count - tracked.views, tracked, from, to,
      clicks, monthly: timeline.results.reduce((months,row) => {
        const key = row.day.slice(0,7);
        months[key] = (months[key] || 0) + row.views;
        return months;
      }, {}),
      pages: pages.results, timeline: timeline.results
    });
  } catch (error) {
    if (isMissingTable(error, "pv_tracking") || isMissingTable(error, "pv_daily")) {
      const total = await env.DB.prepare(totalQuery).first().catch(() => null);
      if (Number.isSafeInteger(total?.count)) {
        return json({ count: total.count, history: total.count, tracked: null, from, to, pages: [], timeline: [] });
      }
    }
    console.error("D1 pageview report failed", error);
    return json({ error: "counter_read_failed" }, 503);
  }
}
