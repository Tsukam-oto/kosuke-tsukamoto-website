import { analyticsOrigin, pageviewPath } from "../lib/pageview-routes.mjs";

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  if (["GET","HEAD"].includes(request.method) && ["/korekara-mv","/korekara-mv/","/korekara-mv/index","/korekara-mv/index.html"].includes(url.pathname)) {
    return new Response(null,{status:302,headers:{Location:"https://tsukanomarecords.pages.dev/korekara-mv/","Cache-Control":"no-store"}});
  }
  const response = await next();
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
