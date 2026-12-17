(async function () {
  const { api, h, $, boot, fmtDate, fmtNum, notice, clear, toast } = App;
  await boot({ active: "reports" });
  $("#nt").replaceWith(notice());
  async function run() {
    const r = await api("/reports?days=" + $("#days").value);
    clear($("#guide"));
    r.guidance.forEach((g) => $("#guide").append(h("div", { class: "note " + (g.level === "support" ? "support" : ""), role: g.level === "support" ? "alert" : "status" }, g.message)));
    const out = clear($("#out"));
    const card = (title, wide, ...kids) => { const c = h("section", { class: "card" + (wide ? " span2" : ""), "aria-label": title }, h("h2", {}, title), ...kids); out.append(c); return c; };
    const labels = r.daily.map((d) => fmtDate(d.date));
    const col = (k) => r.daily.map((d) => d[k]);

    const sum = card("Summary", false, h("div", { class: "kv" }, h("span", { class: "muted" }, "Days with a check-in"), h("strong", {}, `${r.days_with_checkin} of ${r.days}`)),
      h("div", { class: "kv" }, h("span", { class: "muted" }, "Last 14 days average"), h("strong", {}, fmtNum(r.baseline.recent_avg) + (r.baseline.recent_avg == null ? "" : " / 10"))),
      h("div", { class: "kv" }, h("span", { class: "muted" }, "Your usual level before that"), h("strong", {}, fmtNum(r.baseline.baseline_avg) + (r.baseline.baseline_avg == null ? "" : " / 10"))));
    card("Personal baseline", false, h("p", {}, r.baseline.message), h("p", { class: "small muted" }, `Based on ${r.baseline.recent_n} recent and ${r.baseline.baseline_n} earlier days.`));

    const a = card("Daily score", true).appendChild(h("div")); Charts.line(a, { labels, series: [{ name: "Overall score", values: col("overall_score") }], yMax: 10, title: "Daily overall score" });
    const w = card("Weekly average score").appendChild(h("div")); Charts.bars(w, { items: r.weekly.overall_score.map((x) => ({ label: fmtDate(x.start), value: x.avg, note: x.n + " days" })), yMax: 10, title: "Weekly average score" });
    const m = card("Monthly average score").appendChild(h("div")); Charts.bars(m, { items: r.monthly.overall_score.map((x) => ({ label: x.month, value: x.avg, note: x.n + " days" })), yMax: 10, title: "Monthly average score" });
    const ms = card("Mood and stress changes", true).appendChild(h("div")); Charts.line(ms, { labels, series: [{ name: "Mood", values: col("mood") }, { name: "Stress", values: col("stress") }, { name: "Anxiety", values: col("anxiety") }], yMin: 0, yMax: 5, title: "Mood, stress and anxiety (1 to 5)" });

    card("What goes with what", true, h("p", { class: "muted small" }, "Each chart shows one dot per day. The sentence under it describes a possible association in your own data."));
    r.relationships.forEach((x) => {
      const c = card(x.label + " and your score", false);
      Charts.scatter(c.appendChild(h("div")), { points: x.points, xLabel: x.label, yLabel: "Overall score", yMax: 10 });
      c.append(h("p", { class: "small" }, h("strong", {}, x.r == null ? "" : `r = ${x.r} (${x.strength}, ${x.n} days). `), x.text));
    });
    const sl = card("Sleep over time", false).appendChild(h("div")); Charts.line(sl, { labels, series: [{ name: "Sleep (hours)", values: col("sleep_hours") }], yMax: 12, title: "Hours of sleep" });
    const sc = card("Screen time over time", false).appendChild(h("div")); Charts.line(sc, { labels, series: [{ name: "Screen time (min)", values: col("screen_minutes") }], title: "Screen time in minutes" });
    card("How to read this", true, h("p", { class: "small" }, r.notice), h("p", { class: "small muted" }, "Correlation (r) runs from -1 to 1. Near 0 means little pattern. A pattern across a few weeks of one person's entries can easily be coincidence."));
  }
  $("#days").onchange = () => run().catch((e) => toast(e.message, true));
  await run();
})();
