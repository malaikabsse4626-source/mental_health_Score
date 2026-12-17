(function () {
  const { api, tok, $ } = App;
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#err"); err.hidden = true;
    const fail = (m) => { err.textContent = m; err.hidden = false; };
    if ($("#pw").value !== $("#pw2").value) return fail("The two passwords do not match.");
    if (!$("#ok").checked) return fail("Please accept the Privacy Policy to continue.");
    $("#go").disabled = true;
    try {
      const r = await api("/auth/register", { method: "POST", body: { email: $("#email").value.trim(), password: $("#pw").value, accept_privacy: true }, noRedirect: true });
      tok.set(r.access_token); location.replace("onboarding.html");
    } catch (x) { fail(x.message); $("#go").disabled = false; }
  });
})();
