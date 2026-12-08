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

  const count = document.getElementById("page-view-count");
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
