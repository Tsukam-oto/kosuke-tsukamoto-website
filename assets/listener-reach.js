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
  function duration(seconds) {
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    if (days >= 365) return Math.floor(days / 365) + "年 " + (days % 365) + "日";
    if (days >= 7) return Math.floor(days / 7) + "週 " + (days % 7) + "日";
    if (days) return days + "日 " + (hours % 24) + "時間";
    if (!minutes && seconds) return "1分未満";
    return (hours ? hours + "時間 " : "") + (minutes % 60) + "分";
  }
  function renderWatchTime(data) {
    const section = host.querySelector("[data-watch-time]");
    if (!section) return;
    for (const [key, label] of [["youtube", "YouTube"], ["tiktok", "TikTok"]]) {
      const record = data.watchTime?.[key];
      if (!valid({count: record?.seconds, asOf: record?.through})) continue;
      const row = element("p", "watch-source", "");
      row.append(element("strong", "watch-value", (record.method==="youtube-studio" ? "約" : "") + duration(record.seconds)));
      row.append(element("span", "watch-platform", label));
      const dates = host.querySelector("[data-watch-dates]");
      if (dates) dates.append(element("small", "watch-date", label + "：" + (typeof record.from==="string" ? record.from.replaceAll("-", ".") + "〜" : "") + record.through.replaceAll("-", ".") + " 累計" + (record.method==="youtube-studio" ? "（YouTube Studio）" : "")));
      section.querySelector("[data-watch-list]").append(row);
      section.hidden = false;
    }
  }
  fetch("/assets/site-activity.json", {cache:"no-cache", credentials:"same-origin"})
    .then(r => { if (!r.ok) throw Error("reach unavailable"); return r.json(); })
    .then(data => {
      if (data.schema !== 1) return;
      renderWatchTime(data);
      const rows = document.createDocumentFragment();
      for (const key of ["youtube","tiktok"]) {
        const item = data.reach?.[key];
        if (!valid(item)) continue;
        const n = item.count;
        const row = document.createElement("div");
        row.className = "listener-reach-row";
        row.append(element("p","listener-reach-platform",labels[key]),element("p","listener-reach-phrase",scale(n)),element("p","listener-reach-count",n.toLocaleString("ja-JP")+"人"));
        const dates = host.querySelector("[data-reach-dates]");
        const date = element("small","listener-reach-date",labels[key]+"："+item.asOf.replaceAll("-",".")+" 確認");
        if (dates) dates.append(date); else row.append(date);
        rows.append(row);
      }
      if (rows.childNodes.length) {
        const phrases = [...rows.querySelectorAll(".listener-reach-phrase")];
        if (phrases.length === 2 && phrases[0].textContent === phrases[1].textContent) {
          list.replaceChildren(element("p","listener-reach-phrase",phrases[0].textContent),rows);
          phrases.forEach(phrase => phrase.remove());
        } else {
          list.replaceChildren(rows);
        }
        list.hidden = false;
        host.querySelector("[data-reach-empty]").hidden = true;
      }
    }).catch(() => {});
})();
