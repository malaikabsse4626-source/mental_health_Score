"use strict";

const $ = (id) => document.getElementById(id);
const editForms = [...document.querySelectorAll("form[data-editable]")];
const NUMBERS = ["avg_daily_usage_hours", "daily_unlocks", "study_hours", "physical_activity_hours", "sleep_hours_per_night"];
let user = null;

function leave(page) {
  sessionStorage.removeItem("access_token");
  location.replace(page);
}

async function api(path, method = "GET", body) {
  const token = sessionStorage.getItem("access_token");
  const res = await fetch(`${window.API_BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  }).catch(() => { throw new Error("Can't reach the server. Check that the backend is running."); });

  if (res.status === 401) leave("Login.html");
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data && data.detail;
    throw new Error(Array.isArray(detail) ? detail.map((d) => d.msg.replace(/^Value error, /, "")).join(" ") : detail || `HTTP ${res.status}`);
  }
  return data;
}

function show(text, isError = false) {
  const box = $("message");
  box.textContent = text;
  box.hidden = !text;
  box.classList.toggle("error", isError);
  if (text) box.scrollIntoView({ block: "nearest" });
}

function fillForm(form) {
  const select = form.elements.country;
  const country = user.profile.country;
  // Keep a previously saved value that isn't in the list.
  if (select && country && ![...select.options].some((o) => o.value === country)) select.add(new Option(country, country));
  form.querySelectorAll("input[name], select[name]").forEach((el) => { el.value = user.profile[el.name] ?? ""; });
}

function setEditing(form, on) {
  form.querySelector("fieldset").disabled = !on;
  form.querySelector(".actions").hidden = !on;
  form.querySelector(".edit").hidden = on;
}

function render(data) {
  user = data;
  $("account-email").textContent = user.email;
  $("avatar").textContent = user.profile.full_name.slice(0, 1).toUpperCase();
  $("age").textContent = user.profile.age;
  editForms.forEach((form) => { fillForm(form); setEditing(form, false); });
}

async function loadHistory() {
  const items = await api("/history?limit=20");
  const cell = (text) => { const td = document.createElement("td"); td.textContent = text; return td; };
  const rows = items.map((item) => {
    const tr = document.createElement("tr");
    tr.append(cell(new Date(item.created_at).toLocaleString()), cell(item.prediction.toFixed(2)), cell(item.features.stress_level ?? "–"));
    return tr;
  });
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = cell("No estimates yet.");
    td.colSpan = 3;
    tr.append(td);
    rows.push(tr);
  }
  $("history-rows").replaceChildren(...rows);
}

/* Disables the submit button while a request runs and reports the result. */
function onSubmit(form, action) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector(".actions .btn");
    button.disabled = true;
    show("");
    try { await action(); } catch (err) { show(err.message, true); }
    button.disabled = false;
  });
}

editForms.forEach((form) => {
  form.querySelector(".edit").addEventListener("click", () => { show(""); setEditing(form, true); });
  form.querySelector(".cancel").addEventListener("click", () => { fillForm(form); setEditing(form, false); });
  onSubmit(form, async () => {
    const body = {};
    form.querySelectorAll("input[name], select[name]").forEach((el) => {
      body[el.name] = el.value === "" ? null : NUMBERS.includes(el.name) ? Number(el.value) : el.value;
    });
    render(await api("/me", "PUT", body));
    show("Changes saved.");
  });
});

onSubmit($("email-form"), async () => {
  const form = $("email-form");
  render(await api("/me/email", "PUT", Object.fromEntries(new FormData(form))));
  form.reset();
  form.hidden = true;
  show("Email updated.");
});

onSubmit($("password-form"), async () => {
  const form = $("password-form");
  const data = await api("/me/password", "PUT", Object.fromEntries(new FormData(form)));
  sessionStorage.setItem("access_token", data.access_token);
  form.reset();
  form.hidden = true;
  show("Password updated.");
});

onSubmit($("delete-form"), async () => {
  if (!confirm("Delete your account permanently?")) return;
  await api("/me", "DELETE", { password: $("delete-form").elements.password.value });
  leave("Registration.html");
});

document.querySelectorAll("[data-toggle]").forEach((button) => {
  button.addEventListener("click", () => { const form = $(button.dataset.toggle); form.hidden = !form.hidden; });
});

function showTab() {
  const name = ["account", "history"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "profile";
  document.querySelectorAll(".tab").forEach((tab) => { tab.hidden = tab.id !== `tab-${name}`; });
  document.querySelectorAll("aside a").forEach((a) => a.toggleAttribute("aria-current", a.hash === `#${name}`));
  show("");
}

$("logout-btn").addEventListener("click", () => leave("Login.html"));
window.addEventListener("hashchange", showTab);
window.fillCountries(editForms[0].elements.country);
showTab();

if (sessionStorage.getItem("access_token")) {
  api("/me").then(render).then(loadHistory).catch((err) => show(err.message, true));
} else location.replace("Login.html");
