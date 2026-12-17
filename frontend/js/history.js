(async function () {
  const { api, h, $, boot, toast, fmtDate, fmtNum, download, confirmDialog, clear, notice, todayStr, addDays } = App;
  await boot({ active: "history" });
  $("#nt").replaceWith(notice());
  const CATS = {
    mental: { overall_score: ["Overall score", 1, 10], mood: ["Mood", 1, 5], stress: ["Stress", 1, 5], anxiety: ["Anxiety", 1, 5], energy: ["Energy", 1, 5], sleep_quality: ["Sleep quality", 1, 5], work_pressure: ["Study or work pressure", 1, 5], social_interaction: ["Social interaction", 1, 5], physical_activity: ["Physical activity", 1, 5] },
    activity: { study_minutes: ["Study time", 0, 1440], work_minutes: ["Work time", 0, 1440], exercise_minutes: ["Exercise", 0, 1440], sleep_hours: ["Sleep", 0, 24], screen_minutes: ["Screen time", 0, 1440], social_minutes: ["Social interaction (min)", 0, 1440], entertainment_minutes: ["Entertainment", 0, 1440], break_minutes: ["Breaks", 0, 1440], other_minutes: ["Other activities", 0, 1440] },
    imported: { usage_minutes: ["Time in app", 0, 1440], sessions: ["Sessions opened", 0, 5000], peak_hour: ["Busiest hour", 0, 23] },
  };
  const kindSel = $("#kind"), catSel = $("#cat");
  function fillCats() {
    const k = kindSel.value; clear(catSel).append(h("option", { value: "" }, "Any"));
    (k === "all" ? Object.keys(CATS) : [k]).forEach((kk) => Object.entries(CATS[kk]).forEach(([c, [l]]) => catSel.append(h("option", { value: c }, l))));
  }
  kindSel.addEventListener("change", fillCats); fillCats();

  /* tabs */
  const show = (which) => { $("#p-list").hidden = which !== "list"; $("#p-cmp").hidden = which !== "cmp"; $("#t-list").setAttribute("aria-selected", String(which === "list")); $("#t-cmp").setAttribute("aria-selected", String(which === "cmp")); if (which === "cmp") compare(); };
  $("#t-list").onclick = () => show("list"); $("#t-cmp").onclick = () => show("cmp");

  /* list */
  let offset = 0; const PAGE = 30;
  const params = () => { const p = new URLSearchParams(); if ($("#from").value) p.set("start", $("#from").value); if ($("#to").value) p.set("end", $("#to").value); if (kindSel.value !== "all") p.set("kind", kindSel.value); if (catSel.value) p.set("category", catSel.value); if ($("#q").value.trim()) p.set("q", $("#q").value.trim()); return p; };
  const unit = (r) => (r.unit === "/10" || r.unit === "/5" ? r.unit : " " + r.unit);

  function row(r) {
    const editable = r.kind !== "imported";
    const acts = h("div", { class: "acts" });
    if (editable) {
      acts.append(h("button", { type: "button", "aria-label": `Edit ${r.label} on ${r.date}`, onclick: () => edit(r, el) }, "Edit"),
        h("button", { type: "button", "aria-label": `Delete ${r.label} on ${r.date}`, onclick: async () => { if (await confirmDialog("Delete this record?", `${r.label} on ${fmtDate(r.date, true)} will be removed permanently.`, "Delete")) { try { await api(`/records/${r.kind}/${r.id}`, { method: "DELETE" }); el.remove(); toast("Deleted"); } catch (e) { toast(e.message, true); } } } }, "Delete"));
    }
    const el = h("div", { class: "rec" }, h("div", {}, h("strong", {}, r.label), " ", h("span", {}, fmtNum(r.value, 2) + unit(r)), h("div", { class: "small muted" }, fmtDate(r.date, true), " · ", h("span", { class: "pill" + (r.source === "edited" ? " warn" : "") }, r.source.replace("_", " "))), r.notes ? h("div", { class: "small" }, "“", r.notes, "”") : null), acts);
    return el;
  }
  async function load(reset) {
    if (reset) { offset = 0; clear($("#list")); }
    const p = params(); p.set("limit", PAGE); p.set("offset", offset);
    const res = await api("/records?" + p);
    res.items.forEach((r) => $("#list").append(row(r)));
    offset += res.items.length;
    $("#more").hidden = res.items.length < PAGE;
    if (!$("#list").children.length) $("#list").append(h("div", { class: "empty" }, "No records match. Try widening the filters."));
  }
  $("#flt").addEventListener("submit", (e) => { e.preventDefault(); load(true).catch((x) => toast(x.message, true)); });
  $("#reset").onclick = () => { $("#flt").reset(); fillCats(); load(true); };
  $("#more").onclick = () => load(false).catch((x) => toast(x.message, true));
  $("#ecsv").onclick = () => download("/records/export?format=csv&" + params(), "my_records.csv").catch((x) => toast(x.message, true));
  $("#ejson").onclick = () => download("/records/export?format=json&" + params(), "my_records.json").catch((x) => toast(x.message, true));

  function edit(r, el) {
    const [, lo, hi] = CATS[r.kind][r.category];
    const val = h("input", { id: "ev", type: "number", min: lo, max: hi, step: "any", value: r.value });
    const notes = h("textarea", { id: "en", maxlength: 500 }, r.notes || "");
    const err = h("p", { class: "err", role: "alert", hidden: true });
    const dlg = h("dialog", { "aria-labelledby": "edt" }, h("h2", { id: "edt" }, `Edit ${r.label}`), h("p", { class: "muted small" }, fmtDate(r.date, true)),
      h("label", { for: "ev" }, `Value (${lo} to ${hi})`), val, h("label", { for: "en" }, "Notes"), notes, err,
      h("div", { class: "row end" }, h("button", { type: "button", class: "ghost", onclick: () => dlg.close() }, "Cancel"),
        h("button", { type: "button", class: "primary", onclick: async () => { try { const u = await api(`/records/${r.kind}/${r.id}`, { method: "PATCH", body: { value: Number(val.value), notes: notes.value } }); el.replaceWith(row(u)); dlg.close(); toast("Saved"); } catch (e) { err.textContent = e.message; err.hidden = false; } } }, "Save")));
    dlg.addEventListener("close", () => dlg.remove()); document.body.append(dlg); dlg.showModal();
  }

  /* compare */
  const M = { sleep_hours: "Sleep (hours)", screen_minutes: "Screen time (minutes)", exercise_minutes: "Exercise (minutes)", study_minutes: "Study time (minutes)", work_pressure: "Study or work pressure (1 to 5)", physical_activity: "Physical activity rating (1 to 5)", imported_usage_minutes: "Connected app time (minutes)" };
  Object.entries(M).forEach(([k, l]) => $("#metric").append(h("option", { value: k }, l)));
  $("#metric").onchange = $("#span").onchange = () => compare();
  async function compare() {
    const key = $("#metric").value, days = Number($("#span").value), end = todayStr(), start = addDays(end, -(days - 1));
    const rows = await api(`/daily?start=${start}&end=${end}`);
    const by = Object.fromEntries(rows.map((r) => [r.date, r]));
    const labels = [], score = [], metric = [], pts = [];
    for (let i = 0; i < days; i++) { const d = addDays(start, i), r = by[d] || {}; labels.push(fmtDate(d)); score.push(r.overall_score ?? null); metric.push(r[key] ?? null); if (r.overall_score != null && r[key] != null) pts.push({ x: r[key], y: r.overall_score }); }
    $("#ctext").textContent = pts.length < 8 ? `Only ${pts.length} days have both values. About 8 are needed before a pattern can be described. Keep recording.` : "Each dot is one day. The tilt of the dashed line is a possible association in your own data. It does not show that one thing causes the other.";
    Charts.scatter($("#sc"), { points: pts, xLabel: M[key], yLabel: "Overall score", yMax: 10 });
    Charts.line($("#ln1"), { labels, series: [{ name: "Overall score", values: score }], yMax: 10, H: 180, title: "Overall score over time" });
    Charts.line($("#ln2"), { labels, series: [{ name: M[key], values: metric }], H: 180, title: M[key] + " over time" });
  }
  await load(true);
})();
