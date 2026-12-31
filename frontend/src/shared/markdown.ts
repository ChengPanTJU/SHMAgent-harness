import { escape } from "./dom.js";

function inline(text: string): string {
  return escape(text).replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

// Only supported Markdown constructs become HTML; all source content is escaped.
export function markdown(text: string): string {
  const lines = text.split(/\r?\n/), html: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const code: string[] = [];
      while (++i < lines.length && !lines[i].startsWith("```")) code.push(lines[i]);
      html.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
    } else if (/^\s*\|/.test(line) && /^\s*\|?\s*:?-{3}/.test(lines[i + 1] || "")) {
      const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|");
      const head = cells(line).map(c => `<th>${inline(c.trim())}</th>`).join("");
      const rows: string[] = []; i++;
      while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1])) rows.push(`<tr>${cells(lines[++i]).map(c => `<td>${inline(c.trim())}</td>`).join("")}</tr>`);
      html.push(`<div class="table-scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`);
    } else if (/^#{1,6}\s/.test(line)) {
      const level = Math.min(line.match(/^#+/)![0].length + 1, 6);
      html.push(`<h${level}>${inline(line.replace(/^#+\s/, ""))}</h${level}>`);
    } else if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      const ordered = /^\s*\d/.test(line), items = [line];
      while (i + 1 < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i + 1])) items.push(lines[++i]);
      const tag = ordered ? "ol" : "ul";
      html.push(`<${tag}>${items.map(item => `<li>${inline(item.replace(/^\s*([-*]|\d+\.)\s/, ""))}</li>`).join("")}</${tag}>`);
    } else if (line.startsWith("> ")) html.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    else if (line.trim()) html.push(`<p>${inline(line)}</p>`);
  }
  return html.join("");
}
