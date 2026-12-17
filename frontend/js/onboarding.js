(async function () {
  const { api, h, $, boot, toast } = App;
  const me = await boot({ setup: true });
  if (!me.needs_privacy_acceptance && me.onboarding_complete) return location.replace("dashboard.html");
  const root = $("#root");
  const card = h("div", { class: "card" });
  root.append(card);

  const privacy = h("input", { type: "checkbox", id: "pv" });
  const research = h("input", { type: "checkbox", id: "rs" });
  const training = h("input", { type: "checkbox", id: "tr", disabled: true });
  research.addEventListener("change", () => { training.disabled = !research.checked; if (!research.checked) training.checked = false; });

  if (me.needs_privacy_acceptance) {
    card.append(h("div", { class: "note warn" }, h("strong", {}, "Updated Privacy Policy. "), "Please read and accept it to keep using the app."),
      h("label", { class: "check" }, privacy, h("span", {}, "I accept the ", h("a", { href: "privacy.html", target: "_blank", rel: "noopener" }, "Privacy Policy"), " (version " + me.consent_version + ").")));
  }
  card.append(h("h2", {}, "Optional: help future research"),
    h("p", { class: "muted small" }, "Both boxes are off by default. Saying no changes nothing about how the app works for you. You can change your mind in Settings, and turning research off stops future use. Data already shared in an anonymous export cannot be taken back."),
    h("label", { class: "check" }, research, h("span", {}, h("strong", {}, "Include my anonymised check-ins in research. "), "Your name and email are never included; records carry a random code instead.")),
    h("label", { class: "check" }, training, h("span", {}, h("strong", {}, "Allow them to help train prediction models. "), "Only once I have at least 14 days of entries. Models would look for patterns, not diagnose anyone.")),
    h("h2", {}, "About you"));

  card.append(ProfileForm.build(me.onboarding, "Finish setup", async (body) => {
    if (me.needs_privacy_acceptance) {
      if (!privacy.checked) throw new Error("Please accept the Privacy Policy to continue.");
      await api("/consent", { method: "POST", body: { consent_type: "privacy_policy", granted: true } });
    }
    await api("/onboarding", { method: "PUT", body });
    if (research.checked) await api("/consent", { method: "POST", body: { consent_type: "research_data", granted: true } });
    if (research.checked && training.checked) await api("/consent", { method: "POST", body: { consent_type: "model_training", granted: true } });
    toast("All set. Let us do your first check-in.");
    location.replace("checkin.html");
  }));
})();
