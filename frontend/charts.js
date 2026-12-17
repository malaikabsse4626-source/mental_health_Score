/* Small accessible SVG charts: line, bar, scatter. Each also offers its numbers as a table. */
(function () {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const s = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text != null) n.textContent = text; return n; };
  const W = 640, PAD = { l: 38, r: 12, t: 12, b: 28 };

  function frame(root, H, label) {
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": label });
    root.replaceChildren(svg);
    return svg;
  }
  function niceMax(v) { if (v <= 10) return Math.max(5, Math.ceil(v)); const p = 10 ** Math.floor(Math.log10(v)); return Math.ceil(v / p) * p; }
  function axes(svg, H, yMin, yMax, ticks = 5) {
    for (let i = 0; i <= ticks; i++) {
      const v = yMin + ((yMax - yMin) * i) / ticks, y = H - PAD.b - ((H - PAD.t - PAD.b) * i) / ticks;
      svg.append(s("line", { x1: PAD.l, x2: W - PAD.r, y1: y, y2: y, class: "grid" }));
      svg.append(s("text", { x: PAD.l - 6, y: y + 4, "text-anchor": "end" }, String(+v.toFixed(1))));
    }
  }
  function tableOf(root, head, rows) {
    const d = document.createElement("details"); d.className = "tbl";
    const sm = document.createElement("summary"); sm.textContent = "View as table"; d.append(sm);
    const wrap = document.createElement("div"); wrap.className = "tablewrap";
    const t = document.createElement("table");
    const th = t.createTHead().insertRow(); head.forEach((x) => { const c = document.createElement("th"); c.textContent = x; th.append(c); });
    const tb = t.createTBody(); rows.slice(0, 400).forEach((r) => { const tr = tb.insertRow(); r.forEach((x) => { tr.insertCell().textContent = x == null ? "–" : x; }); });
    wrap.append(t); d.append(wrap); root.append(d);
  }
  function legend(root, series) {
    if (series.length < 2) return;
    const l = document.createElement("div"); l.className = "legend";
    series.forEach((x, i) => { const sp = document.createElement("span"); const sw = document.createElement("i"); sw.className = "s" + i; sp.append(sw, x.name); l.append(sp); });
    root.append(l);
  }
  const empty = (root, msg) => { const d = document.createElement("div"); d.className = "empty"; d.textContent = msg || "No data yet."; root.replaceChildren(d); };

  /* series: [{name, values:[number|null]}], labels: [string] */
  function line(root, { labels, series, yMin = 0, yMax, H = 240, title, unit = "" }) {
    const all = series.flatMap((x) => x.values).filter((v) => v != null);
    if (!all.length) return empty(root, "Nothing recorded in this period yet.");
    yMax = yMax || niceMax(Math.max(...all));
    const svg = frame(root, H, `${title || "Line chart"}. ${series.map((x) => x.name).join(", ")}. ${all.length} values.`);
    axes(svg, H, yMin, yMax);
    const n = labels.length, X = (i) => PAD.l + ((W - PAD.l - PAD.r) * (n === 1 ? 0.5 : i / (n - 1))), Y = (v) => H - PAD.b - ((H - PAD.t - PAD.b) * (v - yMin)) / (yMax - yMin);
    const step = Math.max(1, Math.ceil(n / 7));
    labels.forEach((l, i) => { if (i % step === 0 || i === n - 1) svg.append(s("text", { x: X(i), y: H - 8, "text-anchor": "middle" }, l)); });
    series.forEach((x, k) => {
      let d = "", pen = false;
      x.values.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; });
      svg.append(s("path", { d, class: `ln s${k}` }));
      x.values.forEach((v, i) => { if (v != null) { const c = s("circle", { cx: X(i), cy: Y(v), r: n > 45 ? 2 : 3.5, class: "s" + k }); c.append(s("title", {}, `${x.name}, ${labels[i]}: ${+v.toFixed(2)}${unit}`)); svg.append(c); } });
    });
    legend(root, series);
    tableOf(root, ["Date", ...series.map((x) => x.name)], labels.map((l, i) => [l, ...series.map((x) => (x.values[i] == null ? null : +x.values[i].toFixed(2)))]));
  }

  /* items: [{label, value|null, note}] */
  function bars(root, { items, yMin = 0, yMax, H = 220, title, unit = "" }) {
    const vals = items.map((i) => i.value).filter((v) => v != null);
    if (!vals.length) return empty(root, "Nothing recorded in this period yet.");
    yMax = yMax || niceMax(Math.max(...vals));
    const svg = frame(root, H, `${title || "Bar chart"}. ${vals.length} values.`);
    axes(svg, H, yMin, yMax);
    const n = items.length, slot = (W - PAD.l - PAD.r) / n, bw = Math.min(40, slot * 0.7);
    const step = Math.max(1, Math.ceil(n / 8));
    items.forEach((it, i) => {
      const cx = PAD.l + slot * i + slot / 2;
      if (i % step === 0) svg.append(s("text", { x: cx, y: H - 8, "text-anchor": "middle" }, it.label));
      if (it.value == null) return;
      const y = H - PAD.b - ((H - PAD.t - PAD.b) * (it.value - yMin)) / (yMax - yMin);
      const r = s("rect", { x: cx - bw / 2, y, width: bw, height: Math.max(1, H - PAD.b - y), class: "bar s0" });
      r.append(s("title", {}, `${it.label}: ${+it.value.toFixed(2)}${unit}${it.note ? " (" + it.note + ")" : ""}`)); svg.append(r);
    });
    tableOf(root, ["Period", "Average", "Days"], items.map((i) => [i.label, i.value == null ? null : +i.value.toFixed(2), i.note]));
  }

  /* points: [{x,y}] */
  function scatter(root, { points, xLabel, yLabel, yMin = 0, yMax = 10, H = 240 }) {
    if (points.length < 2) return empty(root, "Not enough days with both values yet.");
    const xs = points.map((p) => p.x), xMin = Math.min(...xs), xMaxRaw = Math.max(...xs), xMax = xMaxRaw === xMin ? xMin + 1 : xMaxRaw;
    const svg = frame(root, H, `Scatter chart of ${yLabel} against ${xLabel}, ${points.length} days.`);
    axes(svg, H, yMin, yMax);
    const X = (v) => PAD.l + ((W - PAD.l - PAD.r) * (v - xMin)) / (xMax - xMin), Y = (v) => H - PAD.b - ((H - PAD.t - PAD.b) * (v - yMin)) / (yMax - yMin);
    [xMin, (xMin + xMax) / 2, xMax].forEach((v) => svg.append(s("text", { x: X(v), y: H - 8, "text-anchor": "middle" }, String(+v.toFixed(1)))));
    svg.append(s("text", { x: W / 2, y: H - 0, "text-anchor": "middle" }, ""));
    points.forEach((p) => { const c = s("circle", { cx: X(p.x), cy: Y(p.y), r: 4, class: "s0", "fill-opacity": ".55" }); c.append(s("title", {}, `${xLabel}: ${p.x}, ${yLabel}: ${p.y}`)); svg.append(c); });
    const n = points.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = points.reduce((a, p) => a + p.y, 0) / n;
    const sxx = points.reduce((a, p) => a + (p.x - mx) ** 2, 0), sxy = points.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0);
    if (sxx > 0) { const b = sxy / sxx, a = my - b * mx; svg.append(s("line", { x1: X(xMin), y1: Y(Math.min(yMax, Math.max(yMin, a + b * xMin))), x2: X(xMax), y2: Y(Math.min(yMax, Math.max(yMin, a + b * xMax))), class: "trend" })); }
    const cap = document.createElement("div"); cap.className = "hint"; cap.textContent = `Across: ${xLabel}. Up: ${yLabel}. Dashed line shows the overall tilt.`; root.append(cap);
    tableOf(root, [xLabel, yLabel], points.map((p) => [p.x, p.y]));
  }

  window.Charts = { line, bars, scatter };
})();
