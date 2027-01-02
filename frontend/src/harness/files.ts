// The published datasets are generated here. No site, equipment or project identifiers.
export type Series = {
  id: string;
  file: string;
  label: string;
  unit: string;
  t: string[];
  y: (number | null)[];
  hz: number;
  synthetic: boolean;
};
const round = (n: number) => Math.round(n * 10000) / 10000;
const pad = (i: number) => String(i).padStart(2, "0");
export const cases = {
  day: { title: "单日监测", file: "synthetic.csv", tag: "24 小时", description: "缺失读数与单次突增" },
  week: { title: "长期分析", file: "week.csv", tag: "7 天", description: "多测点变化与温度影响" },
  event: { title: "事件分析", file: "event.csv", tag: "12 秒", description: "双通道振动与频率变化" },
};
export function example(k = "day"): Series[] {
  const file = cases[k].file;
  const make = (label, unit, t, y, hz = 0) => ({
    id: k + "-" + label,
    file,
    label,
    unit,
    t,
    y,
    hz,
    synthetic: true,
  });
  if (k === "day") {
    const values = [
      1.23,
      1.27,
      1.21,
      1.13,
      1.14,
      1.2,
      null,
      1.31,
      1.38,
      1.49,
      1.52,
      1.56,
      1.55,
      1.54,
      1.61,
      7.15,
      1.48,
      1.45,
      1.41,
      1.35,
      1.3,
      1.28,
      1.25,
      1.21,
    ];
    return [
      make(
        "位移 A",
        "mm",
        values.map((_, i) => pad(i) + ":00"),
        values,
        1 / 3600,
      ),
    ];
  }
  if (k === "week") {
    const ix = Array.from({ length: 168 }, (_, i) => i),
      t = ix.map((i) => "D" + (1 + Math.floor(i / 24)) + " " + pad(i % 24) + ":00");
    const temp = ix.map((i) => round(20 + 5.2 * Math.sin(((i - 8) * Math.PI) / 12) + 1.3 * Math.cos(i / 17)));
    const strain = ix.map((i) =>
      i === 57 || i === 58
        ? null
        : round(51 + temp[i] * 2.25 + 0.72 * Math.cos(i * 1.7) + (i >= 106 ? 9 : 0)),
    );
    const b = ix.map((i) => round(42 + temp[i] * 1.84 + 0.58 * Math.cos(i * 1.4)));
    return [
      make("应变 A", "με", t, strain, 1 / 3600),
      make("应变 B", "με", t, b, 1 / 3600),
      make("温度", "°C", t, temp, 1 / 3600),
    ];
  }
  const ix = Array.from({ length: 600 }, (_, i) => i),
    t = ix.map((i) => (i / 50).toFixed(2) + "s");
  const synth = (delay: number, amp: number) =>
    ix.map((i) => {
      const s = i / 50 - delay,
        pulse = Math.exp(-Math.pow((s - 6) / 1.15, 2));
      return round(
        amp *
          (0.02 * Math.sin(2 * Math.PI * 1.1 * s) +
            pulse * (Math.sin(2 * Math.PI * 3.5 * s) + 0.19 * Math.cos(2 * Math.PI * 8 * s))) +
          0.006 * Math.cos(i * 35),
      );
    });
  return [
    make("加速度 A", "m/s²", t, synth(0, 0.82), 50),
    make("加速度 B", "m/s²", t, synth(0.14, 0.48), 50),
  ];
}
export function csv(data: Series[]) {
  return (
    [
      "time," + data.map((d) => (d.file === "synthetic.csv" && d.synthetic ? "value" : d.label)).join(","),
      ...data[0].t.map((t, i) => [t, ...data.map((d) => d.y[i] ?? "")].join(",")),
    ].join("\n") + "\n"
  );
}
export function seconds(s: string): number {
  if (/^-?\d+(\.\d+)?s?$/i.test(s)) return parseFloat(s);
  const h = s.match(/^(?:D(\d+)\s+)?(\d{1,2}):([0-5]\d)(?::([0-5]\d(?:\.\d+)?))?$/);
  if (h && +h[2] < 24) return +(h[1] || 1) * 86400 + +h[2] * 3600 + +h[3] * 60 + +(h[4] || 0);
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z?$/.test(s))
    return Date.parse(s.replace(" ", "T").replace(/Z?$/, "Z")) / 1000;
  return NaN;
}
export function parseCSV(text: string, file: string, prefix = "data"): Series[] {
  const bad = (s: string) => {
    throw new Error(s);
  };
  if (!/^[\p{L}\p{N}_][\p{L}\p{N}_ .()（）\-]{0,75}\.csv$/iu.test(file))
    bad("文件名请使用中英文、数字或下划线，以 .csv 结尾。");
  if (text.length > 2097152) bad("单个文件不能超过 2 MiB。");
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r\n|\n|\r/);
  const part = (s) =>
    s.split(",").map((c) =>
      c
        .trim()
        .replace(/^"([^"]*)"$/, "$1")
        .trim(),
    );
  const head = part(lines.shift() || "");
  if (
    !/^(time|timestamp|date|时间|时刻|时间戳|日期时间|时间\(s\))$/i.test(head[0]) ||
    head.length < 2 ||
    head.length > 13
  )
    bad("首列用 time 表示时间，后接 1 至 12 个数值通道。");
  const labels = head.slice(1);
  if (new Set(labels.map((a) => a.toLowerCase())).size !== labels.length) bad("请为每个通道指定不同的名称。");
  if (labels.some((x) => !/^[\p{L}\p{N}_][\p{L}\p{N} \-._()（）[\]/%°µ²]{0,35}$/u.test(x)))
    bad("通道名含空值或特殊符号，请简化列名。");
  if (lines.length > 12000 || lines.length < 1) bad("每份文件需要 1 至 12,000 行记录。");
  const t = [],
    seen = new Set(),
    data = labels.map((label, j) => ({
      id: prefix + "-" + j,
      file,
      label,
      unit: "",
      t,
      y: [],
      hz: 0,
      synthetic: false,
    }));
  let last = -Infinity,
    dt = 0,
    uniform = true;
  for (const [i, line] of lines.entries()) {
    const row = part(line),
      tag = row[0],
      n = i + 2;
    if (row.length !== head.length) bad(`第 ${n} 行列数与表头不符。`);
    if (!/^(?:[\p{L}\p{N}][\p{L}\p{N} :./_\-+]{0,46}|-\d+(\.\d+)?s?)$/u.test(tag))
      bad(`第 ${n} 行的时间标签无效。`);
    if (seen.has(tag)) bad(`第 ${n} 行时间重复，请先去重。`);
    t.push(tag);
    seen.add(tag);
    const sec = seconds(tag);
    if (!Number.isFinite(sec)) uniform = false;
    if (Number.isFinite(sec) && sec <= last) bad(`第 ${n} 行时间未递增，请先按时间排序。`);
    if (i === 1) dt = sec - last;
    if (i > 1 && Math.abs(sec - last - dt) > Math.max(1e-7, dt * 1e-5)) uniform = false;
    last = sec;
    for (const [j, d] of data.entries()) {
      let x = row[j + 1];
      if (/^(NA|NaN|null|N\/A)?$/i.test(x)) {
        d.y.push(null);
        continue;
      }
      if (
        !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(x) ||
        !Number.isFinite(+x) ||
        Math.abs(+x) > 1e12
      )
        bad(`第 ${n} 行，${d.label} 列需要有限数值或空格。`);
      d.y.push(+x);
    }
  }
  for (const d of data) d.hz = uniform && dt > 0 ? 1 / dt : 0;
  return data;
}
export function download(name: string, content: string, type = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
