/* The one-time profile form, reused by onboarding and by Settings (edit later). */
window.ProfileForm = (function () {
  const { h } = App;
  const OCC = [["student", "Student"], ["working", "Working"], ["both", "Student and working"], ["other", "Other"]];
  const LEVEL = ["High School", "Undergraduate", "Graduate"];
  const GENDER = ["Female", "Male", "Non-binary", "Prefer not to say"];
  const opt = (v, t, sel) => h("option", { value: v, selected: sel }, t || v);

  function build(init, submitLabel, onSubmit) {
    init = init || {};
    const tzs = (Intl.supportedValuesOf ? Intl.supportedValuesOf("timeZone") : ["UTC"]).slice();
    const guess = init.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    if (!tzs.includes(guess)) tzs.unshift(guess);
    const name = h("input", { id: "pf-name", type: "text", maxlength: 40, autocomplete: "given-name", required: true, value: init.display_name || "" });
    const occ = h("select", { id: "pf-occ" }, OCC.map(([v, t]) => opt(v, t, (init.occupation || "student") === v)));
    const lvl = h("select", { id: "pf-lvl" }, opt("", "Choose…"), LEVEL.map((l) => opt(l, l, init.academic_level === l)));
    const gen = h("select", { id: "pf-gen" }, opt("", "Skip"), GENDER.map((g) => opt(g, g, init.gender === g)));
    const hours = [];
    for (let x = 5; x <= 10; x += 0.5) hours.push(opt(String(x), x + " hours", x === (init.sleep_goal_hours || 8)));
    const sleep = h("select", { id: "pf-sleep" }, hours);
    const tz = h("select", { id: "pf-tz" }, tzs.map((z) => opt(z, z.replace(/_/g, " "), z === guess)));
    const lvlWrap = h("div", {}, h("label", { for: "pf-lvl" }, "Study level"), lvl);
    const sync = () => { lvlWrap.hidden = !["student", "both"].includes(occ.value); };
    occ.addEventListener("change", sync); sync();
    const err = h("p", { class: "err", role: "alert", hidden: true });
    const go = h("button", { class: "primary", type: "submit" }, submitLabel);
    const form = h("form", { novalidate: true },
      h("label", { for: "pf-name" }, "What should we call you?"), name,
      h("label", { for: "pf-occ" }, "What best describes you?"), occ, lvlWrap,
      h("label", { for: "pf-sleep" }, "Your sleep goal"), sleep,
      h("p", { class: "hint" }, "Used to show how many nights you met it."),
      h("label", { for: "pf-gen" }, "Gender (optional)"), gen,
      h("p", { class: "hint" }, "Optional. Only used to describe groups in anonymised research if you agree to it."),
      h("label", { for: "pf-tz" }, "Time zone"), tz,
      h("p", { class: "hint" }, "So that “today” and your reminders match your day."), err);
    form.append(h("div", { class: "row" }, go));
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); err.hidden = true;
      const body = { display_name: name.value, occupation: occ.value, academic_level: lvl.value || null, gender: gen.value || null, sleep_goal_hours: Number(sleep.value), timezone: tz.value };
      go.disabled = true;
      try { await onSubmit(body); } catch (x) { err.textContent = x.message; err.hidden = false; }
      go.disabled = false;
    });
    return form;
  }
  return { build };
})();
