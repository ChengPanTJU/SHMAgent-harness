import type { AnalysisEvent } from "../analysis_chat.js";
import { markdown } from "../shared/markdown.js";

// One renderer for both streaming turns and history replay. Intermediate public
// messages move into the process panel instead of being discarded.
export class AnalysisTurn {
  private details = document.createElement("details");
  private summary = document.createElement("summary");
  private log = document.createElement("div");
  private draft?: HTMLElement;
  private content = "";
  private itemId?: string;
  private lastActivity = "";

  constructor(private root: HTMLElement, private scroll: () => void) {
    this.details.className = "activity"; this.details.open = true;
    this.summary.textContent = "正在分析…"; this.log.className = "activity-log";
    this.details.append(this.summary, this.log); root.append(this.details);
  }

  private body(): HTMLElement {
    if (!this.draft) {
      const article = document.createElement("article"); article.className = "chat-message assistant";
      this.draft = document.createElement("div"); this.draft.className = "message-content prose";
      article.append(this.draft); this.root.append(article);
    }
    return this.draft;
  }

  private archive(): void {
    if (this.draft) {
      const article = this.draft.parentElement!;
      if (this.content.trim()) {
        this.draft.className = "activity-text prose";
        this.log.append(this.draft);
      }
      article.remove();
    }
    this.draft = undefined; this.content = ""; this.itemId = undefined;
    this.lastActivity = "";
  }

  accept(event: AnalysisEvent): void {
    if (["model", "format"].includes(event.phase || "") && event.status === "started") this.archive();
    if (event.phase === "output" && event.text) {
      if (this.content && this.itemId !== event.item_id) this.archive();
      this.itemId = event.item_id;
      this.content += event.text; this.body().innerHTML = markdown(this.content);
    }
    if (event.phase === "tool" || event.phase === "review") {
      if (event.phase === "tool" && event.status === "started") this.archive();
      const action = event.phase === "review" ? "核对输入与输出行数" : `使用 ${event.tool || "分析工具"}`;
      const state = ({ started: "进行中", completed: "完成", accepted: "完成", needs_work: "补充分析", failed: "失败" } as Record<string, string>)[event.status || ""] || event.status || "";
      const text = `${action} · ${state}`;
      this.summary.textContent = text;
      if (this.lastActivity !== text) {
        const row = document.createElement("p"); row.className = "activity-step"; row.textContent = text;
        this.log.append(row); this.lastActivity = text;
      }
    }
    this.scroll();
  }

  finish(output: string | undefined, status = "completed"): void {
    if (output !== undefined) {
      // A final receipt may contain the rest of a streamed answer. Replace only
      // that last answer; retain any distinct earlier message in the process log.
      if (this.content.trim() && !output.trim().startsWith(this.content.trim())) this.archive();
      this.body().innerHTML = markdown(output);
    } else this.archive();
    this.summary.textContent = status === "completed" ? "分析过程" : `分析过程 · ${status === "cancelled" ? "已停止" : status === "running" ? "进行中" : "本轮未完成"}`;
    this.details.open = status !== "completed";
    this.details.hidden = !this.log.childElementCount;
    this.scroll();
  }
}
