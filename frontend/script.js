"use strict";

/* ---------- Config ---------- */
const API_BASE_URL = window.API_BASE;
const REQUEST_TIMEOUT_MS = 15000;

// ASSUMPTION: the model's target is a 0-10 score where higher = better wellbeing
// (true for the common Kaggle student social-media dataset, whose values sit around 4-9).
// Verify against your training data and change these if your target differs.
const SCORE_MIN = 0;
const SCORE_MAX = 10;
const SCORE_BANDS = [
  { max: 5.5, label: "Lower end of the range",  color: "#ff3b7a" },
  { max: 7.5, label: "Middle of the range",     color: "#ffb02e" },
  { max: Infinity, label: "Higher end of the range", color: "#19f0ff" },
];

/* Mirrors the Pydantic constraints. The server stays the source of truth;
   this only saves a round trip and gives immediate feedback. */
const FIELDS = {
  age:                     { type: "int",   min: 18, max: 24 },
  gender:                  { type: "enum" },
  country:                 { type: "enum" },
  academic_level:          { type: "enum" },
  most_used_platform:      { type: "enum" },
  purpose_of_use:          { type: "enum" },
  avg_daily_usage_hours:   { type: "float", min: 0, max: 24 },
  daily_unlocks:           { type: "int",   min: 0, max: 2000 },
  study_hours:             { type: "float", min: 0, max: 24 },
  physical_activity_hours: { type: "float", min: 0, max: 24 },
  sleep_hours_per_night:   { type: "float", min: 0, max: 24 },
  stress_level:            { type: "enum" },
};

const BUBBLE_TEXTS = [
  "99+ unread", "exam tomorrow", "typing…", "streak lost", "seen 2:47 AM",
  "1.2k likes", "deadline 11:59 PM", "new story", "group chat muted",
  "3 missed calls", "reply?", "assignment due", "trending now", "battery 4%",
];
const BUBBLE_COLORS = ["#ff2bd6", "#19f0ff", "#8b5cff", "#ffb02e", "#7dff6b"];
const LOADING_LINES = [
  "Counting phone unlocks…",
  "Weighing sleep debt…",
  "Checking the group chat…",
  "Reading the stress level…",
  "Scrolling past one more post…",
];

/* ---------- DOM ---------- */
const form        = document.getElementById("predict-form");
const submitBtn   = document.getElementById("submit-btn");
const resultPanel = document.getElementById("result");
const scoreValue  = document.getElementById("score-value");
const scoreScale  = document.getElementById("score-scale");
const scoreBand   = document.getElementById("score-band");
const gauge       = document.getElementById("gauge");
const gaugeSvg    = document.getElementById("gauge-svg");
const gaugeFill   = document.getElementById("gauge-fill");
const burst       = document.getElementById("burst");
const errorTitle  = document.getElementById("error-title");
const errorMsg    = document.getElementById("error-message");
const errorList   = document.getElementById("error-list");
const retryBtn    = document.getElementById("retry-btn");
const timeWarning = document.getElementById("time-warning");
const loadingLine = document.getElementById("loading-line");
const ambient     = document.getElementById("ambient");
const screenTime  = document.getElementById("screentime");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let inFlight = null;        // AbortController of the active request
let countRaf = null;        // requestAnimationFrame id for the number animation
let loadingTimer = null;    // interval cycling the loading captions

scoreScale.textContent = `out of ${SCORE_MAX}`;

/* ---------- Theme effects (purely cosmetic) ---------- */
function spawnBubbles(count = 12) {
  if (reducedMotion.matches) return;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const el = document.createElement("span");
    el.className = "bubble";
    el.textContent = BUBBLE_TEXTS[i % BUBBLE_TEXTS.length];
    el.style.setProperty("--x", `${Math.round(Math.random() * 92)}%`);
    el.style.setProperty("--c", BUBBLE_COLORS[Math.floor(Math.random() * BUBBLE_COLORS.length)]);
    el.style.setProperty("--dur", `${18 + Math.random() * 22}s`);
    el.style.setProperty("--delay", `-${Math.random() * 30}s`);   // negative: start mid-flight
    el.style.setProperty("--size", `${0.75 + Math.random() * 0.2}rem`);
    frag.appendChild(el);
  }
  ambient.appendChild(frag);
}

function startScreenTimeTicker() {
  let seconds = 6 * 3600 + 42 * 60;
  const pad = (n) => String(n).padStart(2, "0");
  const render = () => {
    screenTime.textContent =
      `${pad(Math.floor(seconds / 3600) % 24)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
  };
  render();
  setInterval(() => { seconds += 1; render(); }, 1000);
}

function drawGaugeTicks() {
  const NS = "http://www.w3.org/2000/svg";
  for (let i = 0; i <= 10; i++) {
    const angle = Math.PI + (i / 10) * Math.PI;      // 180deg -> 360deg
    const r1 = 92, r2 = i % 5 === 0 ? 99 : 96;
    const line = document.createElementNS(NS, "line");
    line.setAttribute("class", "tick");
    line.setAttribute("x1", (100 + r1 * Math.cos(angle)).toFixed(2));
    line.setAttribute("y1", (100 + r1 * Math.sin(angle)).toFixed(2));
    line.setAttribute("x2", (100 + r2 * Math.cos(angle)).toFixed(2));
    line.setAttribute("y2", (100 + r2 * Math.sin(angle)).toFixed(2));
    gaugeSvg.appendChild(line);
  }
}

function setStressAmbience(value) {
  const slug = value ? value.toLowerCase().replace(/\s+/g, "-") : "none";
  document.body.dataset.stress = slug;
}

function spawnBurst(color) {
  if (reducedMotion.matches) return;
  burst.replaceChildren();
  const count = 22;
  for (let i = 0; i < count; i++) {
    const p = document.createElement("span");
    const angle = Math.PI + (i / (count - 1)) * Math.PI;   // upper half-circle
    const dist = 70 + Math.random() * 80;
    p.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    p.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
    p.style.setProperty("--p", i % 3 === 0 ? "#ffffff" : color);
    burst.appendChild(p);
  }
  setTimeout(() => burst.replaceChildren(), 1100);
}

function addRipple(event) {
  if (reducedMotion.matches) return;
  const rect = submitBtn.getBoundingClientRect();
  const dot = document.createElement("span");
  dot.className = "ripple";
  dot.style.left = `${(event.clientX || rect.left + rect.width / 2) - rect.left}px`;
  dot.style.top  = `${(event.clientY || rect.top + rect.height / 2) - rect.top}px`;
  submitBtn.appendChild(dot);
  setTimeout(() => dot.remove(), 650);
}

/* ---------- UI state ---------- */
function setState(state) {
  resultPanel.dataset.state = state;
  resultPanel.setAttribute("aria-busy", String(state === "loading"));
}

function setLoading(isLoading) {
  submitBtn.disabled = isLoading;
  submitBtn.classList.toggle("is-loading", isLoading);
  submitBtn.querySelector(".btn-label").textContent = isLoading ? "Estimating…" : "Estimate score";

  clearInterval(loadingTimer);
  if (isLoading) {
    let i = 0;
    loadingLine.textContent = LOADING_LINES[0];
    loadingTimer = setInterval(() => {
      i = (i + 1) % LOADING_LINES.length;
      loadingLine.textContent = LOADING_LINES[i];
    }, 1100);
  }
}

function setFieldError(name, message) {
  const holder = form.querySelector(`[data-error-for="${name}"]`);
  const field = holder && holder.closest(".field");
  if (!holder || !field) return false;
  holder.textContent = message || "";
  field.classList.toggle("invalid", Boolean(message));
  const control = form.elements[name];
  if (control) control.setAttribute("aria-invalid", message ? "true" : "false");
  return true;
}

function clearFieldErrors() {
  Object.keys(FIELDS).forEach((name) => setFieldError(name, ""));
}

/* ---------- Validation ---------- */
function readValues() {
  const values = {};
  for (const name of Object.keys(FIELDS)) values[name] = form.elements[name].value.trim();
  return values;
}

function validate(raw) {
  const errors = {};
  const payload = {};

  for (const [name, rule] of Object.entries(FIELDS)) {
    const value = raw[name];

    if (value === "") {
      errors[name] = rule.type === "enum" ? "Choose an option." : "Enter a value.";
      continue;
    }
    if (rule.type === "enum") {
      payload[name] = value;
      continue;
    }

    const num = Number(value);
    if (!Number.isFinite(num)) {
      errors[name] = "Enter a number.";
    } else if (rule.type === "int" && !Number.isInteger(num)) {
      errors[name] = "Use a whole number.";
    } else if (rule.min !== undefined && num < rule.min) {
      errors[name] = `Must be at least ${rule.min}.`;
    } else if (rule.max !== undefined && num > rule.max) {
      errors[name] = `Must be at most ${rule.max}.`;
    } else {
      payload[name] = num;
    }
  }
  return { errors, payload };
}

/* Live warning while typing; submitting is blocked until the total is 24 or less. */
function updateTimeWarning() {
  const sum = ["study_hours", "physical_activity_hours", "sleep_hours_per_night"]
    .map((n) => Number(form.elements[n].value) || 0)
    .reduce((a, b) => a + b, 0);
  if (sum > 24) {
    timeWarning.textContent =
      `Study, activity and sleep add up to ${sum.toFixed(1)} hours, which is more than a day. Double-check these values.`;
    timeWarning.hidden = false;
  } else {
    timeWarning.hidden = true;
  }
}

/* ---------- API ---------- */
class ApiError extends Error {
  constructor(kind, message, details = []) {
    super(message);
    this.kind = kind;        // "network" | "timeout" | "validation" | "server" | "response"
    this.details = details;  // [{ field, message }]
  }
}

async function requestPrediction(payload) {
  const controller = new AbortController();
  inFlight = controller;
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${API_BASE_URL}/predict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(sessionStorage.getItem("access_token") && {
          Authorization: `Bearer ${sessionStorage.getItem("access_token")}`,
        }),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === "AbortError") {
      if (timedOut) throw new ApiError("timeout", `The server did not answer within ${REQUEST_TIMEOUT_MS / 1000} seconds.`);
      throw err; // cancelled by reset; caller ignores it
    }
    throw new ApiError("network", `Could not reach the API at ${API_BASE_URL}. Check that uvicorn is running and the port matches.`);
  } finally {
    clearTimeout(timer);
    if (inFlight === controller) inFlight = null;
  }

  let body = null;
  try { body = await response.json(); } catch { /* non-JSON body */ }

  if (response.status === 422 && body && Array.isArray(body.detail)) {
    const details = body.detail.map((d) => ({
      field: Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : null,
      message: d.msg || "Invalid value.",
    }));
    throw new ApiError("validation", "The server rejected some of the values.", details);
  }
  if (response.status === 401) {
    sessionStorage.removeItem("access_token");
    location.href = "Login.html";
    throw new ApiError("server", "Please log in to get an estimate.");
  }
  if (!response.ok) {
    const detail = body && typeof body.detail === "string" ? body.detail : "";
    throw new ApiError("server", `The server returned an error (HTTP ${response.status}). ${detail}`.trim());
  }

  const score = body && body.predicted_mental_health_score;
  if (typeof score !== "number" || !Number.isFinite(score)) {
    throw new ApiError("response", "The server replied, but the response had no valid score.");
  }
  return score;
}

/* ---------- Rendering ---------- */
function bandFor(score) {
  return SCORE_BANDS.find((b) => score < b.max);
}

function showScore(score) {
  const pct = Math.min(1, Math.max(0, (score - SCORE_MIN) / (SCORE_MAX - SCORE_MIN))) * 100;
  const band = bandFor(score);

  setState("success");
  scoreBand.textContent = band.label;
  gauge.style.setProperty("--glow", band.color);
  resultPanel.style.setProperty("--glow-color", band.color);

  // Reset, then animate on the next frame so the transition actually runs.
  gaugeFill.style.strokeDashoffset = "100";
  cancelAnimationFrame(countRaf);

  if (reducedMotion.matches) {
    gaugeFill.style.strokeDashoffset = String(100 - pct);
    scoreValue.textContent = score.toFixed(2);
    return;
  }

  requestAnimationFrame(() => requestAnimationFrame(() => {
    gaugeFill.style.strokeDashoffset = String(100 - pct);
  }));

  const duration = 1100;
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    scoreValue.textContent = (score * eased).toFixed(2);
    if (t < 1) countRaf = requestAnimationFrame(tick);
    else spawnBurst(band.color);
  };
  countRaf = requestAnimationFrame(tick);
}

function showError(title, message, items = []) {
  errorTitle.textContent = title;
  errorMsg.textContent = message;
  errorList.replaceChildren(
    ...items.map((text) => {
      const li = document.createElement("li");
      li.textContent = text;   // textContent only: server strings are never parsed as HTML
      return li;
    })
  );
  setState("error");
}

function handleApiError(err) {
  if (err.kind === "validation") {
    const unmapped = [];
    err.details.forEach(({ field, message }) => {
      if (!field || !setFieldError(field, message)) {
        unmapped.push(field ? `${field}: ${message}` : message);
      }
    });
    showError("Check your inputs", "Some values were rejected by the server. The affected fields are marked.", unmapped);
    focusFirstInvalid();
    return;
  }
  const titles = {
    network: "Can't reach the API",
    timeout: "The request timed out",
    server: "The server hit a problem",
    response: "Unexpected response",
  };
  showError(titles[err.kind] || "Something went wrong", err.message);
}

function focusFirstInvalid() {
  const first = form.querySelector(".field.invalid input, .field.invalid select");
  if (first) first.focus();
}

/* ---------- Events ---------- */
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitBtn.disabled) return;   // guard against double submit (Enter key + click)

  clearFieldErrors();
  const { errors, payload } = validate(readValues());

  if (Object.keys(errors).length) {
    Object.entries(errors).forEach(([name, msg]) => setFieldError(name, msg));
    showError("Check your inputs", "Fix the highlighted fields and try again.");
    focusFirstInvalid();
    return;
  }

  if (!sessionStorage.getItem("access_token")) {
    location.href = "Login.html";
    return;
  }
  const hours = payload.study_hours + payload.physical_activity_hours + payload.sleep_hours_per_night;
  if (hours > 24) {
    showError("Check your inputs", "Study, activity and sleep add up to more than 24 hours.");
    return;
  }

  setLoading(true);
  setState("loading");

  try {
    const score = await requestPrediction(payload);
    showScore(score);
  } catch (err) {
    if (err.name === "AbortError") return;
    handleApiError(err instanceof ApiError ? err : new ApiError("server", "Unexpected error: " + err.message));
  } finally {
    setLoading(false);
  }
});

form.addEventListener("reset", () => {
  if (inFlight) inFlight.abort();
  cancelAnimationFrame(countRaf);
  clearFieldErrors();
  timeWarning.hidden = true;
  setLoading(false);
  setState("idle");
  setStressAmbience("");
});

form.addEventListener("input", (event) => {
  const name = event.target.name;
  if (name && FIELDS[name]) setFieldError(name, "");
  if (name === "stress_level") setStressAmbience(event.target.value);
  updateTimeWarning();
});

// Cursor spotlight on the form card
form.addEventListener("pointermove", (event) => {
  const rect = form.getBoundingClientRect();
  form.style.setProperty("--mx", `${event.clientX - rect.left}px`);
  form.style.setProperty("--my", `${event.clientY - rect.top}px`);
});

submitBtn.addEventListener("pointerdown", addRipple);
retryBtn.addEventListener("click", () => form.requestSubmit());

/* ---------- Account link ---------- */
function updateAccountLink() {
  const loggedIn = Boolean(sessionStorage.getItem("access_token"));
  document.getElementById("account-link").href = loggedIn ? "account.html" : "Login.html";
  document.getElementById("account-link-text").textContent = loggedIn ? "My profile" : "Login / Register";
}

/* ---------- Init ---------- */
updateAccountLink();
window.addEventListener("pageshow", updateAccountLink);
drawGaugeTicks();
spawnBubbles();
startScreenTimeTicker();

/* Pre-fill the form from the saved profile, including the last stress level. */
async function prefillFromProfile() {
  const token = sessionStorage.getItem("access_token");
  if (!token) return;
  try {
    const res = await fetch(`${API_BASE_URL}/me`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return;
    const { profile } = await res.json();
    for (const name of Object.keys(FIELDS)) {
      const control = form.elements[name];
      let value = profile[name];
      if (value == null || control.value !== "") continue;   // never overwrite what was typed
      if (name === "age" && (value < 18 || value > 24)) continue;
      if (name === "country" && ![...control.options].some((o) => o.value === value)) value = "Other";
      control.value = value;
    }
    setStressAmbience(form.elements.stress_level.value);
  } catch { /* the form still works without pre-filling */ }
}
prefillFromProfile();
