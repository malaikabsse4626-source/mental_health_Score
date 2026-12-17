(async function () {
  const { api, h, $, boot, fmtDate, fmtNum, fmtMin, notice, clear } = App;
  await boot({ active: "dashboard" });
  const d = await api("/dashboard");
  $("#hello").textContent = d.name ? `Hello, ${d.name}` : "Your day";
  $("#date").textContent = fmtDate(d.today, true);
  $("#nt").replaceWith(notice());
  d.guidance.forEach((g) => $("#guide").append(h("div", { class: "note " + (g.level === "support" ? "support" : ""), role: g.level === "support" ? "alert" : "status" }, g.message)));
  const root = clear($("#cards"));
  const card = (title, ...kids) => { const c = h("section", { class: "card", "aria-label": title }, h("h2", {}, title), ...kids); root.append(c); return c; };
  const kv = (k, v) => h("div", { class: "kv" }, h("span", { class: "muted" }, k), h("strong", {}, v));
  const meter = (v, max) => h("div", { class: "meter", role: "img", "aria-label": `${fmtNum(v)} of ${max}` }, h("i", {}));

  // Today
  const t = card("Today's check-in");
  if (d.checked_in_today) {
    t.append(h("p", {}, h("span", { class: "pill" }, "Done"), " You checked in today."), h("a", { class: "btn", href: "checkin.html" }, "Edit today"));
  } else {
    t.append(h("p", { class: "muted" }, "Not done yet. It takes about a minute."), h("a", { class: "btn primary", href: "checkin.html" }, "Check in now"));
  }
  t.append(h("p", { class: "small muted" }, d.streak ? `${d.streak}-day streak` : "Start a streak with today's entry."));

  // Score
  const sc = card("Current score");
  if (d.current_score) {
    sc.append(h("div", { class: "score" }, h("span", { class: "big" }, fmtNum(d.current_score.value)), h("span", { class: "muted" }, "out of 10")),
      h("p", { class: "small muted" }, "Recorded " + fmtDate(d.current_score.date, true)));
  } else sc.append(h("p", { class: "empty" }, "No score yet."));

  // Mood and stress
  const ms = card("Mood and stress, last 7 days");
  const L = { mood: "Mood (higher is better)", stress: "Stress (higher is heavier)", anxiety: "Anxiety (higher is heavier)", energy: "Energy (higher is more)" };
  Object.entries(L).forEach(([k, label]) => { const v = d.mood_stress[k]; ms.append(h("div", {}, kv(label, v == null ? "–" : fmtNum(v) + " / 5"), v == null ? null : meter(v, 5))); });
  const mi = ms.querySelectorAll(".meter i"); let i = 0; Object.keys(L).forEach((k) => { const v = d.mood_stress[k]; if (v != null) { mi[i].className = "w" + Math.round((v / 5) * 20) * 5; i++; } });

  // Sleep
  const sl = card("Sleep");
  sl.append(kv("Average sleep (7 days)", d.sleep.avg_hours_7d == null ? "–" : fmtNum(d.sleep.avg_hours_7d) + " h"),
    kv("Your goal", d.sleep.goal_hours + " h"), kv("Nights meeting goal", d.sleep.nights_logged ? `${d.sleep.nights_met_goal} of ${d.sleep.nights_logged}` : "–"),
    kv("Sleep quality (7 days)", d.sleep.avg_quality_7d == null ? "–" : fmtNum(d.sleep.avg_quality_7d) + " / 5"));

  // Activity
  const ac = card("Activities");
  const AL = [["study_minutes", "Study"], ["work_minutes", "Work"], ["exercise_minutes", "Exercise"], ["screen_minutes", "Screen time"], ["social_minutes", "Social"], ["break_minutes", "Breaks"]];
  ac.append(h("p", { class: "small muted" }, "Today, and your daily average over 7 days"));
  AL.forEach(([k, l]) => ac.append(kv(l, `${fmtMin(d.activity.today[k])}  ·  avg ${fmtMin(d.activity.avg_7d[k])}`)));
  ac.append(h("a", { class: "btn", href: "activities.html" }, "Add activities"));

  // Apps
  const ap = card("Connected app usage (7 days)");
  if (!d.apps.length) ap.append(h("p", { class: "muted" }, "No apps connected. This is optional."), h("a", { class: "btn", href: "connections.html" }, "Manage connections"));
  else { d.apps.forEach((a) => ap.append(kv(a.provider[0].toUpperCase() + a.provider.slice(1) + (a.status !== "connected" ? ` (${a.status})` : ""), `${fmtMin(a.minutes)} · ${a.sessions} opens`))); ap.append(h("a", { class: "btn", href: "connections.html" }, "Manage connections")); }

  // Recent changes
  const rc = card("Recent changes", h("p", { class: "small muted" }, "Last 7 days compared with the 7 days before"));
  const any = d.recent_changes.filter((c) => c.delta != null);
  if (!any.length) rc.append(h("p", { class: "muted" }, "Needs entries in both weeks."));
  any.forEach((c) => rc.append(h("div", { class: "kv" }, h("span", {}, c.label), h("span", { class: "delta " + (c.better == null ? "" : c.better ? "up" : "down") }, (c.delta > 0 ? "+" : "") + fmtNum(c.delta, 2) + (c.delta > 0 ? " ▲" : c.delta < 0 ? " ▼" : "")))));

  // Missing
  const mx = card("Missing entries");
  if (!d.missing_days.length) mx.append(h("p", {}, h("span", { class: "pill" }, "All caught up"), " Nothing missing in the last 14 days."));
  else { mx.append(h("p", { class: "small muted" }, `${d.missing_days.length} days in the last 14 have no check-in. Tap a day to fill it in.`), h("div", { class: "chips" }, d.missing_days.map((x) => h("a", { class: "btn chip", href: "checkin.html?date=" + x }, fmtDate(x))))); }

  // Trends
  const tr = h("section", { class: "card span2", "aria-label": "Trends" }, h("h2", {}, "Score trends"));
  const tabs = h("div", { class: "tabs", role: "tablist" });
  const chart = h("div");
  const views = {
    "30 days": () => Charts.line(chart, { labels: d.trend_daily.map((x) => fmtDate(x.date)), series: [{ name: "Score", values: d.trend_daily.map((x) => x.value) }], yMin: 0, yMax: 10, title: "Daily score, last 30 days" }),
    "Weekly": () => Charts.bars(chart, { items: d.trend_weekly.map((w) => ({ label: fmtDate(w.start), value: w.avg, note: w.n + " days" })), yMax: 10, title: "Weekly average score" }),
    "Monthly": () => Charts.bars(chart, { items: d.trend_monthly.map((m) => ({ label: m.month, value: m.avg, note: m.n + " days" })), yMax: 10, title: "Monthly average score" }),
  };
  Object.keys(views).forEach((name, i) => {
    const b = h("button", { type: "button", role: "tab", "aria-selected": String(i === 0), onclick: () => { [...tabs.children].forEach((x) => x.setAttribute("aria-selected", "false")); b.setAttribute("aria-selected", "true"); views[name](); } }, name);
    tabs.append(b);
  });
  tr.append(tabs, chart, h("a", { class: "btn", href: "reports.html" }, "See full reports"));
  root.append(tr); views["30 days"]();
})();
