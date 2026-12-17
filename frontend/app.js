/* Shared helpers: API calls, sign-in guard, page shell, small UI parts. No inline scripts anywhere. */
(function () {
  "use strict";
  const API = (window.API_BASE || "").replace(/\/$/, "");
  const IDLE_MS = 30 * 60 * 1000;

  const tok = {
    get() { try { return sessionStorage.getItem("tok"); } catch (e) { return null; } },
    set(t) { try { sessionStorage.setItem("tok", t); } catch (e) { /* private mode */ } },
    clear() { try { sessionStorage.removeItem("tok"); sessionStorage.removeItem("shown"); } catch (e) { /* ignore */ } },
  };

  function h(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return n;
  }
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const clear = (n) => { n.replaceChildren(); return n; };

  function errMsg(body, status) {
    const d = body && body.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d.length) {
      return d.map((e) => (e.msg || "Invalid value").replace(/^Value error, /, "")).join(" ");
    }
    if (status === 429) return "Too many attempts. Please wait a few minutes.";
    return "Something went wrong. Please try again.";
  }

  async function api(path, opt = {}) {
    const headers = { Accept: "application/json" };
    const t = tok.get();
    if (t) headers.Authorization = "Bearer " + t;
    if (opt.body !== undefined) headers["Content-Type"] = "application/json";
    let res;
    try {
      res = await fetch(API + path, { method: opt.method || "GET", headers, body: opt.body === undefined ? undefined : JSON.stringify(opt.body) });
    } catch (e) {
      throw new Error("Can't reach the server. Check your connection and try again.");
    }
    if (opt.blob && res.ok) return res.blob();
    let body = null;
    try { body = await res.json(); } catch (e) { /* no body */ }
    if (res.status === 401 && !opt.noRedirect && t) { tok.clear(); location.replace("login.html?expired=1"); throw new Error("Please log in again."); }
    if (!res.ok) { const err = new Error(errMsg(body, res.status)); err.status = res.status; throw err; }
    return body;
  }

  async function download(path, name) {
    const blob = await api(path, { blob: true });
    const a = h("a", { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function toast(msg, bad) {
    $$(".toast").forEach((n) => n.remove());
    const n = h("div", { class: "toast" + (bad ? " bad" : ""), role: bad ? "alert" : "status", text: msg });
    document.body.append(n);
    setTimeout(() => n.remove(), 4000);
  }

  async function busy(btn, fn) {
    const label = btn.textContent;
    btn.disabled = true;
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = label; }
  }

  function confirmDialog(title, text, okLabel, extra) {
    return new Promise((resolve) => {
      const box = extra || h("span");
      const dlg = h("dialog", { "aria-labelledby": "cdt" },
        h("h2", { id: "cdt", text: title }), h("p", { text }), box,
        h("div", { class: "row end" },
          h("button", { class: "ghost", type: "button", onclick: () => dlg.close("no") }, "Cancel"),
          h("button", { class: "danger", type: "button", onclick: () => dlg.close("yes") }, okLabel || "Confirm")));
      dlg.addEventListener("close", () => { dlg.remove(); resolve(dlg.returnValue === "yes"); });
      document.body.append(dlg); dlg.showModal();
    });
  }

  const fmtDate = (iso, long) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, long ? { weekday: "long", day: "numeric", month: "long" } : { day: "numeric", month: "short" });
  };
  const fmtNum = (v, dp = 1) => (v == null ? "–" : Number(v).toFixed(dp).replace(/\.0+$/, ""));
  const fmtMin = (m) => (m == null ? "–" : m >= 60 ? `${Math.floor(m / 60)}h ${Math.round(m % 60)}m` : `${Math.round(m)}m`);
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const addDays = (iso, n) => { const [y, m, d] = iso.split("-").map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

  /* ---------- rating scale (radio buttons) ---------- */
  function scale(opts) {
    const { id, label, min, max, low, high, value, onchange } = opts;
    let cur = value == null ? null : Number(value);
    const group = h("div", { class: "scale", role: "radiogroup", "aria-labelledby": id + "-l" });
    const draw = () => $$("button", group).forEach((b) => b.setAttribute("aria-checked", String(Number(b.dataset.v) === cur)));
    for (let v = min; v <= max; v++) {
      group.append(h("button", { type: "button", role: "radio", "data-v": v, "aria-checked": "false", "aria-label": `${label}: ${v}`,
        onclick: () => { cur = cur === v ? null : v; draw(); onchange && onchange(cur); } }, String(v)));
    }
    draw();
    const wrap = h("div", { class: "q" }, h("div", { class: "lbl", id: id + "-l" }, label), group,
      h("div", { class: "ends" }, h("span", { text: `${min} · ${low}` }), h("span", { text: `${high} · ${max}` })));
    wrap.get = () => cur;
    wrap.set = (v) => { cur = v == null ? null : Number(v); draw(); };
    return wrap;
  }

  /* ---------- page shell ---------- */
  const ICON = {
    home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
    check: "M5 12l4 4 10-10M3 5h4M3 19h4",
    act: "M3 12h4l3-8 4 16 3-8h4",
    hist: "M4 5h16M4 12h16M4 19h10",
    rep: "M4 20V10M10 20V4M16 20v-7M22 20H2",
    bell: "M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0",
  };
  const icon = (k) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", ICON[k]); s.append(p); return s; };
  const NAV = [["dashboard.html", "Home", "home"], ["checkin.html", "Check-in", "check"], ["activities.html", "Activities", "act"], ["history.html", "History", "hist"], ["reports.html", "Reports", "rep"]];

  function logout(quiet) {
    api("/auth/logout", { method: "POST", noRedirect: true }).catch(() => {}).finally(() => { tok.clear(); location.replace("login.html" + (quiet ? "?out=1" : "")); });
  }

  function shell(active, me) {
    const here = location.pathname.split("/").pop() || "index.html";
    const link = (to, text, ic, cls) => h("a", { href: to, "aria-current": here === to ? "page" : false, class: cls }, ic ? icon(ic) : null, text);
    const staff = me.role === "admin" || me.role === "researcher";
    const bell = h("a", { class: "bell", href: "settings.html#notifications", "aria-label": "Notifications" }, icon("bell"), h("span", { class: "badge", id: "badge", hidden: true }));
    const more = h("details", { class: "more" }, h("summary", { text: "Menu" }),
      h("div", {}, link("connections.html", "App connections"), link("settings.html", "Settings & privacy"),
        staff ? link("admin.html", me.role === "admin" ? "Admin & research" : "Research dashboard") : null,
        link("privacy.html", "Privacy policy"), h("button", { type: "button", onclick: () => logout() }, "Log out")));
    document.body.prepend(
      h("a", { class: "skip", href: "#main" }, "Skip to content"),
      h("header", { class: "top" }, h("div", { class: "top-in" },
        h("a", { class: "brand", href: "dashboard.html" }, h("i"), "MindTrack"),
        h("nav", { class: "deskNav", "aria-label": "Main" }, NAV.map(([to, t]) => link(to, t))), bell, more)));
    document.body.append(h("nav", { class: "tabbar", "aria-label": "Main" }, NAV.map(([to, t, ic]) => link(to, t, ic))));
    document.addEventListener("click", (e) => { if (!more.contains(e.target)) more.open = false; });
    pollNotifications();
  }

  async function pollNotifications() {
    try {
      const n = await api("/notifications", { noRedirect: true });
      const b = $("#badge");
      if (b) { b.hidden = !n.unread; b.textContent = n.unread; }
      if ("Notification" in window && Notification.permission === "granted") {
        const prefs = await api("/notifications/preferences", { noRedirect: true });
        if (!prefs.browser_alerts) return;
        const shown = JSON.parse(sessionStorage.getItem("shown") || "[]");
        for (const it of n.items.filter((i) => !i.read && !shown.includes(i.id)).slice(0, 2)) {
          new Notification(it.title, { body: it.body }); shown.push(it.id);
        }
        sessionStorage.setItem("shown", JSON.stringify(shown));
      }
    } catch (e) { /* reminders are optional */ }
  }

  let idleTimer;
  function watchIdle() {
    const reset = () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => logout(true), IDLE_MS); };
    ["click", "keydown", "touchstart", "scroll"].forEach((ev) => addEventListener(ev, reset, { passive: true }));
    reset();
  }

  /* Every signed-in page starts here. */
  async function boot(opts = {}) {
    if (!tok.get()) { location.replace("login.html"); return new Promise(() => {}); }
    const me = await api("/me");
    const here = location.pathname.split("/").pop();
    if (!opts.setup && (me.needs_privacy_acceptance || !me.onboarding_complete)) { location.replace("onboarding.html"); return new Promise(() => {}); }
    if (opts.roles && !opts.roles.includes(me.role)) { location.replace("dashboard.html"); return new Promise(() => {}); }
    if (!opts.setup || here !== "onboarding.html") shell(opts.active, me);
    else document.body.prepend(h("a", { class: "skip", href: "#main" }, "Skip to content"));
    watchIdle();
    return me;
  }

  const NOTICE = "This app records and summarises what you tell it. It is not a medical device and cannot diagnose any condition. Patterns are possible associations, not causes.";
  const notice = () => h("p", { class: "hint", text: NOTICE });

  window.App = { api, tok, h, $, $$, clear, toast, busy, boot, confirmDialog, download, scale, fmtDate, fmtNum, fmtMin, todayStr, addDays, notice, logout, NOTICE };
})();
