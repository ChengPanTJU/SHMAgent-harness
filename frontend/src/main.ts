import { icon, el, escape, autoSize, errorText } from "./shared/dom.ts";
import { parseCSV, cases, example, download, csv } from "./harness/files.ts";
import { initial, series, describe, fmt, byChannel, labels } from "./analysis_chat.ts";
import { fresh, sessions, remember, restore, latest, reviewCSV, reportMD } from "./harness/history.ts";
import { investigate, companion } from "./harness/turn.ts";
import { btn, welcome, starters, turnHTML, chartPane, resultPane, options, recents } from "./harness/view.ts";
import { reportHTML, pythonSource } from "./shared/markdown.ts";
import { graph, atPoint } from "./chart.ts";
import { benchmark } from "./bench.ts";

const $ = el,
  e = escape,
  modal = $<HTMLDialogElement>("#modal"),
  input = $<HTMLTextAreaElement>("#question");
for (const i of document.querySelectorAll<HTMLElement>("[data-icon]")) i.innerHTML = icon(i.dataset.icon);
let s = fresh(),
  ui = { tab: "chart", mobile: "talk", focus: -1, overlay: false, page: 0 },
  engine = "local",
  thorough = true,
  busy = null,
  timer,
  bench = [],
  drag = null,
  seq = 0,
  activity = "",
  loading = false;
const titles = { day: "自由问答", week: "长期分析", event: "事件分析", custom: "文件分析" };
const engines = { local: "本地计算", native: "浏览器模型", ollama: "本机 Ollama" };
const active = () => series(s.data, s.p);
function toast(msg) {
  clearTimeout(timer);
  $("#toast").hidden = false;
  $("#toast").textContent = msg;
  timer = setTimeout(() => ($("#toast").hidden = true), 4500);
}
function pop(title, body) {
  $("#modalTitle").textContent = title;
  $("#modalInner").innerHTML = body;
  if (!modal.open) modal.showModal();
  $("#modalInner").scrollTop = 0;
}
function navClose() {
  document.body.classList.remove("open");
}
function scrollChat() {
  const box = $("#conversation");
  box.scrollTop = box.scrollHeight;
}
function controls() {
  const d = active(),
    p = s.p;
  $("#crumb").textContent = titles[s.mode];
  $("#type").textContent = d.synthetic ? cases[s.mode]?.tag + " · 模拟数据" : "本地数据";
  $("#fileCount").textContent = String(new Set(s.data.map((d) => d.file)).size + s.turns.length * 5);
  $("#engine").innerHTML = '<i class="dot"></i>' + engines[engine] + icon("chevron");
  $("#source").innerHTML = icon("db") + e(d.label) + " " + icon("chevron");
  $("#filter").textContent =
    (p.lo || p.hi < d.y.length - 1 ? d.t[p.lo] + " – " + d.t[p.hi] : "全部时段") +
    (p.drop.length ? " · 排除 " + p.drop.length : "");
  $("#reviewMode").innerHTML = icon("shield") + (thorough ? "加强复核" : "基础核验");
  $("#reviewMode").classList.toggle("on", thorough);
  $("#send").innerHTML = icon(busy ? "stop" : "arrow");
  $("#send").setAttribute("aria-label", busy ? "停止分析" : "发送问题");
  $("#send").classList.toggle("stop", !!busy);
  document
    .querySelectorAll<HTMLElement>('nav [data-act="mode"]')
    .forEach((el) =>
      el.classList.toggle(
        "active",
        el.dataset.id === s.mode || (s.mode === "custom" && el.dataset.id === "day"),
      ),
    );
  $("#recent").innerHTML = recents(s);
}
function renderRight(reset = false) {
  const right = $("#right"),
    keep = reset ? 0 : right.scrollTop;
  $(".board").classList.toggle("peek", ui.mobile !== "talk");
  document
    .querySelectorAll<HTMLElement>('[data-act="view"]')
    .forEach((el) =>
      el.classList.toggle(
        "active",
        el.dataset.id === ui.tab && (!el.closest("#mobileTabs") || ui.mobile !== "talk"),
      ),
    );
  $('[data-act="talk"]').classList.toggle("active", ui.mobile === "talk");
  right.innerHTML = ui.tab === "chart" ? chartPane(s, ui) : resultPane(s, ui.tab);
  right.scrollTop = keep;
}
function render(reset = true) {
  controls();
  $("#messages").innerHTML = s.turns.length ? s.turns.map((t, i) => turnHTML(s, t, i)).join("") : welcome(s);
  $("#conversation").classList.toggle("opening", !s.turns.length);
  renderRight(reset);
  if (reset) scrollChat();
}
function changeSession(newSession) {
  s = newSession;
  ui = { tab: "chart", mobile: "talk", focus: -1, overlay: false, page: 0 };
  input.value = "";
  autoSize(input);
  navClose();
  modal.close();
  render();
}
function selectTurn(i) {
  if (!s.turns[i]) return;
  restore(s, i);
  ui.focus = -1;
  ui.page = 0;
  ui.overlay = false;
}
function newSlice(change) {
  s.p = { ...s.p, ...change };
  ui.focus = -1;
  ui.page = 0;
  ui.tab = "chart";
  controls();
  renderRight(true);
}
function setWindow(l, h) {
  if (!Number.isInteger(l) || !Number.isInteger(h) || l < 0 || h < l || h >= active().t.length)
    throw Error("请选择有效的分析区间。");
  newSlice({ lo: l, hi: h });
}
async function send(q, manual = null) {
  q = q.trim();
  if (busy || loading) return;
  if (!q) {
    input.focus();
    toast("可输入问题，或选择一项示例分析。");
    return;
  }
  modal.close();
  navClose();
  $("#toast").hidden = true;
  const controller = new AbortController(),
    status = $("#running");
  busy = controller;
  ui.mobile = "talk";
  renderRight();
  input.value = "";
  autoSize(input);
  controls();
  if (!s.turns.length) {
    $("#messages").innerHTML = "";
    $("#conversation").classList.remove("opening");
  }
  status.hidden = false;
  const show = (label, trace) => {
    status.innerHTML = `<div class="query">${e(q)}</div><div class="running"><i></i>${e(label)} · ${trace.length} 步</div>`;
    scrollChat();
  };
  show("读取任务", []);
  let succeeded = false;
  try {
    const history = s.turns.slice(0, s.selected + 1);
    const t = await investigate({
      q,
      old: s.p,
      data: s.data,
      engine,
      manual,
      signal: controller.signal,
      thorough,
      history,
      show,
    });
    controller.signal.throwIfAborted();
    remember(s, t);
    succeeded = true;
    ui.tab = "chart";
    ui.page = 0;
    ui.focus = -1;
    ui.overlay = !!s.p.b && (s.p.tools.includes("pair") || s.p.tools.includes("model"));
    if (/(?:导出|生成|查看|打开|出一份).*报告/.test(q)) {
      ui.tab = "report";
      ui.mobile = "view";
    }
    activity = "";
  } catch (err) {
    activity = controller.signal.aborted ? "已停止分析，前一轮结果已保留。" : errorText(err);
    if (!input.value) {
      input.value = q;
      autoSize(input);
    }
  } finally {
    busy = null;
    status.hidden = true;
    render();
    if (!succeeded) {
      toast(activity);
      input.focus();
    } else if (s.turns.length) {
      const node = $("#turn" + s.selected),
        holder = $("#conversation");
      if (node.offsetHeight > holder.clientHeight)
        holder.scrollTop += node.getBoundingClientRect().top - holder.getBoundingClientRect().top - 16;
    }
  }
}
function manualRun(p, q, change) {
  if (!p.tools.length) p = { ...p, tools: ["stats", "outlier"] };
  return send(q, { p, change, previous: describe(active(), s.p).mean, limit: "", only: false });
}
function settings() {
  const local = !!companion();
  const engineRow = (id, name, note) =>
    `<button data-act="engine" data-id="${id}" class="choice ${engine === id ? "selected" : ""}"><div><b>${name}</b><p>${note}</p></div>${engine === id ? icon("check") : icon("go")}</button>`;
  pop(
    "模型与复核设置",
    engineRow(
      "local",
      "本地计算",
      "默认模式。按问题、上轮状态和数据范围安排工具，在浏览器内计算，不调用模型。",
    ) +
      engineRow(
        "native",
        "浏览器端语言模型",
        "使用设备上已就绪的 Prompt API 模型选择工具。无需密钥，未安装时不会自动下载。",
      ) +
      (local
        ? engineRow(
            "ollama",
            "本机 Ollama",
            "将问题、最近三轮问题及通道信息交给本机模型规划。计算和复核由受限工具完成。",
          )
        : '<div class="tip"><b>本机增强版</b><p>下载源码包后，在本机运行 <code>python serve.py</code>，按提示打开本地地址。可连接已安装的 Ollama 模型，并启用独立 Python 复算。</p><a target="_blank" rel="noopener" href="https://github.com/ChengPanTJU/SHMAgent-harness">项目与使用说明 ↗</a></div>') +
      "<h3>证据复核</h3><p>基础核验检查样本和引用。加强复核还会补查异常邻域或同步通道。" +
      (local ? "本机模式还会使用 Python 复算统计量。" : "") +
      "</p>" +
      btn("reviewMode", thorough ? "已启用加强复核" : "启用加强复核", "", "pill", "shield"),
  );
}
function help() {
  pop(
    "使用说明",
    `<div class="tip"><b>因为数据未脱敏，因此仅展示部分数据和功能</b><p>出于保密需要，公开案例均为模拟数据，不包含实测记录、研究后端或模型权重。请勿导入敏感文件。</p></div>
 <h3>可以这样试</h3><p>选择单日监测，点「定位异常变化」，再问「排除刚才那个峰值，只告诉我均值和样本量」。也可以在图上拖动选择区间，或在读数旁点复核。</p>
 <p>长期分析支持应变与温度对照、回归残差、前后差异和短期外推。事件分析支持调整事件区间、均方根和主频。每个时刻都能回到对应原始行。</p>
 <h3>导入与计算</h3><p>UTF-8 CSV，首列 time，其余为数值。支持多文件，每份不超过 2 MiB、12,000 行，合计不超过 12 个通道。时间标签唯一，数字时间按秒处理。对照通道按相同时间标签对齐。</p>
 <p>网页默认使用规则和本地统计工具，离线可用。语言模型是可选的计划生成器。问答、反馈和文件只在本页内存保留，刷新后清空。导出文件可能含导入的原始值，请妥善保管。</p>
 <p>自动筛查不用于判定结构安全。</p>
 <div class="line">${btn("cases", "试用示例", "", "pill accent")}${btn("settings", "连接模型", "", "pill")}<a target="_blank" rel="noopener noreferrer" href="https://github.com/ChengPanTJU/SHMAgent-harness">GitHub ↗</a></div>`,
  );
}
function rangeForm() {
  const d = active(),
    p = s.p,
    n = d.y.length;
  const field = (key, label, val) =>
    `<label>${label}<input type="number" id="${key}" min="1" max="${n}" value="${val + 1}"><small id="hint-${key}">${e(d.t[val])}</small></label>`;
  pop(
    "分析范围与参数",
    `<p>按记录序号选择，首条为 1。也可以拖动趋势图框选。</p>
 <div class="two">${field("from", "起始点", p.lo)}${field("until", "结束点", p.hi)}</div>
 <h3>事件分析区间</h3><div class="two">${field("eStart", "事件开始", p.zone[0])}${field("eEnd", "事件结束", p.zone[1])}</div>
 <label>异常筛查 · 四分位距倍数<input id="k" type="number" min=".5" step=".1" max="5" value="${p.k}"></label>
 ${s.data.length > 1 ? `<label>对照通道<select id="secondary">${options(s.data, p.b, p.a)}</select></label>` : ""}
 <div class="line">${btn("setRange", "应用并分析", "", "pill accent")}${btn("resetRange", "恢复全段", "", "pill")}</div>`,
  );
}
function casesDialog() {
  pop(
    "示例数据",
    Object.entries(cases)
      .map(
        ([id, item]) =>
          `<div class="case"><div><b>${item.title} · ${item.tag}</b><p>${item.description}</p></div>${btn("sample", "CSV", id, "link", "down")}${btn("loadcase", "体验", id, "pill accent")}</div>`,
      )
      .join("") + "<p>切换示例会新建对话。原有分析保留在最近对话中。</p>",
  );
}
function channels() {
  pop(
    "选择主通道",
    s.data
      .map(
        (d) =>
          `<button class="choice ${s.p.a === d.id ? "selected" : ""}" data-act="primary" data-id="${e(d.id)}"><div><b>${e(d.label)}</b><p>${e(d.file)} · ${d.y.length} 条</p></div>${icon("go")}</button>`,
      )
      .join("") + btn("cases", "换用其他样例", "", "pill"),
  );
}
function judge(i) {
  const d = active(),
    p = s.p;
  if (!Number.isInteger(i) || d.y[i] == null) {
    toast("缺失读数已保留，不参与计算。");
    return;
  }
  pop(
    "复核读数",
    `<h3>${e(d.label)} · ${e(d.t[i])}</h3><p>文件第 ${i + 2} 行，原始值 ${fmt(d.y[i], 6)}。选择后生成新一轮结果，原始输入保持不变。</p><div class="line">
 ${btn("exclude", "排除并重算", i, "pill accent")}${btn("normal", "标记正常并保留", i, "pill")}${btn("undoPoint", "恢复此点", i, "pill")}</div>`,
  );
}
function files() {
  const names = [...new Set(s.data.map((d) => d.file))];
  const current = latest(s);
  pop(
    "对话文件",
    `<div class="line">${btn("upload", "导入 CSV", "", "pill", "upload")}${btn("cases", "下载样例", "", "link")}</div>
 <h3>输入文件</h3>${names.map((f, i) => `<div class="case"><div><b>${e(f)}</b><p>${s.data.filter((d) => d.file === f).length} 个通道</p></div>${btn("dataCSV", "下载", i, "link")}${!s.data[0].synthetic ? btn("remove", "移除", i, "link") : ""}</div>`).join("")}
 <h3>分析产物</h3>${current ? "" : "<p>运行分析后，可下载图表、核对清单、报告与复算脚本。</p>"}
 ${s.turns
   .map(
     (t, i) =>
       `<details class="downloads" ${t === current ? "open" : ""}><summary>第 ${i + 1} 轮 · ${e(t.q.slice(0, 30))}</summary><div class="line">${["复核清单 CSV", "趋势图 SVG", "报告 HTML", "报告 Markdown", "统计复算 Python"].map((label, j) => btn("export", label, i + "-" + j, "pill", "down")).join("")}</div></details>`,
   )
   .reverse()
   .join("")}
 <p>每次导出使用对应轮次的通道和范围。文件可能包含本机导入的数据。刷新页面清空所有会话。</p>`,
  );
}
function saveOutput(key) {
  const [index, j] = key.split("-").map(Number),
    t = s.turns[index],
    id = String(index + 1).padStart(2, "0") + "-";
  const svg = () => graph(s.data, t.p);
  if (j === 0) download(id + "review.csv", reviewCSV(s, t), "text/csv;charset=utf-8");
  if (j === 1) download(id + "trend.svg", svg(), "image/svg+xml");
  if (j === 2) download(id + "report.html", reportHTML(s, t, svg()), "text/html;charset=utf-8");
  if (j === 3) download(id + "report.md", reportMD(s, t), "text/markdown;charset=utf-8");
  if (j === 4) download(id + "check.py", pythonSource(s, t));
}
function records() {
  const rows = sessions
    .flatMap((h) => h.turns.map((t, i) => ({ t, i, h })))
    .sort((a, b) => b.t.created - a.t.created);
  pop(
    "分析记录",
    `<input type="search" id="search" placeholder="搜索问题、通道或文件" aria-label="搜索记录"><div id="recordRows">${
      rows
        .map(({ t, i, h }) => {
          const d = series(h.data, t.p);
          return `<button data-act="replay" data-id="${h.id}-${i}" class="choice"><div><b>${e(t.q)}</b><p>${e(d.file)} · ${e(d.label)} · 第 ${i + 1} 轮</p></div>${icon("go")}</button>`;
        })
        .join("") || "<p>本次访问暂无分析。可先试用一个内置案例。</p>"
    }</div>`,
  );
}
function evaluation() {
  const turns = sessions.flatMap((h) => h.turns);
  const usage = turns.filter((t) => Number.isFinite(t.meta?.input) && Number.isFinite(t.meta?.output));
  const total = usage.reduce((n, t) => n + t.meta.input + t.meta.output, 0);
  pop(
    "评测中心",
    `<h3>本次访问</h3><div class="stats">
 <div><span>完成轮次</span><strong>${turns.length}</strong></div><div><span>平均耗时</span><strong>${turns.length ? Math.round(turns.reduce((n, t) => n + t.ms, 0) / turns.length) + " ms" : "—"}</strong></div>
 <div><span>已反馈</span><strong>${turns.filter((t) => t.feedback).length}</strong></div><div><span>Tokens</span><strong>${usage.length ? total : "—"}</strong></div></div><p>耗时包含工具和界面更新，Token 仅统计本地模型返回用量的 ${usage.length} 轮。切回规则 ${turns.filter((t) => t.modelError).length} 次。</p>
 <h3>合成案例自测</h3><p>实际运行本地工具，对照预设数据核对统计与交互状态。该结果不衡量模型效果或用户满意度。</p>
 <div class="line">${btn("bench", bench.length ? "重新测试" : "运行 12 项自测", "", "pill accent", "go")}${bench.length ? btn("saveBench", "导出结果", "", "link", "down") : ""}</div>
 <div id="benchResults">${bench.length ? `<h3>通过 ${bench.filter((t) => t.ok).length} / ${bench.length} 项</h3>` + bench.map((t) => `<div class="case"><div>${e(t.title)}</div><small>${t.ms} ms</small><span class="tag ${t.ok ? "ok" : "hot"}">${t.ok ? "通过" : "检查"}</span></div>`).join("") : ""}</div>`,
  );
}
async function action(a, id, b: HTMLButtonElement = null) {
  if (busy && a !== "send" && a !== "menu" && a !== "close") {
    toast("请先等待计算结束，或停止分析。");
    return;
  }
  if (loading && a !== "close") {
    toast("正在读取文件。");
    return;
  }
  const i = Number(id),
    p = s.p,
    d = active(),
    names = [...new Set<string>(s.data.map((k) => k.file))];
  const getSession = (n) => sessions.find((h) => h.id === n);
  if (a === "menu") {
    if (matchMedia("(max-width:1100px)").matches) document.body.classList.toggle("open");
    else document.body.classList.toggle("compact");
    return;
  }
  navClose();
  switch (a) {
    case "close":
      modal.close();
      break;
    case "new":
      changeSession(fresh(s.mode === "custom" ? "day" : s.mode));
      break;
    case "session":
      changeSession(getSession(i));
      break;
    case "mode":
    case "loadcase":
      changeSession(fresh(id));
      break;
    case "del":
      pop(
        "删除对话",
        `<p>删除「${e(getSession(i).title)}」及其在本页的分析记录与文件引用，无法撤销。</p>${btn("deleteNow", "确认删除", i, "pill accent")}`,
      );
      break;
    case "deleteNow": {
      sessions.splice(sessions.indexOf(getSession(i)), 1);
      changeSession(s.id === i ? sessions[0] || fresh() : s);
      break;
    }
    case "talk":
      ui.mobile = "talk";
      renderRight();
      scrollChat();
      break;
    case "view":
      ui.tab = id;
      ui.mobile = "view";
      renderRight(true);
      break;
    case "source":
      channels();
      break;
    case "cases":
      casesDialog();
      break;
    case "window":
      rangeForm();
      break;
    case "setRange": {
      const read = (id) => Number($<HTMLInputElement>("#" + id).value) - 1,
        lo = read("from"),
        hi = read("until"),
        zone = [read("eStart"), read("eEnd")],
        k = Number($<HTMLInputElement>("#k").value);
      if (
        ![lo, hi, ...zone].every((t) => Number.isInteger(t) && t >= 0 && t < d.y.length) ||
        hi < lo ||
        zone[1] < zone[0] ||
        k < 0.5 ||
        k > 5 ||
        !Number.isFinite(k)
      )
        throw Error("请核对起止位置及四分位距倍数。");
      const b = document.querySelector<HTMLSelectElement>("#secondary")?.value || "";
      const tools =
        s.mode === "event"
          ? ["event", "spectrum", "pair"]
          : s.mode === "week"
            ? ["stats", "pair", "model", "outlier"]
            : ["stats", "outlier", ...(b ? ["pair"] : [])];
      await manualRun({ ...p, lo, hi, zone, k, b, tools }, "按所选参数分析 " + d.label, "调整范围或复核条件");
      break;
    }
    case "resetRange":
      modal.close();
      setWindow(0, d.y.length - 1);
      break;
    case "start":
      await send(starters[s.mode][i][2]);
      break;
    case "send":
      if (busy) busy.abort();
      else await send(input.value);
      break;
    case "follow":
      await send(id);
      break;
    case "judge":
      judge(i);
      break;
    case "normal":
    case "exclude":
    case "undoPoint": {
      const drop = p.drop.filter((j) => j !== i),
        confirmed = p.confirmed.filter((j) => j !== i);
      const change = { normal: "标记正常", exclude: "排除", undoPoint: "恢复" }[a] + " " + d.t[i];
      if (a === "exclude") drop.push(i);
      if (a === "normal") confirmed.push(i);
      await manualRun({ ...p, drop, confirmed, tools: ["stats", "outlier"] }, change + " 并重新计算", change);
      break;
    }
    case "point":
      ui.focus = i;
      renderRight(true);
      break;
    case "overlay":
      ui.overlay = !ui.overlay;
      renderRight();
      break;
    case "primary": {
      modal.close();
      const next = s.data.find((x) => x.id === id);
      if (next) {
        newSlice(byChannel(p, next, s.data));
        toast("当前主通道为 " + next.label + "，下轮按此计算。");
      }
      break;
    }
    case "page":
      ui.page = i;
      ui.focus = -1;
      renderRight();
      break;
    case "missing":
    case "prevPoint": {
      const v = describe(d, p),
        list = a === "missing" ? v.missing : v.review;
      if (!list.length) {
        toast(a === "missing" ? "当前没有缺失读数。" : "当前没有待复核点。");
        break;
      }
      ui.focus = list[(list.indexOf(ui.focus) + 1) % list.length];
      renderRight();
      $("#right .active")?.scrollIntoView({ block: "nearest" });
      break;
    }
    case "restoreTurn":
    case "turnFiles": {
      selectTurn(i);
      ui.tab = "report";
      ui.mobile = "view";
      render(false);
      $("#right").scrollTop = 0;
      if (a === "turnFiles") files();
      break;
    }
    case "evidence": {
      const [n, row] = id.split("-").map(Number);
      selectTurn(n);
      ui.focus = row;
      ui.tab = "chart";
      ui.mobile = "view";
      render(false);
      $("#right").scrollTop = 0;
      break;
    }
    case "rerun": {
      const t = latest(s);
      if (t) await manualRun(t.p, t.q, "按历史参数重新计算");
      break;
    }
    case "settings":
      settings();
      break;
    case "help":
      help();
      break;
    case "reviewMode":
      thorough = !thorough;
      controls();
      if (modal.open) settings();
      else toast(thorough ? "已开启加强复核" : "已切换为基础核验");
      break;
    case "engine":
      if (id === "native") {
        let ready = false;
        try {
          ready =
            !!globalThis.LanguageModel && (await globalThis.LanguageModel.availability()) === "available";
        } catch {}
        if (!ready) {
          b.querySelector("p").textContent =
            "当前浏览器没有已就绪的端侧模型。可使用本地计算，或下载后运行本机增强版。";
          return;
        }
      }
      if (id === "ollama" && !companion()) return;
      engine = id;
      controls();
      modal.close();
      toast("已切换至" + engines[engine]);
      break;
    case "feedback":
      pop(
        "本轮反馈",
        `<p>反馈只写入本次会话与导出的报告。若要修改计算，请在数据视图复核读数或调整范围。</p><textarea id="comment" maxlength="320" placeholder="记录有用的结论或需要继续调查的地方">${e(s.turns[i].feedback || "")}</textarea><div class="line">${btn("saveNote", "保存反馈", i, "pill accent")}${btn("reviewData", "复核数据", i, "pill")}</div>`,
      );
      break;
    case "saveNote":
      s.turns[i].feedback = $<HTMLTextAreaElement>("#comment").value.trim();
      modal.close();
      render(false);
      break;
    case "reviewData":
      selectTurn(i);
      ui.tab = "chart";
      ui.mobile = "view";
      modal.close();
      render(false);
      break;
    case "records":
      records();
      break;
    case "replay": {
      const [h, j] = id.split("-").map(Number);
      changeSession(getSession(h));
      selectTurn(j);
      ui.tab = "report";
      ui.mobile = "view";
      render();
      $("#turn" + j).scrollIntoView({ block: "start" });
      break;
    }
    case "files":
      files();
      break;
    case "sample":
      download(cases[id].file, csv(example(id)), "text/csv;charset=utf-8");
      break;
    case "export":
      saveOutput(id);
      break;
    case "dataCSV":
      download(names[i], csv(s.data.filter((x) => x.file === names[i])), "text/csv;charset=utf-8");
      break;
    case "remove":
      pop(
        "移除输入文件",
        `<p>移除 ${e(names[i])} 将清空当前对话依赖这些数据的分析记录，不影响本机原文件。</p>${btn("removeNow", "确认移除", i, "pill accent")}`,
      );
      break;
    case "removeNow": {
      const kept = s.data.filter((x) => x.file !== names[i]);
      sessions.splice(sessions.indexOf(s), 1);
      changeSession(kept.length ? fresh("custom", kept) : fresh());
      break;
    }
    case "upload":
      modal.close();
      $("#upload").click();
      break;
    case "eval":
      evaluation();
      break;
    case "bench":
      b.disabled = true;
      b.textContent = "正在核验…";
      bench = await benchmark();
      if (modal.open && document.getElementById("benchResults")) evaluation();
      break;
    case "saveBench":
      download("SHMAgent-self-test.json", JSON.stringify(bench, null, 2), "application/json");
      break;
  }
}
document.addEventListener("click", (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>("button[data-act]");
  if (!button) return;
  action(button.dataset.act, button.dataset.id || "", button).catch((error) => {
    if (modal.open) {
      let status = $("#modalInner").querySelector(".warning");
      if (!status) {
        status = document.createElement("p");
        status.className = "warning";
        $("#modalInner").append(status);
      }
      status.textContent = errorText(error);
    } else toast(errorText(error));
  });
});
document.addEventListener("change", (ev) => {
  const o = ev.target as HTMLSelectElement;
  if (o.id === "primary") action("primary", o.value);
  if (o.id === "record") {
    selectTurn(+o.value);
    render(false);
  }
});
document.addEventListener("input", (ev) => {
  const field = ev.target as HTMLInputElement;
  const id = field.id;
  if (id === "question") autoSize(input);
  if (id === "search")
    for (const item of document.querySelectorAll<HTMLElement>("#recordRows .choice"))
      item.hidden = !item.textContent.toLowerCase().includes(field.value.toLowerCase());
  if (["from", "until", "eStart", "eEnd"].includes(id))
    $("#hint-" + id).textContent = active().t[+field.value - 1] || "超出范围";
});
input.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
    ev.preventDefault();
    if (!busy) send(input.value);
  }
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") navClose();
});
$("#upload").addEventListener("change", async (ev) => {
  const files = Array.from((ev.target as HTMLInputElement).files || []);
  (ev.target as HTMLInputElement).value = "";
  if (!files.length || busy || loading) return;
  loading = true;
  try {
    const next = [];
    for (const f of files) {
      if (f.size > 2097152) throw Error("单份文件不能超过 2 MiB。");
      if (next.some((d) => d.file === f.name)) throw Error("本次导入存在同名文件。");
      const part = parseCSV(
        new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer()),
        f.name,
        "csv" + ++seq,
      );
      next.push(...part);
      if (next.length > 12) throw Error("一次最多分析 12 个通道。");
    }
    const existing = s.mode === "custom" ? s.data.filter((a) => !next.some((d) => a.file === d.file)) : [];
    if (next.length + existing.length > 12) throw Error("合计最多 12 个通道，请先新建空白对话。");
    changeSession(fresh("custom", [...next, ...existing]));
    toast("已载入 " + files.length + " 份文件，主通道为 " + active().label + "。");
    input.focus();
  } catch (err) {
    pop(
      "文件未导入",
      '<p class="warning">' +
        e(errorText(err)) +
        "</p><p>请检查 UTF-8 编码和 time 列。原有数据已保留。</p>" +
        btn("upload", "重新选择", "", "pill accent"),
    );
  } finally {
    loading = false;
  }
});
$("#right").addEventListener("pointerdown", (ev) => {
  const plot = (ev.target as Element).closest("#plot");
  if (!plot || busy) return;
  drag = { plot, from: atPoint(plot, ev, s.p), x: ev.clientX };
  plot.setPointerCapture(ev.pointerId);
});
$("#right").addEventListener("pointermove", (ev) => {
  const plot = (ev.target as Element).closest("#plot");
  if (!plot) return;
  const j = atPoint(plot, ev, s.p),
    tip = $("#hover"),
    d = active(),
    r = plot.getBoundingClientRect();
  tip.hidden = false;
  tip.textContent =
    (drag ? d.t[drag.from] + " → " : "") +
    d.t[j] +
    "　" +
    (d.y[j] === null ? "缺失" : fmt(d.y[j], 4) + " " + d.unit);
  tip.style.left =
    Math.max(0, Math.min(r.width - tip.offsetWidth, ev.clientX - r.left - tip.offsetWidth / 2)) + "px";
});
$("#right").addEventListener("pointerout", (ev) => {
  if (
    !drag &&
    (ev.target as Element).closest("#plot") &&
    !(ev.relatedTarget as Element)?.closest?.("#plot") &&
    document.getElementById("hover")
  )
    $("#hover").hidden = true;
});
$("#right").addEventListener("pointercancel", () => (drag = null));
$("#right").addEventListener("pointerup", (ev) => {
  if (!drag) return;
  const { plot, from, x } = drag;
  drag = null;
  if (busy || !plot.isConnected) return;
  const j = atPoint(plot, ev, s.p);
  if (Math.abs(ev.clientX - x) > 8 && j !== from) setWindow(Math.min(j, from), Math.max(j, from));
  else {
    ui.focus = j;
    renderRight();
  }
});
render();
