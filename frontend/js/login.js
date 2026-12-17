(function () {
  const { api, tok, $ } = App;
  const q = new URLSearchParams(location.search);
  if (q.get("expired")) $("#msg").textContent = "Your session ended. Please log in again.";
  if (q.get("out")) $("#msg").textContent = "You were logged out after a period of inactivity.";
  if (q.get("reset")) $("#msg").textContent = "Password changed. Please log in.";
  if (tok.get()) location.replace("dashboard.html");
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#err"); err.hidden = true;
    const email = $("#email").value.trim(), password = $("#pw").value;
    if (!email || !password) { err.textContent = "Enter your email and password."; err.hidden = false; return; }
    $("#go").disabled = true;
    try {
      const r = await api("/auth/login", { method: "POST", body: { email, password }, noRedirect: true });
      tok.set(r.access_token); location.replace("dashboard.html");
    } catch (x) { err.textContent = x.message; err.hidden = false; $("#go").disabled = false; }
  });
})();
