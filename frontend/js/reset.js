(function () {
  const { api, $ } = App;
  const token = new URLSearchParams(location.search).get("token") || "";
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#err"); err.hidden = true;
    const fail = (m) => { err.textContent = m; err.hidden = false; };
    if (!token) return fail("This link is incomplete. Request a new reset email.");
    if ($("#pw").value !== $("#pw2").value) return fail("The two passwords do not match.");
    $("#go").disabled = true;
    try { await api("/auth/reset", { method: "POST", body: { token, new_password: $("#pw").value }, noRedirect: true }); location.replace("login.html?reset=1"); }
    catch (x) { fail(x.message); $("#go").disabled = false; }
  });
})();
