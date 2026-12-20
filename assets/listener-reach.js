/* 届く距離: public, dated platform totals, never summed across platforms. */
(() => {
  "use strict";
  const host = document.querySelector("[data-listener-reach]");
  if (!host) return;
  const list = host.querySelector("[data-reach-list]");
  if (!list) return;
  const labels = {youtube:"YouTube チャンネル登録者",tiktok:"TikTok フォロワー"};
  const scale = n => {
    if (n === 0) return "これから、少しずつ。";
    if (n < 10) return "小さな集まりほどの人数。";
    if (n < 35) return "ひとつの教室に集まるような人数。";
    if (n < 70) return "教室ひとつ分を越えて。";
    if (n < 150) return "いくつかの教室に広がるように。";
    if (n < 300) return "学年集会ほどの広がり。";
    if (n < 500) return "体育館に集まるような人数。";
    if (n < 1000) return "ひとつのホールに集まるような人数。";
    return "大きなホールに集まるような人数。";
  };
  const valid = item => item && Number.isSafeInteger(item.count) && item.count >= 0
    && typeof item.asOf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.asOf)
    && Number.isFinite(Date.parse(item.asOf)) && new Date(item.asOf).toISOString().slice(0,10) === item.asOf
    && item.asOf <= new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo"}).format(new Date());
  const element = (tag, cls, value) => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = value;
    return el;
  };
  fetch("/assets/site-activity.json", {cache:"no-cache", credentials:"same-origin"})
    .then(r => { if (!r.ok) throw Error("reach unavailable"); return r.json(); })
    .then(data => {
      if (data.schema !== 1) return;
      const rows = document.createDocumentFragment();
      for (const key of ["youtube","tiktok"]) {
        const item = data.reach?.[key];
        if (!valid(item)) continue;
        const n = item.count;
        const row = document.createElement("div");
        row.className = "listener-reach-row";
        row.append(element("p","listener-reach-platform",labels[key]),element("p","listener-reach-phrase",scale(n)),element("p","listener-reach-count",n.toLocaleString("ja-JP")+"人"));
        if (n > 0) {
          let unit = 1;
          while (Math.ceil(n/unit) > 100) unit *= 10;
          const icons = Math.ceil(n/unit);
          const grid = document.createElement("div");
          grid.className = "listener-reach-people";
          grid.setAttribute("aria-hidden","true");
          for (let i=0;i<icons;i++) {
            const icon = document.createElement("span");
            icon.className = "listener-reach-person";
            if ((i+1)*unit > n) icon.classList.add("is-partial");
            grid.appendChild(icon);
          }
          row.append(grid);
          if (unit > 1) row.append(element("p","listener-reach-date","1人型＝"+unit.toLocaleString("ja-JP")+"人（端数は薄く表示）"));
        }
        row.append(element("p","listener-reach-date",item.asOf.replaceAll("-",".")+" 確認"));
        rows.append(row);
      }
      if (rows.childNodes.length) {
        list.replaceChildren(rows);
        list.hidden = false;
        host.querySelector("[data-reach-empty]").hidden = true;
      }
    }).catch(() => {});
})();
