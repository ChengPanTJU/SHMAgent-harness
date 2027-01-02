import { escape } from "./shared/dom.ts";
import { describe, series, fmt } from "./analysis_chat.ts";

export function graph(data, p, focus = -1, compare = false) {
  const d = series(data, p),
    s = describe(d, p),
    b = compare && data.find((d) => d.id === p.b);
  const width = 548,
    height = 239,
    x0 = 53,
    x1 = 519,
    top = 22,
    bottom = 200,
    span = p.hi - p.lo;
  const X = (i) => (span ? x0 + ((x1 - x0) * (i - p.lo)) / span : (x0 + x1) / 2);
  const values = s.rows.map((i) => d.y[i]).filter((v) => v != null);
  const max = values.length ? Math.max(...values) : 1,
    min = values.length ? Math.min(...values) : 0;
  const pad = max === min ? Math.max(0.25, Math.abs(max) * 0.06) : (max - min) * 0.12,
    high = max + pad,
    low = min - pad;
  const Y = (v) => bottom - ((bottom - top) * (v - low)) / (high - low);
  const line = (a, b, c, e, color, width = 1, dots = "") =>
    `<line x1="${a}" y1="${b}" x2="${c}" y2="${e}" stroke="${color}" stroke-width="${width}" stroke-dasharray="${dots}"/>`;
  const txt = (x, y, cap, align = "middle", color = "#60778e", weight = 450) =>
    `<text x="${x}" y="${y}" text-anchor="${align}" fill="${color}" font-weight="${weight}">${escape(cap)}</text>`;
  const circle = (x, y, c, r, f = "#fff") =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="${c}" stroke-width="2"/>`;
  const cx = (v) => +v.toFixed(2);
  let svg = `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escape(d.label)}读数趋势图" font-family="Segoe UI,Arial,sans-serif" font-size="12"><defs><linearGradient x1="0" y1="0" x2="0" y2="1" id="wash"><stop offset="0%" stop-color="#14afa1" stop-opacity=".25"/><stop offset="100%" stop-color="#14afa1" stop-opacity=".015"/></linearGradient></defs>`;
  for (let j = 0; j <= 4; j++) {
    let v = low + (j * (high - low)) / 4;
    svg += line(x0, Y(v), x1, Y(v), "#dfe7ed", 1, j ? "3 4" : "") + txt(x0 - 10, Y(v) + 4, fmt(v, 2), "end");
  }
  const ticks = Math.min(span, d.t[p.lo].length > 10 ? 2 : 4);
  for (let j = 0; j <= ticks; j++) {
    const ix = p.lo + (ticks ? Math.round((j * span) / ticks) : 0);
    svg += txt(
      X(ix),
      224,
      d.t[ix].slice(0, 19),
      j === 0 && ticks ? "start" : j === ticks && ticks ? "end" : "middle",
    );
  }
  if (p.mode === "event" || p.tools.includes("event")) {
    const a = X(Math.max(p.lo, p.zone[0])),
      b = X(Math.min(p.hi, p.zone[1]));
    if (b > a)
      svg += `<rect x="${a}" width="${b - a}" y="${top}" height="${bottom - top}" rx="4" fill="#f59e0b" opacity=".105"/>`;
  }
  const drop = new Set(p.drop),
    flag = new Set(s.review);
  function path(get, mapY, primary) {
    const chunks = [];
    let part = [];
    for (const i of s.rows) {
      const v = get(i);
      if (v == null || (primary && drop.has(i))) {
        if (part.length) chunks.push(part);
        part = [];
        continue;
      }
      part.push([cx(X(i)), cx(mapY(v))]);
    }
    if (part.length) chunks.push(part);
    const color = primary ? "#008c83" : "#7680dc";
    for (const pack of chunks) {
      const points = pack.map((a) => a.join(",")).join(" ");
      if (primary && span < 350)
        svg += `<polygon points="${pack[0][0]},${bottom} ${points} ${pack.at(-1)[0]},${bottom}" fill="url(#wash)"/>`;
      svg += `<polyline points="${points}" stroke="${color}" stroke-width="${primary ? (span > 250 ? 1.55 : 2.5) : 1.75}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
      if (pack.length === 1 || span < 40)
        for (const [x, y] of pack) svg += circle(x, y, color, primary ? 2.7 : 1.9);
    }
  }
  if (b) {
    const lookup = new Map<string, number>(b.t.map((t, i) => [t, b.y[i]])),
      v = s.rows.map((i) => lookup.get(d.t[i])).filter((x) => x != null);
    if (v.length) {
      const lo = Math.min(...v),
        hi = Math.max(...v);
      path(
        (i) => lookup.get(d.t[i]),
        (x) => (hi === lo ? 111 : bottom - 17 - ((bottom - top - 34) * (x - lo)) / (hi - lo)),
        false,
      );
    }
  }
  path((i) => d.y[i], Y, true);
  // Mark dense runs along the time axis to keep the waveform visible.
  function markers(indices, color, offset, point) {
    if (indices.length <= 18) {
      for (const i of indices) svg += point(i);
      return;
    }
    const pixels = new Set(indices.map((i) => Math.round(X(i))));
    for (const x of pixels) svg += line(x, bottom + offset, x, bottom + offset + 3, color, 1.65);
  }
  markers(
    s.missing,
    "#8396ab",
    1,
    (i) => line(X(i), top, X(i), bottom, "#a8b8c7", 1, "3 4") + circle(X(i), bottom, "#8396ab", 3),
  );
  markers(s.review, "#ea772e", 5, (i) => circle(X(i), Y(d.y[i]), "#fff", 4.7, "#ea772e"));
  markers(
    p.drop.filter((i) => i >= p.lo && i <= p.hi && d.y[i] != null),
    "#8899a4",
    9,
    (i) => circle(X(i), Y(d.y[i]), "#8899a4", 4),
  );
  if (s.top >= 0 && s.n > 1) {
    const x = X(s.top),
      y = Y(s.max),
      tag = fmt(s.max),
      w = tag.length * 7 + 16,
      left = Math.max(x0, Math.min(x - w / 2, x1 - w)),
      color = flag.has(s.top) ? "#c55719" : "#007d73";
    svg +=
      `<rect x="${left}" y="${y - 32}" rx="5" width="${w}" height="21" fill="${color}"/>` +
      txt(left + w / 2, y - 17, tag, "middle", "#fff", 650) +
      circle(x, y, color, 4, color);
  }
  if (focus >= p.lo && focus <= p.hi)
    svg +=
      line(X(focus), top, X(focus), bottom, "#204365", 1.2, "4 3") +
      circle(X(focus), d.y[focus] == null ? bottom : Y(d.y[focus]), "#122f49", 5);
  return svg + "</svg>";
}
export function atPoint(el, e, p) {
  const r = el.getBoundingClientRect(),
    ratio = Math.max(0, Math.min(1, (((e.clientX - r.left) / r.width) * 548 - 53) / 466));
  return Math.round(p.lo + ratio * (p.hi - p.lo));
}
