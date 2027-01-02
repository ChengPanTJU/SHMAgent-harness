// Run directly in Node.js 24. No browser, model, server or package installation required.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { example, parseCSV } from "../frontend/src/harness/files.ts";
import { initial, planQuestion, describe, runTool, series } from "../frontend/src/analysis_chat.ts";
import { benchmark } from "../frontend/src/bench.ts";
import { investigate, promptFor, planJSON } from "../frontend/src/harness/turn.ts";
import { fresh, remember, restore, reviewCSV } from "../frontend/src/harness/history.ts";
import { reportHTML } from "../frontend/src/shared/markdown.ts";

const suite = await benchmark();
assert.equal(suite.length, 12);
assert.deepEqual(
  suite.filter((t) => !t.ok),
  [],
);
for (const mode of ["day", "week", "event"]) {
  const ds = example(mode),
    name = ds[0].file;
  const loaded = parseCSV(readFileSync(new URL("../examples/" + name, import.meta.url), "utf8"), name);
  assert.equal(loaded.length, ds.length);
  loaded.forEach((d, i) => {
    assert.deepEqual(d.t, ds[i].t);
    assert.deepEqual(d.y, ds[i].y);
    assert.ok(Math.abs(d.hz - ds[i].hz) < 1e-7);
  });
}

const week = example("week");
for (const [q, label] of [
  ["温度能否解释应变趋势？查看回归残差。", "应变 A"],
  ["温度对应变 B 的影响", "应变 B"],
]) {
  const { p } = planQuestion(q, week, initial(week, "week"));
  assert.equal(series(week, p).label, label);
  assert.equal(p.b, "week-温度");
  assert.ok(p.tools.includes("model"));
}
const event = example("event");
const eventRange = planQuestion("查看 4s 到 6s 的振动响应", event, initial(event, "event"));
assert.deepEqual(eventRange.p.zone, [200, 300]);
const day = fresh();
const ask = (q, signal = new AbortController().signal) =>
  investigate({
    data: day.data,
    q,
    old: day.p,
    history: day.turns,
    thorough: true,
    engine: "local",
    signal,
    show: () => {},
  });
await assert.rejects(ask("今天是什么天气"), /计算工具/);
await assert.rejects(ask("结构是否安全"), /无法判定/);
await assert.rejects(ask("检查异常", AbortSignal.abort()), { name: "AbortError" });
remember(day, await ask("找出异常"));
remember(day, await ask("排除上轮峰值，再计算均值"));
assert.match(reviewCSV(day, day.turns[1]), /15:00,7.15,excluded/);
assert.match(reviewCSV(day, day.turns[0]), /15:00,7.15,review/);
restore(day, 0);
assert.equal(describe(day.data[0], day.p).n, 23);
const next = await ask("未来 5 个点的预测");
assert.equal(next.p.steps, 5);
assert.match(next.parts[0].detail, /平均绝对误差/);
const alarm = await ask("计算均值 <script>alert(0)</script>");
assert.doesNotMatch(reportHTML(day, alarm, ""), /<script>/i);
assert.doesNotMatch(promptFor("平均值", day.data, day.p, day.turns), /7\.15|synthetic\.csv/);
assert.throws(() => planJSON('{"tools":["invalid"]}'));
assert.equal(planJSON('{"tools":["stats"],"action":"unknown"}').action, "keep");
const ab = parseCSV("time,A,B\n1,5,7\n2,4,8\n3,6,7", "data.csv");
const state = initial(ab);
const onB = planQuestion("B 的均值", ab, state).p;
assert.equal(planQuestion("average", ab, onB).p.a, ab[1].id);
for (const bad of ["time,x\n1,3\n1,4", "time,a,A\n1,2,3", "time,value\n1,=SUM(1)", "time,value\n2,1\n1,2"])
  assert.throws(() => parseCSV(bad, "bad.csv"));
const missing = parseCSV("time,y\n1,NA\n2,", "empty.csv");
const p = initial(missing);
assert.equal(runTool("stats", missing, p, describe(missing[0], p)).ok, false);
console.log(
  "12/12 scenarios passed. CSV round trips, follow-ups, signal processing, validation and data boundaries passed.",
);
