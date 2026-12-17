(async function () {
  const { api, h, $, boot, scale, toast, todayStr, addDays, fmtDate, notice } = App;
  await boot({ active: "checkin" });
  $("#nt").replaceWith(notice());
  const Q = [
    ["mood", "Mood", "very low", "very good"], ["stress", "Stress", "calm", "very stressed"], ["anxiety", "Anxiety", "none", "very high"],
    ["energy", "Energy", "drained", "energised"], ["sleep_quality", "Sleep quality last night", "poor", "great"],
    ["work_pressure", "Study or work pressure", "light", "heavy"], ["social_interaction", "Social interaction", "none", "plenty"],
    ["physical_activity", "Physical activity", "none", "very active"],
  ];
  const scales = {};
  Q.forEach(([k, label, lo, hi]) => { scales[k] = scale({ id: "q-" + k, label, min: 1, max: 5, low: lo, high: hi }); $("#qs").append(scales[k]); });
  const os = $("#os"), day = $("#day");
  const today = todayStr();
  day.max = today; day.min = addDays(today, -60); day.value = new URLSearchParams(location.search).get("date") || today;
  os.addEventListener("input", () => { $("#osv").textContent = os.value; });
  $("#notes").addEventListener("input", () => { $("#cnt").textContent = $("#notes").value.length; });

  async function load() {
    const d = await api("/checkins?date=" + day.value);
    const v = d.values;
    os.value = v.overall_score || 7; $("#osv").textContent = os.value;
    Q.forEach(([k]) => scales[k].set(v[k]));
    $("#notes").value = (d.notes && d.notes.overall_score) || ""; $("#cnt").textContent = $("#notes").value.length;
    $("#sub").textContent = d.exists ? `You already checked in for ${fmtDate(day.value, true)}. Saving again updates it.` : "About a minute. Only the first question is required.";
    $("#go").textContent = d.exists ? "Update check-in" : "Save check-in";
    $("#after").hidden = true;
  }
  day.addEventListener("change", () => day.value && load().catch((e) => toast(e.message, true)));
  await load();

  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault(); $("#err").hidden = true;
    const body = { date: day.value, overall_score: Number(os.value), notes: $("#notes").value };
    Q.forEach(([k]) => { body[k] = scales[k].get(); });
    $("#go").disabled = true;
    try {
      await api("/checkins", { method: "POST", body });
      toast("Saved");
      const a = $("#after"); a.hidden = false; a.replaceChildren(h("h2", {}, "Saved. Thank you."),
        h("p", { class: "muted" }, "Want to add what you did today?"),
        h("div", { class: "row" }, h("a", { class: "btn primary", href: "activities.html?date=" + day.value }, "Add activities"), h("a", { class: "btn", href: "dashboard.html" }, "Go to dashboard")));
      a.scrollIntoView({ behavior: "smooth", block: "center" });
      $("#go").textContent = "Update check-in";
    } catch (x) { $("#err").textContent = x.message; $("#err").hidden = false; }
    $("#go").disabled = false;
  });
})();
