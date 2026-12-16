(() => {
  "use strict";
  if (document.documentElement.dataset.pageviewStarted) return;
  document.documentElement.dataset.pageviewStarted = "1";

  const params = new URLSearchParams(location.search);
  if (params.get("analytics") === "off" || params.get("analytics") === "on") {
    const enabled = params.get("analytics") === "on";
    document.cookie = "pv_opt_out=" + (enabled ? "0" : "1") +
      "; Path=/; Max-Age=" + (enabled ? "0" : "31536000") + "; SameSite=Lax; Secure";
  }

  let count = document.getElementById("page-view-count");
  if (!count) {
    const metric = document.createElement("small");
    metric.style.cssText = "display:block;padding:1rem 5%;font:13px/1.6 sans-serif";
    metric.textContent = "累計PV（ページ閲覧回数） ";
    count = document.createElement("span");
    count.textContent = "未取得";
    metric.append(count);
    (document.querySelector("footer") || document.body).append(metric);
  }
  count.title = "累計PV（ページ閲覧回数）";
  const updateCount = async (options = {}) => {
    try {
      const response = await fetch("/api/pageview", { cache: "no-store", ...options });
      if (!response.ok) throw new Error("Analytics unavailable");
      const data = await response.json();
      if (count && Number.isSafeInteger(data.count)) count.textContent = data.count.toLocaleString("ja-JP");
    } catch {
      // Preserve the public total if recording fails. A failed GET needs no retry.
      if (options.method === "POST" && count) updateCount();
    }
  };

  if (params.get("analytics") === "off" ||
      document.cookie.split(/;\s*/).includes("pv_opt_out=1") ||
      navigator.webdriver || !crypto.randomUUID) {
    if (count) updateCount();
    return;
  }

  document.addEventListener("click", e => {
    const link = e.target.closest?.("a[href]");
    if (!link || !e.isTrusted || !/^https?:$/.test(link.protocol) || link.origin === location.origin) return;
    const host = link.hostname;
    const kind = host === "tsukanomarecords.booth.pm" ? "booth"
      : ["tsukanomarecords.pages.dev","kosuke-tsukamoto-website.pages.dev"].includes(host) ? ({
        "/music/": "site_music",
        "/releases/": "site_music",
        "/scores/": "site_scores",
        "/works/": "site_scores",
        "/films/": "site_films",
        "/lyric-clips/": "site_films",
        "/education/": "site_education",
        "/music-education/": "site_education",
        "/music/first-ep/": "site_ep",
        "/releases/2026-11-22/": "site_ep",
        "/about/": "site_about",
        "/profile/": "site_about",
        "/contact/": "site_contact",
        "/releases/2026-12-18-records/": "site_article"
}[link.pathname] || "site")
      : ["link-map.jp","linkco.re","music.apple.com","open.spotify.com","music.youtube.com","music.amazon.co.jp"].includes(host) ? "stream" : null;
    if (kind) fetch("/api/pageview",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},
      body:JSON.stringify({kind,id:crypto.randomUUID(),started:Date.now()})}).catch(()=>{});
  }, true);

  function recordWhenVisible() {
    if (document.visibilityState !== "visible" || document.prerendering) return;
    document.removeEventListener("visibilitychange", recordWhenVisible);
    document.removeEventListener("prerenderingchange", recordWhenVisible);
    updateCount({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: crypto.randomUUID(), started: Date.now() }),
      keepalive: true
    });
  }
  document.addEventListener("visibilitychange", recordWhenVisible);
  document.addEventListener("prerenderingchange", recordWhenVisible);
  recordWhenVisible();
})();
