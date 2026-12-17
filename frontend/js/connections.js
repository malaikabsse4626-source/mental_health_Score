(async function () {
  const { api, h, $, boot, toast, fmtDate, confirmDialog, clear, notice } = App;
  await boot({ active: "connections" });
  $("#nt").replaceWith(notice());
  let data;

  /* ---- parsing a file the person chose (nothing leaves the browser until they confirm) ---- */
  function parseCSV(text) {
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x.trim() !== "")) rows.push(row); row = []; }
      else cell += c;
    }
    row.push(cell); if (row.some((x) => x.trim() !== "")) rows.push(row);
    return rows;
  }
  function parseFile(text, scopes) {
    let recs;
    const t = text.trim();
    if (t.startsWith("[") || t.startsWith("{")) { const j = JSON.parse(t); recs = Array.isArray(j) ? j : j.rows || []; }
    else { const [head, ...body] = parseCSV(t); const keys = head.map((k) => k.trim().toLowerCase()); recs = body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] || "").trim()]))); }
    const ok = [], bad = [];
    recs.forEach((r, i) => {
      const o = {}; const date = String(r.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad.push(i + 2);
      o.date = date; let any = false;
      for (const k of scopes) { const v = r[k]; if (v === "" || v == null) continue; const n = Number(v); if (!Number.isFinite(n) || n < 0) return bad.push(i + 2); o[k] = n; any = true; }
      any ? ok.push(o) : bad.push(i + 2);
    });
    return { ok, bad };
  }

  /* ---- consent dialog ---- */
  function consentDialog(provider) {
    const name = data.providers[provider];
    const boxes = Object.entries(data.scopes).map(([k, label]) => h("label", { class: "check" }, h("input", { type: "checkbox", value: k, checked: true }), h("span", {}, label)));
    const err = h("p", { class: "err", role: "alert", hidden: true });
    const dlg = h("dialog", { "aria-labelledby": "cdt2" }, h("h2", { id: "cdt2" }, `Connect ${name}?`),
      h("p", {}, data.explanation.what_we_collect), h("p", {}, h("strong", {}, "Never collected: "), data.explanation.what_we_never_collect),
      h("p", {}, data.explanation.how), h("p", {}, data.explanation.your_control),
      h("div", { class: "lbl" }, "Tick what you agree to share"), ...boxes, err,
      h("div", { class: "row end" }, h("button", { type: "button", class: "ghost", onclick: () => dlg.close() }, "Cancel"),
        h("button", { type: "button", class: "primary", onclick: async () => {
          const scopes = [...dlg.querySelectorAll("input:checked")].map((x) => x.value);
          if (!scopes.length) { err.textContent = "Choose at least one item, or press Cancel."; err.hidden = false; return; }
          try { await api("/connections", { method: "POST", body: { provider, consent: true, scopes } }); dlg.close(); toast(`${name} connected`); render(); } catch (e) { err.textContent = e.message; err.hidden = false; }
        } }, "I agree, connect")));
    dlg.addEventListener("close", () => dlg.remove()); document.body.append(dlg); dlg.showModal();
  }

  /* ---- import dialog ---- */
  function importDialog(c) {
    const out = h("div", { "aria-live": "polite" });
    let pending = null;
    const go = h("button", { type: "button", class: "primary", disabled: true }, "Import these rows");
    const file = h("input", { type: "file", id: "imf", accept: ".csv,.json,text/csv,application/json" });
    file.addEventListener("change", async () => {
      clear(out); go.disabled = true; pending = null;
      const f = file.files[0]; if (!f) return;
      if (f.size > 500000) { out.append(h("p", { class: "err" }, "That file is too large. Export a shorter period.")); return; }
      try {
        const { ok, bad } = parseFile(await f.text(), c.scopes);
        if (ok.length > 800) throw new Error("Please import at most 800 days at a time.");
        if (!ok.length) throw new Error("No usable rows found. Check the column names and dates (YYYY-MM-DD).");
        pending = ok; go.disabled = false;
        out.append(h("p", {}, `${ok.length} days ready` + (bad.length ? `, ${bad.length} rows skipped (lines ${bad.slice(0, 8).join(", ")}${bad.length > 8 ? "…" : ""}).` : ".")),
          h("div", { class: "tablewrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["date", ...c.scopes].map((k) => h("th", {}, k)))), h("tbody", {}, ok.slice(0, 6).map((r) => h("tr", {}, ["date", ...c.scopes].map((k) => h("td", {}, r[k] == null ? "–" : r[k]))))))),
          ok.length > 6 ? h("p", { class: "hint" }, `Showing the first 6 of ${ok.length}.`) : null);
      } catch (e) { out.append(h("p", { class: "err", role: "alert" }, e.message)); }
    });
    go.onclick = async () => { try { const r = await api(`/connections/${c.id}/import`, { method: "POST", body: { rows: pending } }); dlg.close(); toast(`Imported ${r.saved} values`); render(); } catch (e) { out.append(h("p", { class: "err", role: "alert" }, e.message)); } };
    const tpl = h("button", { type: "button", class: "ghost", onclick: () => { const a = h("a", { href: URL.createObjectURL(new Blob([data.file_format.example + "\n"], { type: "text/csv" })), download: "usage_template.csv" }); document.body.append(a); a.click(); a.remove(); } }, "Download example file");
    const dlg = h("dialog", { "aria-labelledby": "imt" }, h("h2", { id: "imt" }, `Import ${c.name} usage`),
      h("p", { class: "small muted" }, "Choose a CSV or JSON file you exported yourself. Columns: date (YYYY-MM-DD), " + c.scopes.join(", ") + ". Columns you did not agree to share are ignored."),
      tpl, h("label", { for: "imf" }, "File"), file, out, h("div", { class: "row end" }, h("button", { type: "button", class: "ghost", onclick: () => dlg.close() }, "Cancel"), go));
    dlg.addEventListener("close", () => dlg.remove()); document.body.append(dlg); dlg.showModal();
  }

  async function disconnect(c) {
    const del = h("input", { type: "checkbox", id: "dd" });
    const ok = await confirmDialog(`Disconnect ${c.name}?`, "No more data can be imported. You can reconnect later.", "Disconnect", h("label", { class: "check" }, del, h("span", {}, "Also delete everything imported from this app")));
    if (!ok) return;
    try { const r = await api(`/connections/${c.id}/disconnect?delete_data=${del.checked}`, { method: "POST" }); toast(del.checked ? `Disconnected. ${r.values_deleted} values deleted.` : "Disconnected"); render(); } catch (e) { toast(e.message, true); }
  }
  async function wipe(c) {
    if (!(await confirmDialog("Delete imported data?", `All usage values imported from ${c.name} will be removed permanently. Your check-ins are not affected.`, "Delete"))) return;
    try { const r = await api(`/connections/${c.id}/data`, { method: "DELETE" }); toast(`${r.values_deleted} values deleted`); render(); } catch (e) { toast(e.message, true); }
  }

  async function render() {
    data = await api("/connections");
    clear($("#explain")).append(h("h2", {}, "How this works"), h("p", {}, data.explanation.what_we_collect), h("p", {}, h("strong", {}, "Never collected: "), data.explanation.what_we_never_collect),
      h("p", {}, data.explanation.how), h("p", { class: "small muted" }, "Social apps do not share live usage with outside apps, so a file you export yourself is the safe, honest route. No password or login is ever requested."));
    clear($("#prov")).append(...Object.entries(data.providers).map(([k, v]) => h("option", { value: k }, v)));
    const list = clear($("#list"));
    if (!data.connections.length) list.append(h("div", { class: "card empty span2" }, "Nothing connected. That is fine; everything else works without it."));
    data.connections.forEach((c) => {
      const live = c.status === "connected";
      const btns = h("div", { class: "row" });
      if (live) btns.append(h("button", { type: "button", class: "primary", onclick: () => importDialog(c) }, "Import file"));
      if (c.status !== "disconnected") btns.append(h("button", { type: "button", onclick: async () => { try { await api(`/connections/${c.id}/renew`, { method: "POST" }); toast("Renewed"); render(); } catch (e) { toast(e.message, true); } } }, c.status === "expired" ? "Renew access" : "Extend"), h("button", { type: "button", onclick: () => disconnect(c) }, "Disconnect"));
      else btns.append(h("button", { type: "button", onclick: () => { $("#prov").value = c.provider; consentDialog(c.provider); } }, "Reconnect"));
      if (c.days_imported) btns.append(h("button", { type: "button", class: "ghost", onclick: () => wipe(c) }, "Delete imported data"));
      list.append(h("section", { class: "card", "aria-label": c.name }, h("div", { class: "row between" }, h("h2", {}, c.name), h("span", { class: "pill" + (live ? "" : c.status === "expired" ? " warn" : " bad") }, c.status)),
        h("div", { class: "kv" }, h("span", { class: "muted" }, "Sharing"), h("span", {}, c.scopes.map((s) => data.scopes[s]).join("; "))),
        h("div", { class: "kv" }, h("span", { class: "muted" }, c.status === "expired" ? "Expired" : "Access until"), h("span", {}, fmtDate(c.expires_at.slice(0, 10), true))),
        h("div", { class: "kv" }, h("span", { class: "muted" }, "Imported"), h("span", {}, c.days_imported ? `${c.days_imported} days (${fmtDate(c.first_day)} to ${fmtDate(c.last_day)})` : "Nothing yet")), btns));
    });
  }
  $("#add").onclick = () => consentDialog($("#prov").value);
  await render();
})();
