(async function () {
  const { api, h, $, boot, toast, todayStr, addDays, fmtDate, fmtMin, notice } = App;
  await boot({ active: "activities" });
  $("#nt").replaceWith(notice());
  const F = [
    ["study_minutes", "Study time"], ["work_minutes", "Work time"], ["exercise_minutes", "Exercise"], ["sleep_hours", "Sleep", "hours"],
    ["screen_minutes", "Screen time"], ["social_minutes", "Social interaction"], ["entertainment_minutes", "Entertainment"],
    ["break_minutes", "Breaks"], ["other_minutes", "Other activities"],
  ];
  const inputs = {};
  F.forEach(([k, label, kind]) => {
    let el, extra;
    if (kind === "hours") {
      el = h("select", { id: "f-" + k }, h("option", { value: "" }, "Not recorded"), Array.from({ length: 49 }, (_, i) => h("option", { value: i / 2 }, `${i / 2} hours`)));
    } else {
      const live = h("span", { class: "muted small", "aria-live": "polite" });
      el = h("input", { id: "f-" + k, type: "number", inputmode: "numeric", min: 0, max: 1440, step: 5, placeholder: "minutes" });
      el.addEventListener("input", () => { live.textContent = el.value === "" ? "" : "= " + fmtMin(Number(el.value)); });
      el.live = live;
      extra = h("div", { class: "chips" }, [0, 15, 30, 60, 120].map((m) => h("button", { type: "button", class: "chip", onclick: () => { el.value = m; el.dispatchEvent(new Event("input")); } }, m === 0 ? "None" : fmtMin(m))), live);
    }
    inputs[k] = el;
    $("#fields").append(h("div", { class: "q" }, h("label", { for: "f-" + k, class: "lbl" }, label), el, extra));
  });
  const day = $("#day"), today = todayStr();
  day.max = today; day.min = addDays(today, -60); day.value = new URLSearchParams(location.search).get("date") || today;

  async function load() {
    const d = await api("/activities?date=" + day.value);
    F.forEach(([k]) => { inputs[k].value = d.values[k] == null ? "" : d.values[k]; if (inputs[k].live) inputs[k].dispatchEvent(new Event("input")); });
    $("#on").value = (d.notes && d.notes.other_minutes) || "";
    $("#sub").textContent = d.exists ? `Editing ${fmtDate(day.value, true)}. Saving updates it.` : "Roughly is fine. Fill in only what applies.";
  }
  day.addEventListener("change", () => day.value && load().catch((e) => toast(e.message, true)));
  await load();

  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault(); $("#err").hidden = true;
    const body = { date: day.value, other_notes: $("#on").value };
    F.forEach(([k]) => { if (inputs[k].value !== "") body[k] = Number(inputs[k].value); });
    $("#go").disabled = true;
    try { await api("/activities", { method: "POST", body }); toast("Saved"); }
    catch (x) { $("#err").textContent = x.message; $("#err").hidden = false; }
    $("#go").disabled = false;
  });
})();
