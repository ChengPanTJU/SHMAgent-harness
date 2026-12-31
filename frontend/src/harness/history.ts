import type { ConversationSummary } from "../analysis_chat.js";
import { icon } from "../shared/dom.js";

export function renderHistory(root: HTMLElement, rows: ConversationSummary[], current: string,
  select: (id: string) => void, remove: (row: ConversationSummary) => void): void {
  root.replaceChildren();
  if (!rows.length) root.innerHTML = '<p class="sidebar-empty">对话会保存在这里</p>';
  for (const row of rows) {
    const item = document.createElement("div"); item.className = "session-row";
    item.classList.toggle("selected", row.session_id === current);
    const open = document.createElement("button"); open.type = "button"; open.className = "session-link";
    open.textContent = row.latest_request || "新对话"; open.title = open.textContent;
    open.addEventListener("click", () => select(row.session_id));
    const button = document.createElement("button"); button.type = "button";
    button.className = "icon-button delete-session"; button.dataset.deleteSession = row.session_id;
    button.setAttribute("aria-label", `删除对话：${open.textContent}`); button.title = "删除对话";
    button.innerHTML = icon("trash"); button.addEventListener("click", () => remove(row));
    item.append(open, button); root.append(item);
  }
}
