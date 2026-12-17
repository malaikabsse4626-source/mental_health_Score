(async function () {
  const { api, h, $, boot, toast, fmtDate, fmtNum, download, clear } = App;
  const me = await boot({ active: "admin", roles: ["admin", "researcher"] });
  const root = $("#root");
  const card = (t, wide, ...k) => h("section", { class: "card" + (wide ? " span2" : ""), "aria-label": t }, h("h2", {}, t), ...k);
  const grid = () => h("div", { class: "grid g2" });
  const pct = (v) => (v == null ? "–" : Math.round(v * 100) + "%");

  async function summary() {
    const s = await api("/research/summary?days=30");
    const g = grid(); root.replaceChildren(g);
    const c = s.consents;
    g.append(card("Consent status", false, ...[["Accounts", c.accounts], ["Agreed to research", c.research_consent], ["Agreed to model training", c.training_consent], ["Withdrew research consent", c.withdrawn], ["Eligible for training", c.eligible_for_training]].map(([k, v]) => h("div", { class: "kv" }, h("span", { class: "muted" }, k), h("strong", {}, v))), h("p", { class: "hint" }, `Nothing is shown unless at least ${c.min_group_size} people have agreed.`)));
    if (s.suppressed) { g.append(card("Aggregates hidden", false, h("p", { class: "note" }, s.message))); return; }
    g.append(card("Overview (30 days)", false, h("div", { class: "kv" }, h("span", { class: "muted" }, "People included"), h("strong", {}, s.people)), h("div", { class: "kv" }, h("span", { class: "muted" }, "Check-in days"), h("strong", {}, s.checkin_days)), h("div", { class: "kv" }, h("span", { class: "muted" }, "Average daily completion"), h("strong", {}, pct(s.avg_completion)))));
    const a0 = card("Daily check-in completion rate", true); g.append(a0); const a = a0.appendChild(h("div"));
    Charts.line(a, { labels: s.completion.map((x) => fmtDate(x.date)), series: [{ name: "Completion", values: s.completion.map((x) => x.rate * 100) }], yMax: 100, unit: "%", title: "Daily completion rate" });
    const b0 = card("Average score by week", true); g.append(b0); const b = b0.appendChild(h("div"));
    Charts.bars(b, { items: s.score_trend.map((x) => ({ label: fmtDate(x.week_start), value: x.avg_score, note: x.people + " people" })), yMax: 10, title: "Average score by week" });
    g.append(card("Data quality and missing values", true, h("div", { class: "tablewrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Question", "Answered", "Missing"].map((x) => h("th", {}, x)))), h("tbody", {}, s.quality.map((q) => h("tr", {}, h("td", {}, q.label), h("td", {}, q.answered), h("td", {}, pct(q.missing_rate)))))))));
    g.append(card("Model-training eligibility", true, ...s.eligibility_reasons.map((r) => h("div", { class: "kv" }, h("span", {}, r.note), h("strong", {}, r.people + (r.people === 1 ? " person" : " people"))))));
  }
  async function subjects() {
    const rows = await api("/research/subjects");
    root.replaceChildren(card("Pseudonymised participants", false, h("div", { class: "tablewrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Code", "Research", "Training", "Days", "Complete", "Eligible", "Note"].map((x) => h("th", {}, x)))),
      h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, r.pseudonym), h("td", {}, r.research_consent ? "Yes" : "No"), h("td", {}, r.training_consent ? "Yes" : "No"), h("td", {}, r.days_recorded), h("td", {}, pct(r.completeness)), h("td", {}, r.eligible ? "Yes" : "No"), h("td", {}, r.note))))))));
  }
  async function records() {
    const rows = await api("/research/records?limit=100");
    root.replaceChildren(card("Anonymised records (latest 100)", false, h("p", { class: "hint" }, "Calendar dates are reduced to month and weekday. Notes are never included."), h("div", { class: "tablewrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Code", "Month", "Day", "Category", "Value", "Source"].map((x) => h("th", {}, x)))),
      h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, r.pseudonym), h("td", {}, r.month), h("td", {}, r.weekday), h("td", {}, r.category), h("td", {}, r.value), h("td", {}, r.source))))))));
  }
  function exportTab() {
    const btn = (label, scope) => h("button", { type: "button", class: "primary", onclick: () => download("/research/export?scope=" + scope, `dataset_${scope}.csv`).then(() => toast("Exported")).catch((e) => toast(e.message, true)) }, label);
    root.replaceChildren(card("Dataset export", false, h("p", {}, "One row per participant and day. Columns: random code, day index, weekday, month, every check-in and activity value, how many were answered, and the average of the previous 7 days' scores (earlier days only)."),
      h("p", { class: "small muted" }, "Missing answers are left blank, never filled with invented values. Names, emails, notes and calendar dates are not included. People who withdrew are excluded."),
      h("div", { class: "row" }, btn("Download research dataset", "research"), btn("Download training-eligible dataset", "training"))));
  }
  async function audit() {
    const o = await api("/research/admin/overview");
    root.replaceChildren(card("Accounts by role", false, ...Object.entries(o.users_by_role).map(([k, v]) => h("div", { class: "kv" }, h("span", {}, k), h("strong", {}, v)))),
      h("div", { class: "gap" }), card("Audit log (latest 60)", false, h("p", { class: "hint" }, "Shows who did what. Never the content of a record."), h("div", { class: "tablewrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["When", "User id", "Role", "Action"].map((x) => h("th", {}, x)))),
        h("tbody", {}, o.audit.map((a) => h("tr", {}, h("td", {}, new Date(a.at).toLocaleString()), h("td", {}, a.user_id ?? "–"), h("td", {}, a.role), h("td", {}, a.action.replace(/_/g, " ")))))))));
  }
  const TABS = [["Summary", summary], ["Participants", subjects], ["Records", records], ["Export", exportTab]];
  if (me.role === "admin") TABS.push(["Audit log", audit]);
  const tabs = $("#tabs");
  TABS.forEach(([name, fn], i) => {
    const b = h("button", { type: "button", role: "tab", "aria-selected": String(i === 0), onclick: async () => { [...tabs.children].forEach((x) => x.setAttribute("aria-selected", "false")); b.setAttribute("aria-selected", "true"); try { await fn(); } catch (e) { root.replaceChildren(h("div", { class: "note warn", role: "alert" }, e.message)); } } }, name);
    tabs.append(b);
  });
  try { await summary(); } catch (e) { root.replaceChildren(h("div", { class: "note warn", role: "alert" }, e.message)); }
})();
