(function () {
  const { api, $ } = App;
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#err").hidden = true; $("#go").disabled = true;
    try {
      const r = await api("/auth/forgot", { method: "POST", body: { email: $("#email").value.trim() }, noRedirect: true });
      $("#done").textContent = r.message; $("#done").hidden = false;
    } catch (x) { $("#err").textContent = x.message; $("#err").hidden = false; }
    $("#go").disabled = false;
  });
})();
