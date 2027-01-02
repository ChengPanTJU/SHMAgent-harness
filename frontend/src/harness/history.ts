import { example, cases } from "./files.ts";
import { initial, describe, series, fmt } from "../analysis_chat.ts";
export const sessions = [];
let sequence = 0;
export function fresh(mode = "day", files = null) {
  const data = files || example(mode);
  const entry = {
    id: ++sequence,
    mode,
    data,
    p: initial(data, mode),
    turns: [],
    title: files ? files[0].file : cases[mode].title + " · 新对话",
    selected: -1,
  };
  sessions.unshift(entry);
  return entry;
}
export function remember(s, t) {
  if (!s.turns.length) s.title = t.q.slice(0, 45);
  s.p = t.p;
  s.turns.push(t);
  s.selected = s.turns.length - 1;
}
export function restore(s, i) {
  s.selected = i;
  s.p = s.turns[i].p;
}
export function latest(s) {
  return s.turns[s.selected] || null;
}
export function evidence(s, t) {
  const p = t.p,
    d = series(s.data, p),
    v = describe(d, p);
  return { p, d, v };
}
export function reviewCSV(s, t) {
  const { d, v, p } = evidence(s, t);
  const drop = new Set(p.drop),
    flags = new Set(v.review),
    ok = new Set(p.confirmed);
  return (
    "\uFEFFtime,value,status,row\n" +
    v.rows
      .map((i) =>
        [
          d.t[i],
          d.y[i] ?? "",
          d.y[i] === null
            ? "missing"
            : drop.has(i)
              ? "excluded"
              : ok.has(i)
                ? "confirmed"
                : flags.has(i)
                  ? "review"
                  : "kept",
          i + 2,
        ].join(","),
      )
      .join("\n") +
    "\n"
  );
}
export function reportLines(s, t) {
  const { d, p, v } = evidence(s, t),
    items = [
      ["分析任务", t.q],
      [
        "数据范围",
        d.file +
          " / " +
          d.label +
          " · " +
          d.t[p.lo] +
          " 至 " +
          d.t[p.hi] +
          " · " +
          (d.synthetic ? "合成示例" : "本地导入"),
      ],
      ["样本核对", t.proof],
      [
        "主要统计",
        v.n
          ? `均值 ${fmt(v.mean)}，中位数 ${fmt(v.mid)}，峰值 ${fmt(v.max)}（${d.t[v.top]}）。`
          : "未取得有效读数。",
      ],
    ];
  if (p.drop.length) items.push(["排除记录", p.drop.map((i) => d.t[i]).join("、")]);
  if (p.confirmed.length) items.push(["人工确认正常", p.confirmed.map((i) => d.t[i]).join("、")]);
  if (t.change) items.push(["本轮调整", t.change]);
  if (t.feedback) items.push(["本轮反馈", t.feedback]);
  for (const result of t.parts)
    items.push([
      result.headline,
      result.detail +
        (result.marks.length ? "\n依据行号（含表头） " + result.marks.map((i) => i + 2).join("、") : ""),
    ]);
  items.push([
    "运行信息",
    (t.meta?.name || "本地规则") +
      " · " +
      t.ms +
      " ms · " +
      (t.checked ? "已通过 Python 统计复算" : "浏览器核验"),
  ]);
  items.push(["解读范围", "分析仅覆盖所选数据和通道。异常标记与相关性用于复核，不据此判定结构安全。"]);
  return items;
}
export function reportMD(s, t) {
  const literal = (x) => String(x).replace(/([\\\x60*_[\]<>&#])/g, "\\$1");
  return (
    "# SHMAgent 2.0 · 数据分析报告\n\n" +
    reportLines(s, t)
      .map(([k, v]) => "## " + literal(k) + "\n\n" + literal(v))
      .join("\n\n") +
    "\n"
  );
}
