import { escape, icon } from "../shared/dom.ts";
import { fmt, series, describe, labels } from "../analysis_chat.ts";
import { cases } from "./files.ts";
import { latest, sessions, evidence } from "./history.ts";
import { reportLines } from "./history.ts";
import { graph } from "../chart.ts";

const e = escape;
export function btn(action, word, id: string | number = "", cls = "", ico = "") {
  return `<button class="${cls}" data-act="${action}" data-id="${e(id)}">${ico ? icon(ico) : ""}${e(word)}</button>`;
}
export const starters = {
  day: [
    ["pulse", "定位异常变化", "找出异常变化，列出判断依据并检查邻近读数。"],
    ["shield", "检查数据质量", "帮我检查数据质量、缺失位置和有效样本量。"],
    ["chart", "比较前后趋势", "比较前后半段均值，分析趋势与峰值。"],
  ],
  week: [
    ["chart", "分析一周变化", "长期分析，检查数据质量、趋势和温度影响。"],
    ["pulse", "排查环境因素", "温度能否解释应变趋势？查看回归残差。"],
    ["grid", "对照两个测点", "分析应变 A 和应变 B 的相关性，比较前后均值。"],
  ],
  event: [
    ["pulse", "分析事件响应", "对比振动事件前、中、后的均方根，分析主频。"],
    ["chart", "查看频谱", "计算加速度 A 的主频和峰值。"],
    ["grid", "对比双通道", "比较加速度 A 与加速度 B 的同步相关性。"],
  ],
  custom: [
    ["shield", "检查数据质量", "检查数据质量、有效样本量和缺失位置。"],
    ["pulse", "定位异常变化", "筛查异常并检查邻近读数。"],
    ["chart", "分析时序变化", "计算总体趋势和前后半段均值。"],
  ],
};
export function welcome(s) {
  const copy = {
    day: ["这组数据有什么变化？", "从一天的模拟读数开始，沿着异常点继续追问。"],
    week: ["温度能解释这次变化吗？", "对照两路应变与温度记录，检查一周的变化。"],
    event: ["振动集中在哪个时段？", "从 12 秒双通道信号中提取事件响应和主频。"],
    custom: ["从哪一项开始分析？", "文件保存在本页。可在数据视图切换通道与区间。"],
  };
  const [title, subtitle] = copy[s.mode];
  return `<div class="welcome"><div class="introLogo">${icon("pulse")}</div>
 <h1>${title}</h1><p>${subtitle}</p><div class="starts">${starters[s.mode].map(([ic, label, desc], i) => `<button data-act="start" data-id="${i}"><span class="square c${i}">${icon(ic)}</span><span><b>${label}</b><small>${desc}</small></span>${icon("go")}</button>`).join("")}</div>
 <div class="examples">${btn("cases", "切换示例数据", "", "link", "db")}${btn("help", "可以问什么？", "", "link", "help")}</div></div>`;
}
export function stepList(t) {
  return `<ol class="steps">${t.trace.map((x) => `<li class="${x.flag}"><b>${e(x.label)}</b><span>${x.ms} ms</span><p>${e(x.note)}</p></li>`).join("")}</ol>`;
}
export function turnHTML(s, t, i) {
  const { d, p, v } = evidence(s, t),
    last = s.selected === i,
    cl = t.parts.some((x) => !x.ok) || t.modelError ? "warn" : "ok";
  const follow = [];
  if (v.n > 1 && v.top >= 0 && !p.drop.length) follow.push("排除刚才的峰值，重算均值和样本量");
  if (p.drop.length || p.confirmed.length) follow.push("恢复原始数据，重新分析异常");
  if (s.mode === "week" && !p.tools.includes("model")) follow.push("温度能解释这个变化吗？做回归分析");
  if (s.mode === "event" && !p.tools.includes("spectrum")) follow.push("查看主频");
  if (!p.tools.includes("compare") && v.n > 1) follow.push("比较前后半段的均值");
  if (!p.tools.includes("outlier") && s.mode === "day") follow.push("重新检查异常与缺失");
  const part = (x) =>
    `<div class="finding"><b>${e(x.headline)}</b><p>${e(x.detail)}</p>${
      x.marks.length
        ? `<div class="marks">${x.marks
            .slice(0, 4)
            .map((j) => btn("evidence", d.t[j], i + "-" + j, "stamp"))
            .join("")}</div>`
        : ""
    }</div>`;
  return `<article id="turn${i}" class="turn ${last ? "current" : ""}"><div class="query">${e(t.q)}</div>
 <div class="speaker"><span>${icon("pulse")}</span><b>SHMAgent</b><small>${e(t.meta?.name || "本地分析")} · ${e(d.label)}</small></div>
 <details class="process"><summary>${icon("chevron")}分析过程<span class="${cl}">${t.trace.length} 步 · ${t.ms} ms</span></summary>${stepList(t)}</details>
 ${t.modelError ? '<p class="warning">未采用模型计划，本轮使用本地规则。</p>' : ""}
 ${t.change ? `<p class="change">${e(t.change)}${v.excluded && Number.isFinite(t.previous) && t.change.startsWith("排除") ? " · 调整前均值 " + fmt(t.previous) : ""}</p>` : ""}
 ${t.answer ? `<p class="simple">${e(t.answer)}</p>` : t.parts.map(part).join("")}
 <div class="tools">${btn("restoreTurn", last ? "查看报告" : "回看本轮", i, "link", "file")}${btn("feedback", t.feedback ? "已反馈" : "反馈", i, "link", "chat")}${btn("turnFiles", "导出", i, "link", "down")}</div>
 ${t.feedback ? `<p class="remark">${e(t.feedback)}</p>` : ""}
 ${
   last
     ? `<div class="follow">${follow
         .slice(0, 2)
         .map((q) => btn("follow", q, q))
         .join("")}</div>`
     : ""
 }</article>`;
}
export function options(data, id, skip = "") {
  return data
    .filter((d) => d.id !== skip)
    .map(
      (d) =>
        `<option value="${e(d.id)}" ${id === d.id ? "selected" : ""}>${e(d.label)}${d.unit ? " · " + d.unit : ""}${!d.synthetic ? " / " + e(d.file) : ""}</option>`,
    )
    .join("");
}
export function rowTable(s, focus, page, v) {
  const p = s.p,
    d = series(s.data, p),
    start = Math.floor(Math.max(0, focus >= p.lo ? focus - p.lo : page * 8) / 8) * 8,
    n = v.rows.length;
  const review = new Set(v.review),
    marks = new Set(p.confirmed),
    blocked = new Set(p.drop);
  const table = v.rows
    .slice(start, start + 8)
    .map((i) => {
      const [label, cls] = blocked.has(i)
        ? ["已排除", "muted"]
        : marks.has(i)
          ? ["已确认", "ok"]
          : review.has(i)
            ? ["待复核", "hot"]
            : d.y[i] == null
              ? ["缺失", "muted"]
              : ["有效", "ok"];
      return `<tr class="${i === focus ? "active" : ""}"><td>${btn("point", d.t[i], i, "timeLink")}</td><td>${fmt(d.y[i], 4)}</td><td><span class="tag ${cls}">${label}</span></td><td>${d.y[i] != null ? btn("judge", "复核", i, "link") : ""}</td></tr>`;
    })
    .join("");
  return `<div class="card readings"><div class="subhead"><b>原始读数</b><div>${btn("prevPoint", "待复核 " + v.review.length, "", "link")}${btn("missing", "缺失 " + v.missing.length, "", "link")}</div></div>
 <table><thead><tr><th>时间</th><th>读数${d.unit ? " / " + d.unit : ""}</th><th>状态</th><th>操作</th></tr></thead><tbody>${table}</tbody></table>
 <div class="pager"><span>${start + 1} – ${Math.min(start + 8, n)} / ${n}</span>${btn("page", "上页", Math.max(0, start / 8 - 1), "link")}${btn("page", "下页", Math.min(Math.ceil(n / 8) - 1, start / 8 + 1), "link")}</div></div>`;
}
export function chartPane(s, ui) {
  const { data, p } = s,
    d = series(data, p),
    v = describe(d, p),
    b = data.find((z) => z.id === p.b);
  const stat = (label, value, cls = "") =>
    `<div><span>${label}</span><strong class="${cls}">${value}</strong></div>`;
  const window = p.lo !== 0 || p.hi !== d.y.length - 1;
  const shown = ui.focus >= p.lo && ui.focus <= p.hi;
  return `<div class="card data">
 <div class="subhead"><label class="sel"><i>${icon("db")}</i><select aria-label="主通道" id="primary">${options(data, p.a)}</select></label>${btn("window", "分析范围", "", "link", "settings")}</div>
 <div class="fileLabel">${e(d.file)} · ${d.synthetic ? "模拟数据" : "本地 CSV"} · ${v.rows.length} 条记录</div>
 <div class="stats">${stat("有效样本", v.n)}${stat("平均值", fmt(v.mean))}${stat("峰值", fmt(v.max))}${stat("待复核", v.review.length, v.review.length ? "orange" : "")}</div>
 <div class="plot" id="plot">${graph(data, p, ui.focus, ui.overlay)}<output hidden id="hover"></output></div>
 <div class="legend"><span>${e(d.label)}</span>${b ? btn("overlay", ui.overlay ? "隐藏对照" : "叠加 " + b.label, "", "link") : ""}<span>待复核</span><span>缺失</span></div>
 ${b && ui.overlay ? `<p class="muted note">紫线为 ${e(b.label)}，独立缩放。纵轴对应主通道。</p>` : ""}
 <div class="rangeFoot"><span>${shown ? e(d.t[ui.focus]) + "　" + fmt(d.y[ui.focus], 4) : e(d.t[p.lo]) + " – " + e(d.t[p.hi])}</span>${shown ? btn("judge", "复核此点", ui.focus, "link") : window ? btn("resetRange", "恢复全段", "", "link") : "<small>点选读数 · 拖动框选</small>"}</div>
 </div>${rowTable(s, ui.focus, ui.page, v)}`;
}
export function resultPane(s, what) {
  const t = latest(s);
  if (!t)
    return `<div class="empty">${icon("file")}<h3>还没有分析结果</h3><p>运行一项分析后，可查看证据、报告和每一步的运行记录。</p>${btn("start", "运行首个示例", 0, "pill accent", "go")}</div>`;
  const tabs = s.turns
    .map(
      (x, i) =>
        `<option value="${i}" ${t === x ? "selected" : ""}>第 ${i + 1} 轮 · ${e(x.q.slice(0, 24))}</option>`,
    )
    .join("");
  return `<div class="card report"><label class="sel"><select id="record" aria-label="选择分析轮次">${tabs}</select></label>
 ${
   what === "trace"
     ? `<h2>本轮执行记录</h2><p class="muted">${e(t.meta?.name || "本地规则")} · ${t.ms} ms ${t.meta?.input ? " · 输入 / 输出 " + t.meta.input + " / " + t.meta.output + " tokens" : ""}</p>${stepList(t)}${btn("rerun", "按本轮参数重新运行", "", "pill", "refresh")}`
     : `<div class="subhead"><h2>综合报告</h2>${btn("files", "导出报告", "", "link", "down")}</div>${reportLines(
         s,
         t,
       )
         .map(([k, v]) => `<section><b>${e(k)}</b><p>${e(v)}</p></section>`)
         .join("")}`
 }
 </div>`;
}
export function recents(s) {
  return sessions
    .slice(0, 16)
    .map(
      (h) =>
        `<div class="recent ${h === s ? "active" : ""}">${btn("session", h.title, h.id, "", "chat")}<button class="iconbtn" aria-label="删除对话" data-act="del" data-id="${h.id}">${icon("trash")}</button></div>`,
    )
    .join("");
}
