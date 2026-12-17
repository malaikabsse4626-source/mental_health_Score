"use strict";

/* Shared by Login.html and Registration.html. account.js reads the same token key. */
async function sendAuth(path, body) {
  let res;
  try {
    res = await fetch(`${window.API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Check that the backend is running.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data && data.detail;
    if (Array.isArray(detail)) {
      throw new Error(detail.map((d) => {
        const field = d.loc[d.loc.length - 1];
        const msg = d.msg.replace(/^Value error, /, "");
        return field === "body" ? msg : `${field}: ${msg}`;
      }).join(" "));
    }
    throw new Error(detail || `Request failed (HTTP ${res.status}).`);
  }
  sessionStorage.setItem("access_token", data.access_token);
  location.href = "index.html";
}

/* ---------- Validation ---------- */
const RULES = {
  email(value) {
    const v = value.trim();
    if (!v) return "Email is required.";
    if (v.length > 254 || v.includes("..") ||
        !/^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9_%+-])?@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/.test(v)) {
      return "Enter a valid email, such as name@example.com.";
    }
    return "";
  },
  name(value) {
    const v = value.trim().replace(/\s+/g, " ");
    if (!v) return "Full name is required.";
    if (v.length < 2 || v.length > 60) return "Use 2 to 60 characters.";
    if (!/^\p{L}+(?:[ .'\-]\p{L}+)*\.?$/u.test(v)) return "Use letters only (spaces, hyphens, apostrophes and dots are allowed).";
    return "";
  },
  dob(value) {
    if (!value) return "Date of birth is required.";
    const born = new Date(`${value}T00:00:00`);
    const now = new Date();
    let age = now.getFullYear() - born.getFullYear();
    if (now < new Date(now.getFullYear(), born.getMonth(), born.getDate())) age -= 1;
    return age >= 18 && age <= 100 ? "" : "You must be between 18 and 100 years old.";
  },
  choice(value) {
    return value ? "" : "Choose an option.";
  },
  newPassword(value, form) {
    const emailName = form.elements.email.value.trim().toLowerCase().split("@")[0];
    const missing = [];
    if (value.length < 10) missing.push("10 or more characters");
    if (!/[A-Z]/.test(value)) missing.push("a capital letter");
    if (!/[a-z]/.test(value)) missing.push("a small letter");
    if (!/[0-9]/.test(value)) missing.push("a number");
    if (!/[^A-Za-z0-9]/.test(value)) missing.push("a symbol (such as @ # !)");
    if (missing.length) return `Password needs: ${missing.join(", ")}.`;
    if (value.length > 128) return "Use 128 characters or fewer.";
    if (value !== value.trim()) return "Don't start or end with a space.";
    if (emailName.length >= 4 && value.toLowerCase().includes(emailName)) return "Don't use your email name in the password.";
    return "";
  },
  confirm(value, form) {
    if (!value) return "Type your password again.";
    return value === form.elements.password.value ? "" : "Passwords do not match.";
  },
  currentPassword(value) {
    if (!value) return "Password is required.";
    return value.length > 128 ? "Use 128 characters or fewer." : "";
  },
  gender(value) {
    return value === null ? "Choose an option." : "";
  },
};

function setupValidation(form, fields) {
  form.noValidate = true;
  const style = document.createElement("style");
  style.textContent = ".err{color:#d93025;font-size:13px;margin-top:4px}.input+.err{margin:-14px 12px 16px}[aria-invalid=true]:not([type=radio]){border-color:#d93025!important}.show input{display:inline;width:16px;height:16px;margin:0;padding:0}.pw{position:relative;margin-top:4px}.pw input{margin:0!important;padding-right:52px!important}.pw.round{margin:0 0 20px}.pw.round+.err{margin:-14px 12px 16px}.pw button{position:absolute;top:50%;right:8px;transform:translateY(-50%);display:flex;align-items:center;justify-content:center;width:38px;height:38px;margin:0;padding:0;border:0;border-radius:50%;background:none;color:#777;cursor:pointer}.pw button:hover{background:none;color:#9b59b6;filter:none}.pw button[aria-pressed=true] .slash{display:none}.pw input::-ms-reveal{display:none}";
  document.head.append(style);

  const touched = new Set();
  const controls = (key) => (key === "gender" ? [...form.querySelectorAll("[name=gender]")] : [form.elements[key]]);

  function check(key) {
    const list = controls(key);
    const value = key === "gender" ? (list.find((r) => r.checked)?.value ?? null) : list[0].value;
    const error = RULES[fields[key]](value, form);
    const anchor = key === "gender" ? list[0].closest("fieldset") : list[0].closest(".pw") || list[0];
    let note = form.querySelector(`[data-error="${key}"]`);
    if (!note) {
      note = document.createElement("p");
      note.className = "err";
      note.dataset.error = key;
      note.setAttribute("role", "alert");
      anchor.after(note);
    }
    note.textContent = error;
    note.hidden = !error;
    list.forEach((el) => el.setAttribute("aria-invalid", String(Boolean(error))));
    return !error;
  }

  Object.keys(fields).forEach((key) => {
    controls(key).forEach((el) => {
      el.addEventListener("blur", () => { if (el.value) { touched.add(key); check(key); } });
      el.addEventListener(key === "gender" ? "change" : "input", () => {
        if (touched.has(key)) check(key);
        // Editing the email or password can change the result of the fields that depend on it.
        if (key === "password" && touched.has("confirm")) check("confirm");
      });
    });
  });

  return () => {
    const bad = Object.keys(fields).filter((key) => { touched.add(key); return !check(key); });
    if (bad.length) controls(bad[0])[0].focus();
    return !bad.length;
  };
}

/* Eye button inside each password field. */
function addShowPassword(form) {
  const eye = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 20 20 4"/></svg>';
  form.querySelectorAll("input[type=password]").forEach((input) => {
    const wrap = document.createElement("div");
    wrap.className = input.classList.contains("input") ? "pw round" : "pw";
    input.before(wrap);
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = eye;
    button.setAttribute("aria-label", "Show password");
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.setAttribute("aria-pressed", String(show));
    });
    wrap.append(input, button);
  });
}

/* ---------- Forms ---------- */
function connectForm(path, buildBody, fields) {
  const form = document.getElementById("form");
  const message = document.getElementById("message");
  const button = form.querySelector("button[type=submit]");
  const isValid = setupValidation(form, fields);
  addShowPassword(form);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "";
    if (!isValid()) return;
    button.disabled = true;
    message.textContent = "Please wait…";
    try {
      await sendAuth(path, buildBody(new FormData(form)));
    } catch (err) {
      message.textContent = err.message;
      button.disabled = false;
    }
  });
}
