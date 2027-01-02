import { seconds } from "./harness/files.ts";
export const labels = {
  quality: "质量检查",
  outlier: "异常筛查",
  stats: "统计汇总",
  trend: "趋势分析",
  pair: "通道对照",
  model: "环境回归",
  event: "事件响应",
  spectrum: "频谱估计",
  forecast: "短期外推",
  compare: "时段对比",
};
export const fmt = (x: number, d = 3) =>
  !Number.isFinite(x)
    ? "—"
    : Math.abs(x) > 0 && (Math.abs(x) < 10 ** -d || Math.abs(x) >= 1e7)
      ? x.toExponential(2)
      : String(+x.toFixed(d));
const sum = (a) => a.reduce((v, x) => v + x, 0);
export const avg = (a) => (a.length ? sum(a) / a.length : NaN);
export const rms = (a) => Math.sqrt(avg(a.map((x) => x * x)));
export function quantile(a, p) {
  const k = (a.length - 1) * p,
    i = Math.floor(k);
  return a[i] + (a[Math.ceil(k)] - a[i]) * (k - i);
}
export function lineFit(x, y) {
  const mx = avg(x),
    my = avg(y);
  const sxx = sum(x.map((t) => (t - mx) ** 2)),
    syy = sum(y.map((t) => (t - my) ** 2)),
    xy = sum(x.map((t, i) => (t - mx) * (y[i] - my)));
  const slope = sxx > 0 ? xy / sxx : NaN;
  return {
    slope,
    intercept: my - slope * mx,
    r: sxx * syy > 0 ? Math.max(-1, Math.min(1, xy / Math.sqrt(sxx * syy))) : NaN,
  };
}
export function initial(data, mode = "day") {
  const a = data[0],
    n = a.y.length;
  return {
    a: a.id,
    b: (data.find((d) => d.label === "温度") || data[1])?.id || "",
    lo: 0,
    hi: n - 1,
    drop: [],
    confirmed: [],
    k: 1.5,
    mode,
    tools: [],
    zone: [Math.floor(n / 3), Math.max(0, Math.ceil((n * 2) / 3) - 1)],
    steps: 3,
  };
}
export function series(data, p) {
  return data.find((d) => d.id === p.a);
}
export function rowsFor(p) {
  return Array.from({ length: p.hi - p.lo + 1 }, (_, i) => i + p.lo);
}
export function describe(d, p) {
  const rows = rowsFor(p),
    excluded = new Set(p.drop),
    missing = [],
    ix = [];
  for (const i of rows)
    if (d.y[i] == null) missing.push(i);
    else if (!excluded.has(i)) ix.push(i);
  const y = ix.map((i) => d.y[i]),
    a = y.slice().sort((a, b) => a - b),
    n = y.length;
  const q1 = n ? quantile(a, 0.25) : NaN,
    q3 = n ? quantile(a, 0.75) : NaN;
  const low = q1 - p.k * (q3 - q1),
    high = q3 + p.k * (q3 - q1);
  const flagged = n >= 4 ? ix.filter((i) => d.y[i] < low || d.y[i] > high) : [];
  const review = flagged.filter((i) => !p.confirmed.includes(i));
  const top = n ? ix[y.indexOf(a[n - 1])] : -1,
    bottom = n ? ix[y.indexOf(a[0])] : -1;
  const mean = avg(y),
    sd = Math.sqrt(avg(y.map((t) => (t - mean) ** 2)));
  return {
    rows,
    missing,
    ix,
    y,
    n,
    low,
    high,
    flagged,
    review,
    top,
    bottom,
    mean,
    sd,
    mid: n ? quantile(a, 0.5) : NaN,
    min: a[0],
    max: a[n - 1],
    excluded: rows.length - missing.length - n,
  };
}
export function byChannel(p, a, data) {
  if (p.a === a.id) return { ...p };
  const q = initial([a, ...data.filter((d) => d.id !== a.id)], p.mode);
  q.b = p.a;
  q.k = p.k;
  if (series(data, p).t.join("|") === a.t.join("|")) {
    q.lo = p.lo;
    q.hi = p.hi;
    q.zone = p.zone;
  }
  return q;
}
export function planQuestion(query, data, old, model = null) {
  let p = { ...old, drop: old.drop.slice(), confirmed: old.confirmed.slice() },
    request = query.trim().replaceAll("：", ":"),
    q = request.toLowerCase(),
    tools = [];
  const add = (k) => {
    if (k in labels && !tools.includes(k)) tools.push(k);
  };
  let change = "",
    limit = "",
    only = /只(告诉|看|给|输出|返回|需要)|仅(输出|返回)|only/.test(q);
  const realModel = model?.tools?.length > 0;
  const simplify = (s) => s.toLowerCase().replace(/\s+/g, "");
  const position = (d) => {
    const key = simplify(d.label);
    if (/^[a-z0-9]+$/.test(key)) return q.search(new RegExp("(?<![a-z0-9])" + key + "(?![a-z0-9])"));
    return simplify(q).indexOf(key);
  };
  const matches = data
    .map((d) => ({ d, pos: position(d) }))
    .filter((x) => x.pos >= 0)
    .sort((a, b) => a.pos - b.pos);
  const environmental =
    /温度影响|温度变化|控制温度|温度.*解释|温度.*影响|环境|回归|残差|温度校正|regress/.test(q);
  const temperature =
    environmental && data.find((d) => d.label === "温度" || /^temp(erature)?$/i.test(d.label));
  const response =
    temperature &&
    data.length > 1 &&
    (matches.find((m) => m.d !== temperature)?.d ||
      (series(data, old) !== temperature ? series(data, old) : data.find((d) => d !== temperature)));
  const found =
    response ||
    data.find((d) => q.includes(d.file.toLowerCase()) && matches.some((c) => c.d === d)) ||
    data.find((d) => q.includes(d.file.toLowerCase())) ||
    matches[0]?.d;
  const modelD = data[model?.primary];
  if (found || modelD) p = byChannel(p, found || modelD, data);
  const d = series(data, p);
  const other = temperature || matches.find((x) => x.d.id !== p.a)?.d || data[model?.secondary];
  if (other && other.id !== p.a) p.b = other.id;
  const before = describe(d, p);
  if (/全部时段|全天|全时段|整个时段|全部时间|全范围|all time/.test(q)) {
    p.lo = 0;
    p.hi = d.y.length - 1;
    change = "恢复完整时段";
  }
  if (/上午|下午|中午以[前后]/.test(q) && d.t.every((s) => /^\d\d:\d\d$/.test(s))) {
    const noon = d.t.findIndex((x) => x >= "12:00");
    if (/上午|中午以前/.test(q) && noon !== 0) {
      p.lo = 0;
      p.hi = noon < 0 ? d.y.length - 1 : noon - 1;
      change = "选择上午";
    } else if (noon >= 0 && /下午|中午以后/.test(q)) {
      p.lo = noon;
      p.hi = d.y.length - 1;
      change = "选择下午";
    } else limit = "当前文件不含该时段的读数。";
  }
  const times = [
    ...request.matchAll(/(?:[dD]\d+ +)?\b\d{1,2}:\d\d(?::\d\d)?|\d+(?:\.\d+)?\s*[s秒](?![a-z])/g),
  ].map((m) => m[0]);
  let range = times.slice(0, 2);
  if (!range.length && model?.start != null && model?.end != null && model.start !== "" && model.end !== "")
    range = [model.start, model.end];
  const index = (t) =>
    d.t.findIndex(
      (x) =>
        x.toLowerCase() === t.toLowerCase() ||
        seconds(x) ===
          seconds(
            t
              .replace(/ *秒| *s$/, "s")
              .toUpperCase()
              .replace(/S$/, "s"),
          ),
    );
  if (range.length === 2) {
    const [l, h] = range.map(index);
    if (l < 0 || h < l) limit = "时间段未匹配到连续记录。请在右侧图表下选择起止时间。";
    else if (/事件|振动|冲击|event/.test(q)) {
      p.zone = [l, h];
      change = "更新事件时段";
    } else {
      p.lo = l;
      p.hi = h;
      change = "更新分析区间";
    }
  }
  const factor = q.match(/(\d+(?:\.\d+)?)\s*(?:倍|×|iqr)/);
  if (factor && /四分位|iqr|阈值|界限|倍/.test(q)) {
    if (+factor[1] >= 0.5 && +factor[1] <= 5) {
      p.k = +factor[1];
      change = "调整筛查倍数";
      add("outlier");
    } else limit = "四分位距倍数请设为 0.5 至 5。";
  }
  const act = model?.action || "";
  const restore = /恢复|撤销|还原|保留所有|不再(排除|剔除)|重置|restore|undo/.test(q) || act === "reset";
  const drop = /剔除|去掉|去除|忽略|排除|丢弃|删掉|除去|移除|不计入|不算|without|remove|exclude/.test(q);
  const cur = describe(d, p);
  if (restore) {
    p.drop = [];
    p.confirmed = [];
    change = "恢复原始读数";
  } else if (drop || /^exclude/.test(act)) {
    let chosen = [];
    if (times.length === 1) chosen = [index(times[0])];
    else if (/最低|最小|谷值|minimum/.test(q)) chosen = [cur.bottom];
    else if (/峰值|尖峰|最高|最高点|最大|peak|max/.test(q) || act === "exclude_peak") chosen = [cur.top];
    else if (/异常|待复核|离群|outlier/.test(q) || act === "exclude_flags") chosen = cur.review;
    else limit = "请指定排除峰值、最小值、待复核点或确切时间。";
    if (chosen.some((x) => !cur.ix.includes(x))) limit = "排除目标不在当前有效范围内。";
    if (!limit && chosen.length) {
      p.drop = [...new Set([...p.drop, ...chosen])];
      p.confirmed = p.confirmed.filter((i) => !chosen.includes(i));
      change =
        "排除 " +
        chosen
          .slice(0, 3)
          .map((i) => d.t[i])
          .join("、") +
        (chosen.length > 3 ? " 等 " + chosen.length + " 点" : "");
    } else if (!limit) change = "没有待排除的读数";
  }
  if (/事件|冲击|振动|event|响应|rms|均方根/.test(q)) add("event");
  if (/频谱|主频|fft|赫兹|frequency/.test(q)) add("spectrum");
  if (/预测|外推|未来|预报|forecast/.test(q)) {
    const n = q.match(/(?:预测|未来|外推|接下来|后)\s*(\d+)\s*(?:点|个|步|期)/);
    p.steps = Math.min(12, Math.max(1, Number(n?.[1] || 3)));
    add("forecast");
  }
  if (environmental) add("model");
  if (/相关|联动|同步|对照|多通道|测点对比|比较通道|correlat/.test(q) || matches.length >= 2) add("pair");
  if (/前后|分段|前半|后半|对比两段|两段/.test(q) && !tools.includes("event")) add("compare");
  if (/缺[失测口]|质量|完整|空值|缺口|连续性|missing|quality/.test(q)) add("quality");
  if (/异常|离群|复核|超限|筛查|变化原因|依据|突增|突变|尖峰|outlier|anomaly/.test(q) && !drop)
    add("outlier");
  if (/趋势|走势|画图|绘[制图]|图表|斜率|trend|plot/.test(q)) add("trend");
  if (
    /均值|平均|中位|标准差|方差|样本|峰值|极值|最[大小高低]|统计|多少|有效|均数|mean|median|average|peak|count|summary/.test(
      q,
    ) ||
    change ||
    drop
  )
    add("stats");
  if (
    /长期分析|全面分析|完整分析|综合分析|总体情况|整体分析|检查这|分析这|生成报告|综合报告|分析报告|出报告|汇总/.test(
      q,
    )
  ) {
    for (const k of p.mode === "event"
      ? ["quality", "event", "spectrum", "pair"]
      : p.mode === "week"
        ? ["quality", "trend", "pair", "model", "compare"]
        : ["quality", "stats", "outlier", "trend"])
      add(k);
  }
  if (realModel) for (const k of model.tools) add(k);
  if (only && /均值|平均|mean/.test(q) && /样本量|样本数|count/.test(q)) tools = ["stats"];
  if (
    !tools.length &&
    p.tools.length &&
    /继续|再算|复算|重算|再来|上次|上轮|刚才|上一步|换成|切换|为什么|解释|证据|依据|上一|这一|怎么看|详细/.test(
      q,
    )
  )
    p.tools.forEach(add);
  if (!tools.length && (matches.length || /分析|看看|检查|诊断|总结|变化|解读/.test(q)))
    ["stats", "outlier", "trend"].forEach(add);
  if (/安全[吗么]|[会能]否通行|是否安全|是否损坏|安全性|结构损伤|一定是|断定/.test(q))
    limit = "样例无法判定结构安全或损伤原因。可以先核对峰值、缺失和同步测点。";
  if (!tools.length && !limit)
    limit =
      "这个要求还没有对应的计算工具。可以指定数据通道、时间区间，询问均值、异常、相关性、主频或前后变化。";
  if (!limit && before.n !== describe(d, p).n && p.drop.length && !describe(d, p).n)
    limit = "排除后没有有效读数，请保留至少一个样本。";
  p.tools = tools;
  return { p, change, limit, only, previous: before.mean };
}
export function splitEvent(p, y, ix) {
  const [a, b] = p.zone;
  return [ix.filter((i) => i < a), ix.filter((i) => i >= a && i <= b), ix.filter((i) => i > b)].map((v) => ({
    indices: v,
    rms: rms(v.map((i) => y[i])),
    n: v.length,
  }));
}
export function spectrum(x, hz) {
  // Hann window, non-overlapping frequency bins; cap the input to keep the UI responsive.
  const n = x.length,
    m = avg(x),
    v = x.map((a, i) => (a - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
  let power = 0,
    k = 0;
  for (let f = 1; f <= Math.floor(n / 2); f++) {
    const a = (2 * Math.PI * f) / n,
      c = Math.cos(a),
      s = Math.sin(a);
    let re = 0,
      im = 0,
      cs = 1,
      sn = 0;
    for (const t of v) {
      re += t * cs;
      im += t * sn;
      const tmp = c * cs - s * sn;
      sn = s * cs + c * sn;
      cs = tmp;
    }
    const q = re * re + im * im;
    if (q > power) {
      power = q;
      k = f;
    }
  }
  return { hz: (hz * k) / n, power, df: hz / n };
}

// Every displayed result carries a bounded set of original observation indices.
export function runTool(k, data, p, s) {
  const a = series(data, p),
    b = data.find((d) => d.id === p.b);
  const { ix, y, rows, n, missing, mean, review, flagged } = s,
    t = a.t;
  const make = (headline, detail, marks = [], ok = true) => ({
    k,
    headline,
    detail,
    marks: [...new Set(marks)].filter((i) => i >= p.lo && i <= p.hi).slice(0, 18),
    ok,
  });
  const skip = (msg) => make("需要补充条件", msg, [], false);
  const f = fmt,
    show = (i) => t[i] + " 的 " + f(a.y[i]);
  if (k === "quality") {
    let longest = 0,
      count = 0;
    for (const i of rows) {
      count = a.y[i] === null ? count + 1 : 0;
      longest = Math.max(longest, count);
    }
    return make(
      `完整率 ${f(100 * (1 - missing.length / rows.length), 1)}% · 缺失 ${missing.length} 条`,
      (missing.length
        ? "缺失位置 " +
          missing
            .slice(0, 4)
            .map((i) => t[i])
            .join("、") +
          (missing.length > 4 ? " 等" : "") +
          "，最长连续缺失 " +
          longest +
          " 条。"
        : "本段没有空读数。") + `共 ${rows.length} 条，已排除 ${s.excluded} 条。缺失位置保留，不插值。`,
      missing,
    );
  }
  if (!n) return skip("选中范围没有有效读数。请扩大时段或恢复原始数据。");
  if (k === "stats")
    return make(
      `均值 ${f(mean)} · 有效样本 ${n} 条`,
      `中位数 ${f(s.mid)}，总体标准差 ${f(s.sd)}。最高为 ${show(s.top)}，最低为 ${show(s.bottom)}。`,
      [s.top, s.bottom],
    );
  if (k === "outlier") {
    if (n < 4) return skip("有效读数少于 4 条，无法使用四分位距筛查。");
    return make(
      review.length
        ? review.length === 1
          ? show(review[0]) + " 需要复核"
          : review.length + " 条读数需要复核"
        : "当前没有待复核点",
      `按 ${p.k} 倍四分位距，参考区间为 [${f(s.low, 4)}, ${f(s.high, 4)}]。${flagged.length} 条超出，其中 ${flagged.length - review.length} 条已标记正常。` +
        (review.length ? "建议对照相邻读数及同步测点。" : ""),
      review,
    );
  }
  if (k === "trend") {
    if (n < 2) return skip("至少需要 2 个有效读数。");
    const r = lineFit(ix, y),
      delta = y.at(-1) - y[0];
    return make(
      `首末差 ${f(delta)} · 每采样步斜率 ${f(r.slope, 5)}`,
      `${t[ix[0]]} 为 ${f(y[0])}，${t[ix.at(-1)]} 为 ${f(y.at(-1))}。按原始行序号拟合直线，保留时间缺口。`,
      [ix[0], ix.at(-1)],
    );
  }
  if (k === "compare") {
    const mid = (p.hi + p.lo) / 2,
      first = ix.filter((i) => i <= mid),
      second = ix.filter((i) => i > mid);
    if (!first.length || !second.length) return skip("前后半段都需要有效样本。");
    const m1 = avg(first.map((i) => a.y[i])),
      m2 = avg(second.map((i) => a.y[i]));
    return make(
      `后半段均值${m2 > m1 ? "增加" : m2 < m1 ? "减少" : "变化"} ${f(Math.abs(m2 - m1))}`,
      `以 ${t[Math.floor(mid)]} 为前段末点。前段均值 ${f(m1)}（${first.length} 条），后段 ${f(m2)}（${second.length} 条）。`,
      [first.at(-1), second[0]],
    );
  }
  if (k === "pair" || k === "model") {
    if (!b || a === b) return skip("需要另一个通道。选择「长期分析」示例或导入具有相同时间标签的两列数据。");
    const map = new Map<string, number>(b.t.map((tag, i) => [tag, b.y[i]]));
    const aligned = ix.filter((i) => Number.isFinite(map.get(t[i]))),
      x = aligned.map((i) => map.get(t[i])),
      v = aligned.map((i) => a.y[i]);
    if (x.length < 3) return skip("主通道和对照通道需要至少 3 个时间标签完全一致的有效样本。");
    const fit = lineFit(x, v);
    if (!Number.isFinite(fit.r)) return skip("存在常数序列，无法计算相关系数。");
    if (k === "pair") {
      const strongest = aligned[v.indexOf(Math.max(...v))];
      return make(
        `${a.label} 与 ${b.label} 的相关系数为 ${f(fit.r)}`,
        `按相同时间标签对齐 ${x.length} 对有效读数。主通道峰值时，${b.label} 为 ${f(map.get(t[strongest]))}。同步变化不能单独确定原因。`,
        [strongest],
      );
    }
    const res = x.map((z, i) => v[i] - fit.intercept - fit.slope * z);
    const min = Math.max(3, Math.floor(res.length * 0.15));
    let best = 0,
      cum = 0,
      change = 0;
    for (let i = 1; i <= res.length - min; i++) {
      cum += res[i - 1];
      if (i >= min && Math.abs(cum) > Math.abs(best)) {
        best = cum;
        change = i;
      }
    }
    const delta = change ? avg(res.slice(change)) - avg(res.slice(0, change)) : 0;
    const strong = change && Math.abs(delta) > Math.max(1e-8, 0.5 * rms(res));
    return make(
      `以${b.label}解释${a.label}，R² = ${f(fit.r ** 2)}`,
      `线性拟合斜率 ${f(fit.slope)}，截距 ${f(fit.intercept)}。` +
        (strong
          ? `残差累积偏差在 ${t[aligned[change]]} 附近最大，前后均值相差 ${f(delta)}，建议核对该时段。`
          : "没有发现明显残差分段。") +
        "结果用于探索性筛查。",
      strong ? [aligned[change - 1], aligned[change]] : [],
    );
  }
  if (k === "event") {
    const [l, r] = p.zone;
    const v = splitEvent(p, a.y, ix);
    if (v.some((x) => !x.n))
      return skip("事件前、中、后都需要有效观测，请在图表设置中调整事件区间或恢复全时段。");
    const ratio = v[0].rms > 1e-12 ? v[1].rms / v[0].rms : NaN;
    const peak = v[1].indices.reduce((i, j) => (Math.abs(a.y[j]) > Math.abs(a.y[i]) ? j : i));
    return make(
      `事件段 RMS ${f(v[1].rms)}` + (Number.isFinite(ratio) ? `，为事前的 ${f(ratio, 2)} 倍` : ""),
      `事件区间 ${t[l]} 至 ${t[r]}。前、中、后三段均方根依次为 ${v.map((i) => f(i.rms)).join(" / ")}，样本数 ${v.map((i) => i.n).join(" / ")}。段内绝对峰值对应 ${show(peak)}。`,
      [l, peak, r],
    );
  }
  if (k === "spectrum") {
    if (!a.hz || !Number.isFinite(a.hz)) return skip("需等间隔采样。请用递增的秒数或标准时间作为时间列。");
    if (n !== rows.length || n < 12)
      return skip("频谱要求选区内至少 12 个连续有效读数。可缩短范围以避开缺失，或恢复排除项。");
    if (s.sd < 1e-12) return skip("常数通道没有可分辨的主频。");
    const samples = y.slice(0, 2048),
      spec = spectrum(samples, a.hz);
    return make(
      `主频 ${f(spec.hz, 4)} Hz`,
      `取选区前 ${samples.length} 点，采样率 ${f(a.hz, 5)} Hz。去均值、加 Hann 窗后计算离散傅里叶谱，频率间隔 ${f(spec.df, 4)} Hz。`,
      [ix[0], ix[samples.length - 1]],
    );
  }
  if (k === "forecast") {
    if (n < 8) return skip("有效样本少于 8 个，无法保留回测区间。");
    const size = Math.max(2, Math.min(12, Math.floor(n * 0.2))),
      seg = ix.slice(-size);
    const fit = lineFit(ix.slice(0, -size), y.slice(0, -size)),
      all = lineFit(ix, y);
    const err = avg(seg.map((i) => Math.abs(a.y[i] - fit.intercept - i * fit.slope)));
    const pred = Array.from({ length: p.steps }, (_, j) => f(all.intercept + all.slope * (p.hi + j + 1)));
    return make(
      `后 ${p.steps} 步线性外推 · ${pred.join(" / ")}`,
      `留出末尾 ${size} 个有效点回测，平均绝对误差 ${f(err)}。外推按采样步计算，不作为预警。`,
      seg,
    );
  }
  throw new Error("未识别的分析步骤");
}
export function audit(s, plan, d) {
  const selected = new Set(s.ix);
  if (
    s.n !== s.y.length ||
    s.n + s.excluded + s.missing.length !== s.rows.length ||
    plan.drop.some((i) => selected.has(i))
  )
    throw Error("样本核对未通过，本轮停止。");
  if (
    s.n &&
    (!Number.isFinite(s.mean) ||
      s.mean > s.max + 1e-8 * Math.max(1, Math.abs(s.max)) ||
      s.mean < s.min - 1e-8 * Math.max(1, Math.abs(s.min)))
  )
    throw Error("均值复核未通过。");
  if (s.flagged.some((i) => !selected.has(i) || (d.y[i] >= s.low && d.y[i] <= s.high)))
    throw Error("异常点复核未通过。");
  return `${s.rows.length} 条原始记录 = ${s.n} 条有效 + ${s.missing.length} 条缺失 + ${s.excluded} 条排除`;
}
