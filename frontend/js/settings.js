(async function () {
  const { api, h, $, boot, toast, confirmDialog, download, fmtDate, tok, notice } = App;
  const me = await boot({ active: "settings" });
  $("#nt").replaceWith(notice());
  const root = $("#root");
  const sec = (id, title, ...k) => { const s = h("section", { class: "card", id, "aria-label": title }, h("h2", {}, title), ...k); root.append(s); return s; };
  const msg = (t, bad) => toast(t, bad);

  // Profile
  const prof = sec("profile", "Your profile", h("p", { class: "muted small" }, "Asked once at the start. Change anything here whenever you like."));
  prof.append(ProfileForm.build(me.onboarding, "Save profile", async (b) => { await api("/onboarding", { method: "PUT", body: b }); msg("Profile saved"); }));

  // Consent
  const c = me.consents;
  const research = h("input", { type: "checkbox", id: "c-r", checked: c.research_data.granted });
  const training = h("input", { type: "checkbox", id: "c-t", checked: c.model_training.granted, disabled: !c.research_data.granted });
  const save = async (type, el) => { try { await api("/consent", { method: "POST", body: { consent_type: type, granted: el.checked } }); msg("Choice saved"); if (type === "research_data") { training.disabled = !research.checked; if (!research.checked) training.checked = false; } } catch (e) { el.checked = !el.checked; msg(e.message, true); } };
  research.onchange = () => save("research_data", research); training.onchange = () => save("model_training", training);
  sec("consent", "Privacy and research consent",
    h("p", { class: "small muted" }, `Privacy Policy accepted (version ${c.privacy_policy.version || "–"}${c.privacy_policy.at ? ", " + fmtDate(c.privacy_policy.at.slice(0, 10)) : ""}). `, h("a", { href: "privacy.html" }, "Read it")),
    h("label", { class: "check" }, research, h("span", {}, h("strong", {}, "Anonymised research. "), "Your check-ins, under a random code with no name or email, may be included in research summaries and exports.")),
    h("label", { class: "check" }, training, h("span", {}, h("strong", {}, "Model training. "), "Allow that anonymised data to help train prediction models once you have enough entries. Models find patterns; they do not diagnose.")),
    h("p", { class: "hint" }, "Turning research off removes you from future summaries and exports and also turns off training. Anything already exported in anonymous form cannot be recalled."));

  // Notifications
  const np = await api("/notifications/preferences");
  const tog = (k, label) => { const i = h("input", { type: "checkbox", id: "n-" + k, checked: np[k] }); return [h("label", { class: "check" }, i, h("span", {}, label)), i]; };
  const t = { d: tog("daily_reminder", "Daily check-in reminder"), m: tog("missing_entries", "Reminder when days are missing"), w: tog("weekly_summary", "Weekly summary"), e: tog("expiry_alerts", "Warn me before an app connection expires"), b: tog("browser_alerts", "Also show browser alerts while the app is open") };
  const time = h("input", { id: "n-time", type: "time", value: np.reminder_time });
  const nform = h("form", { novalidate: true }, t.d[0], h("label", { for: "n-time" }, "Reminder time"), time, t.m[0], t.w[0], t.e[0], t.b[0],
    h("p", { class: "hint" }, "Reminders appear in the app (bell icon). There is no background push on this host, so browser alerts only show while a MindTrack tab is open."),
    h("button", { class: "primary", type: "submit" }, "Save notification settings"));
  nform.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      if (t.b[1].checked && "Notification" in window && Notification.permission === "default") await Notification.requestPermission();
      await api("/notifications/preferences", { method: "PUT", body: { daily_reminder: t.d[1].checked, reminder_time: time.value || "20:00", missing_entries: t.m[1].checked, weekly_summary: t.w[1].checked, expiry_alerts: t.e[1].checked, browser_alerts: t.b[1].checked } });
      msg("Saved");
    } catch (x) { msg(x.message, true); }
  });
  sec("notifications", "Notifications", nform);

  // Security
  const cur = h("input", { id: "pw0", type: "password", autocomplete: "current-password" }), nw = h("input", { id: "pw1", type: "password", autocomplete: "new-password" });
  const pform = h("form", { novalidate: true }, h("label", { for: "pw0" }, "Current password"), cur, h("label", { for: "pw1" }, "New password"), nw,
    h("p", { class: "hint" }, "At least 10 characters with a capital, a small letter, a number and a symbol."), h("button", { class: "primary", type: "submit" }, "Change password"));
  pform.addEventListener("submit", async (e) => { e.preventDefault(); try { const r = await api("/auth/password", { method: "POST", body: { current_password: cur.value, new_password: nw.value } }); tok.set(r.access_token); cur.value = nw.value = ""; msg("Password changed. Other devices were logged out."); } catch (x) { msg(x.message, true); } });
  sec("security", "Security", pform, h("div", { class: "row gap" }, h("button", { type: "button", onclick: async () => { if (await confirmDialog("Log out everywhere?", "Every device, including this one, will need to log in again.", "Log out everywhere")) { try { await api("/auth/logout-all", { method: "POST" }); } catch (e) { /* ignore */ } tok.clear(); location.replace("login.html"); } } }, "Log out of all devices")));

  // Data
  const trail = h("div", { class: "small" });
  const data = sec("data", "Your data", h("p", { class: "small muted" }, "Download a full copy of everything stored about you, or see your own recent activity."),
    h("div", { class: "row" }, h("button", { type: "button", onclick: () => download("/me/export", "my_mindtrack_data.json").catch((e) => msg(e.message, true)) }, "Download everything (JSON)"),
      h("button", { type: "button", onclick: () => download("/records/export?format=csv", "my_records.csv").catch((e) => msg(e.message, true)) }, "Download records (CSV)"),
      h("button", { type: "button", onclick: async () => { const rows = await api("/me/audit"); trail.replaceChildren(...rows.map((r) => h("div", { class: "kv" }, h("span", {}, r.action.replace(/_/g, " ")), h("span", { class: "muted" }, new Date(r.at).toLocaleString())))); } }, "Show my activity log")), trail);

  // Delete
  const dp = h("input", { id: "dpw", type: "password", autocomplete: "current-password" });
  sec("delete", "Delete account", h("p", { class: "small" }, "This permanently deletes your profile, every check-in and activity, imported data and consents. It cannot be undone."),
    h("label", { for: "dpw" }, "Enter your password to confirm"), dp,
    h("div", { class: "row gap" }, h("button", { type: "button", class: "danger", onclick: async () => { if (!dp.value) return msg("Enter your password first.", true); if (!(await confirmDialog("Delete everything?", "Your account and all data will be erased now.", "Delete my account"))) return; try { await api("/me", { method: "DELETE", body: { password: dp.value } }); tok.clear(); location.replace("login.html"); } catch (e) { msg(e.message, true); } } }, "Delete my account")));
  if (location.hash) { const el = document.querySelector(location.hash); el && el.scrollIntoView(); }
})();
