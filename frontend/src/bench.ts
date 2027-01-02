import { example, parseCSV } from "./harness/files.ts";
import { investigate } from "./harness/turn.ts";
import { initial, describe, series } from "./analysis_chat.ts";

export async function benchmark() {
  const results = [];
  for (const [title, mode, questions, check] of [
    [
      "缺失定位",
      "day",
      ["检查缺失"],
      (t, s) => s.missing.length === 1 && s.missing[0] === 6 && t.parts[0].detail.includes("06:00"),
    ],
    [
      "异常点识别",
      "day",
      ["分析异常"],
      (t, s) => s.review.length === 1 && s.review[0] === 15 && t.parts[1].k === "context",
    ],
    [
      "剔除上轮峰值",
      "day",
      ["找出异常", "请排除刚才那个峰值，重新计算剩余有效读数的平均值，只告诉我均值和样本量。"],
      (t, s) => s.n === 22 && Math.abs(s.mean - 1.35772727) < 1e-6 && t.answer.includes("1.358"),
    ],
    ["恢复原始数据", "day", ["排除峰值", "恢复全部"], (t, s) => s.n === 23 && s.max === 7.15],
    [
      "时间区间过滤",
      "day",
      ["对 08:00 到 12:00 求均值"],
      (t, s) => s.n === 5 && Math.abs(s.mean - 1.5) < 1e-8,
    ],
    [
      "温度相关性",
      "week",
      ["分析温度与应变 A 的相关性"],
      (t) => t.parts.some((x) => x.k === "pair" && x.detail.includes("166 对")),
    ],
    [
      "残差分段",
      "week",
      ["长期分析，检查数据质量、趋势和温度影响。"],
      (t) =>
        t.p.a === "week-应变 A" &&
        t.p.b === "week-温度" &&
        t.parts.find((r) => r.k === "model").detail.includes("D5 10:00"),
    ],
    ["振动主频", "event", ["计算主频"], (t) => t.parts[0].headline.includes("3.5 Hz")],
    ["事件区间", "event", ["检查事件响应"], (t) => t.parts[0].detail.includes("200 / 200 / 200")],
    ["不连续序列保护", "day", ["主频"], (t) => !t.parts[0].ok],
    ["双列自定义输入", "custom", ["均值"], (t, s) => s.mean === 4.5],
    ["常数对照保护", "custom", ["相关性"], (t) => !t.parts[0].ok],
  ] as const) {
    let ok = false,
      ms = performance.now();
    try {
      const data =
        mode === "custom" ? parseCSV("time,A,B\n1,3,0\n2,4,0\n3,5,0\n4,6,0", "bench.csv") : example(mode);
      let old = initial(data, mode),
        history = [],
        t;
      for (const q of questions) {
        t = await investigate({
          data,
          q,
          old,
          history,
          thorough: true,
          engine: "local",
          signal: new AbortController().signal,
          show: () => {},
        });
        old = t.p;
        history.push(t);
      }
      ok = check(t, describe(series(data, old), old));
    } catch {
      ok = false;
    }
    results.push({ title, ok, ms: Math.round(performance.now() - ms) });
  }
  return results;
}
