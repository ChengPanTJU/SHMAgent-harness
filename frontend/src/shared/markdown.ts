import { escape } from "./dom.ts";
import { reportLines } from "../harness/history.ts";
import { recipe } from "../harness/turn.ts";
import { series } from "../analysis_chat.ts";

declare const __PYTHON_SOURCE__: string;

export function reportHTML(s, t, svg) {
  const title = "SHMAgent 2.0 · 监测分析报告";
  return (
    '<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    title +
    "</title><style>body{font:16px/1.7 system-ui,sans-serif;color:#163347;max-width:800px;margin:3em auto;padding:0 5%}h1{font-size:24px;border-bottom:3px solid #07867d;padding-bottom:15px}h2{font-size:17px;margin:20px 0 0;color:#08786c}p{white-space:pre-wrap;margin:.3em 0;overflow-wrap:anywhere}svg{width:100%;max-height:370px}section,svg{break-inside:avoid}</style><h1>" +
    title +
    "</h1>" +
    svg +
    reportLines(s, t)
      .map(([a, b]) => "<section><h2>" + escape(a) + "</h2><p>" + escape(b) + "</p></section>")
      .join("") +
    "</html>"
  );
}
export function pythonSource(s, t) {
  const payload = JSON.stringify(recipe(series(s.data, t.p), t.p));
  // Only numeric arrays and the configured multiplier, never free text, are embedded.
  return (
    __PYTHON_SOURCE__.split("if __name__")[0] +
    "data = json.loads('" +
    payload +
    "')\nprint(json.dumps(verify(data), indent=2))\n"
  );
}
