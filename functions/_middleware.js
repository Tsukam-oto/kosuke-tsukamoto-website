import { analyticsOrigin, pageviewPath } from "../lib/pageview-routes.mjs";

export async function onRequest(context) {
  const { request, env, next } = context;
  const response = await next();
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== analyticsOrigin(env) ||
      !pageviewPath(url.pathname) || !response.ok ||
      !response.headers.get("Content-Type")?.startsWith("text/html")) {
    return response;
  }
  return new HTMLRewriter().on("head", {
    element(head) {
      head.append('<script defer src="/assets/pageview.js"></script>', { html: true });
    }
  }).transform(response);
}
