(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const form = byId("analytics-login");
  const password = byId("analytics-token");
  const report = byId("report");
  const status = byId("report-status");
  const days = byId("report-days");
  const period = byId("report-period");
  const page = byId("report-page");
  const numbers = new Intl.NumberFormat("ja-JP");
  const dayMs = 86_400_000;
  let token = "";
  let data;
  let pending;

  function addRow(table, label, views) {
    const row = table.insertRow();
    row.insertCell().textContent = label;
    row.insertCell().textContent = numbers.format(views);
  }

  function bucket(day) {
    if (period.value === "month") return day.slice(0, 7);
    if (period.value === "day") return day;
    const date = new Date(day + "T00:00:00Z");
    const daysSinceMonday = (date.getUTCDay() + 6) % 7;
    return new Date(+date - daysSinceMonday * dayMs).toISOString().slice(0, 10);
  }

  function renderTimeline() {
    const table = byId("report-timeline");
    table.replaceChildren();
    const recorded = new Map(data.timeline.map(row => [row.day, row.views]));
    const breakdown = new Map();
    // Dates before the first recorded period have no usable breakdown.
    const start = data.tracked ? new Date(Date.parse(data.tracked.startedAt) + 9 * 3600_000).toISOString().slice(0, 10) : null;
    if (start) {
      const first = Date.parse(data.from > start ? data.from : start);
      for (let time = first; time <= Date.parse(data.to); time += dayMs) {
        const day = new Date(time).toISOString().slice(0, 10);
        const label = bucket(day);
        breakdown.set(label, (breakdown.get(label) || 0) + (recorded.get(day) || 0));
      }
    }
    for (const [label, views] of [...breakdown].reverse()) {
      addRow(table, period.value === "week" ? label + " 週" : label, views);
    }
    byId("report-summary").textContent = breakdown.size
      ? numbers.format([...breakdown.values()].reduce((sum, value) => sum + value, 0)) + " PV"
      : "この期間の内訳はまだありません。";
  }

  function render() {
    byId("report-total").textContent = numbers.format(data.count);
    byId("report-legacy").textContent = numbers.format(data.history);
    byId("report-tracked").textContent = data.tracked ? numbers.format(data.tracked.views) : "—";
    byId("report-note").textContent = data.tracked
      ? "内訳の集計開始 " + new Date(data.tracked.startedAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }) + "（日本時間）。週・月の端は選択期間内の日数分です。"
      : "最初の閲覧が記録されると、ページ別・日別の内訳が表示されます。";

    const selected = page.value;
    page.replaceChildren(new Option("全ページ", ""));
    const pages = byId("report-pages");
    pages.replaceChildren();
    for (const row of data.pages) {
      page.add(new Option(row.path === "/" ? "トップページ" : row.path, row.path));
      addRow(pages, row.path, row.views);
    }
    // Keep the selection when a narrower date range has no views for this page.
    if (selected && !data.pages.some(row => row.path === selected)) page.add(new Option(selected, selected));
    page.value = selected;
    byId("report-empty-pages").hidden = data.pages.length > 0;
    renderTimeline();
  }

  function logout() {
    pending?.abort();
    token = "";
    data = undefined;
    report.hidden = true;
    form.hidden = false;
    status.textContent = "";
    password.focus();
  }

  async function load() {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    status.textContent = "読み込み中…";
    const query = new URLSearchParams({ days: days.value, page: page.value });
    try {
      const response = await fetch("/api/pageview-report?" + query, {
        cache: "no-store", signal: controller.signal, headers: { Authorization: "Bearer " + token }
      });
      if (response.status === 401) {
        logout();
        status.textContent = "管理用トークンを確認してください。";
        return;
      }
      if (!response.ok) throw new Error("Report unavailable");
      const result = await response.json();
      if (controller.signal.aborted) return;
      data = result;
      render();
      status.textContent = "";
      form.hidden = true;
      report.hidden = false;
    } catch {
      if (!controller.signal.aborted) status.textContent = "最新の集計を取得できませんでした。時間をおいて再度お試しください。";
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    token = password.value.trim();
    password.value = "";
    load();
  });
  byId("report-logout").addEventListener("click", logout);
  for (const field of [days, page]) field.addEventListener("change", load);
  period.addEventListener("change", () => { if (data) renderTimeline(); });
})();
