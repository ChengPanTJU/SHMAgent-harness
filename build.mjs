import { stripTypeScriptTypes } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { posix } from "node:path";
const read = (name) =>
  readFileSync(new URL("./frontend/src/" + name, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const parts = [
  "shared/dom",
  "shared/markdown",
  "analysis_chat",
  "harness/history",
  "harness/turn",
  "harness/files",
  "harness/view",
  "chart",
  "bench",
  "main",
];
const runtime = [
  '"use strict";',
  "const modules=Object.create(null),cache=Object.create(null);",
  "function require(id){return cache[id]??=modules[id](require)}",
];
for (const id of parts) {
  const source = stripTypeScriptTypes(read(id + ".ts"), { mode: "transform" }).replace(
    "__PYTHON_SOURCE__",
    () =>
      JSON.stringify(
        readFileSync(new URL("./tools/verify_stats.py", import.meta.url), "utf8").replaceAll("\r\n", "\n"),
      ),
  );
  const symbols = [...source.matchAll(/^export\s+(?:async\s+)?(?:function|class|const|let)\s+(\w+)/gm)].map(
    (m) => m[1],
  );
  const js = source
    .replace(
      /^import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?\s*$/gm,
      (_, bindings, target) =>
        "const {" + bindings + "}=require(" + JSON.stringify(posix.join(posix.dirname(id), target)) + ");\n",
    )
    .replace(/^export\s*\{\s*\};?$/gm, "")
    .replace(/^export\s+/gm, "");
  runtime.push(
    "modules[" +
      JSON.stringify(id + ".ts") +
      "]=function(require){\n" +
      js +
      "\nreturn {" +
      symbols.join(",") +
      "};\n};",
  );
}
runtime.push('require("main.ts");');
const body = runtime.join("\n");
new Function(body);
const css = read("styles.css").replace(/@import url\("\/([^"]+)"\);/g, (_, p) => read(p));
const html = read("index.html")
  .replace('<link rel="stylesheet" href="./styles.css">', () => "<style>\n" + css + "\n</style>")
  .replace(
    '<script src="main.js" type="module"></script>',
    () => "<script>\n(()=>{\n" + body.replace(/<\/script/gi, "<\\/script") + "\n})();\n</script>",
  );
writeFileSync(new URL("./index.html", import.meta.url), html);
console.log("Built index.html", Buffer.byteLength(html), "bytes");
