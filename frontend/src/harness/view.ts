import { currentAnalysisSession, listAnalysisSessions, loadAnalysisSession, newAnalysisSession, runGeneralAnalysis, selectAnalysisSession, deleteAnalysisSession, uploadAnalysisFile, deleteAnalysisFile, type ConversationSummary, type UploadedFile } from "../analysis_chat.js";
import { el, errorText, autoSize, notice } from "../shared/dom.js";
import { markdown } from "../shared/markdown.js";

import { renderHistory } from "./history.js";
import { ConversationFiles } from "./files.js";
import { AnalysisTurn } from "./turn.js";

export class HarnessView {
  private messages = el("#harnessMessages");
  private welcome = el("#harnessWelcome");
  private input = el<HTMLTextAreaElement>("#harnessInput");
  private status = el("#harnessStatus");
  private files = new ConversationFiles(file => { void this.deleteFile(file); });
  private list = el("#sessionList");
  private active?: AbortController;
  private transfer?: AbortController;
  private deleting = false;
  private loading = false;
  private revision = 0;

  constructor(private show: () => void) {
    el("#harnessForm").addEventListener("submit", event => { event.preventDefault(); void this.send(); });
    this.input.addEventListener("input", () => autoSize(this.input));
    this.input.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); void this.send(); }
    });
    el("#stopHarness").addEventListener("click", () => { this.active?.abort(); this.transfer?.abort(); });
    el("#newChat").addEventListener("click", () => { if (this.isBusy()) return; newAnalysisSession(); this.input.value = ""; autoSize(this.input); if (matchMedia("(max-width: 1099px)").matches) this.files.open(false); this.show(); void this.restore(); });
    el("#refreshSessions").addEventListener("click", () => { if (!this.active) void this.restore(); });
    document.querySelectorAll<HTMLButtonElement>("[data-question]").forEach(button => button.addEventListener("click", () => {
      this.input.value = (button.dataset.question || "").replace(/\\n/g, "\n"); autoSize(this.input); this.input.focus();
    }));
    el("#uploadDataButton").addEventListener("click", () => el<HTMLInputElement>("#uploadData").click());
    el("#uploadData").addEventListener("change", () => { void this.upload(); });
    void this.restore();
  }

  private isBusy(): boolean { return Boolean(this.active || this.transfer) || this.loading || this.deleting; }
  private busy(): void {
    const value = this.isBusy();
    el<HTMLButtonElement>("#sendHarness").disabled = value;
    el<HTMLButtonElement>("#newChat").disabled = value;
    el<HTMLButtonElement>("#refreshSessions").disabled = value;
    el<HTMLButtonElement>("#uploadDataButton").disabled = value;
    this.files.setBusy(value);
    // Drafting the next message does not mutate the running conversation.
    // Sending and switching sessions still wait for the current turn to finish.
    this.input.disabled = this.loading || this.deleting;
    el("#sendHarness").hidden = Boolean(this.active || this.transfer);
    el("#stopHarness").hidden = !this.active && !this.transfer;
    el("#stopFileUpload").hidden = !this.transfer;
    el("#stopHarness").setAttribute("aria-label", this.transfer ? "停止上传" : "停止回答");
    this.messages.setAttribute("aria-busy", String(value));
  }

  private add(role: string, text: string): HTMLElement {
    this.welcome.hidden = true;
    const message = document.createElement("article"); message.className = `chat-message ${role}`;
    const body = document.createElement("div"); body.className = "message-content prose";
    if (role === "user") body.textContent = text; else body.innerHTML = markdown(text);
    message.append(body); this.messages.append(message); this.scroll(); return body;
  }

  private scroll(): void {
    const scroller = el("#harnessScroll"); scroller.scrollTop = scroller.scrollHeight;
  }

  async refreshList(): Promise<void> {
    const rows = await listAnalysisSessions();
    renderHistory(this.list, rows, currentAnalysisSession(), id => {
      if (this.isBusy()) { notice(this.status, "请先等待当前操作完成或停止，再切换对话。"); return; }
      selectAnalysisSession(id); this.input.value = ""; autoSize(this.input); if (matchMedia("(max-width: 1099px)").matches) this.files.open(false); this.show(); void this.restore();
    }, row => { void this.deleteSession(row); });
  }

  private async deleteSession(row: ConversationSummary): Promise<void> {
    if (this.isBusy()) { notice(this.status, "请先等待当前操作完成或停止，再删除对话。"); return; }
    if (!window.confirm(`删除对话“${(row.latest_request || "新对话").slice(0, 80)}”？\n\n该对话的消息、上传数据、生成文件和会话记忆将一并删除，无法撤销。`)) return;
    this.deleting = true; this.busy();
    try {
      await deleteAnalysisSession(row.session_id);
      if (row.session_id === currentAnalysisSession()) {
        newAnalysisSession(); this.input.value = ""; autoSize(this.input); await this.restore();
      } else await this.refreshList();
      notice(this.status, "对话及其文件已删除。");
    } catch (error) { notice(this.status, errorText(error), true); }
    finally { this.deleting = false; this.busy(); }
  }

  private fileNotice(text: string, error = false): void {
    notice(this.status, text, error); notice(el("#filesStatus"), text, error);
  }
  private async deleteFile(file: UploadedFile): Promise<void> {
    if (this.isBusy()) return;
    if (!window.confirm(`删除上传文件“${file.name}”？\n\n仅删除当前对话中的上传副本，保留聊天记录和生成结果。删除后可重新上传同名文件。`)) return;
    this.deleting = true; this.busy();
    try {
      await deleteAnalysisFile(currentAnalysisSession(), file.name);
      this.files.setUploads(this.files.uploads.filter(item => item.name !== file.name));
      this.updateWelcome();
      this.fileNotice(`已删除 ${file.name}，可以重新上传。`);
    } catch (error) { this.fileNotice(errorText(error), true); }
    finally { this.deleting = false; this.busy(); }
  }
  private updateWelcome():void {
    const active=this.files.uploads.at(-1);
    el("#harnessWelcome p").textContent=active ? "当前数据 · "+active.name : "内置 24 小时模拟读数，可直接从下方选择问题。";
  }
  private async upload(): Promise<void> {
    const picker = el<HTMLInputElement>("#uploadData"), files = Array.from(picker.files || []);
    picker.value = ""; if (!files.length || this.isBusy()) return;
    this.transfer = new AbortController(); this.busy(); this.files.open();
    try {
      for (const file of files) {
        this.fileNotice(`正在读取 ${file.name}…`);
        const saved = await uploadAnalysisFile(currentAnalysisSession(), file, this.transfer.signal);
        this.files.setUploads([...this.files.uploads, saved]);
        this.updateWelcome();
      }
      if (matchMedia("(max-width: 1099px)").matches) {
        this.files.open(false);
        this.input.focus({preventScroll:true});
      }
      this.fileNotice("已载入 " + files[files.length-1].name + "，请输入分析问题。");
    } catch (error) { this.fileNotice(this.transfer.signal.aborted ? "上传已停止，已完成的文件会保留。" : errorText(error), !this.transfer.signal.aborted); }
    finally { this.transfer = undefined; this.busy(); void this.refreshList().catch(error => notice(this.status, errorText(error), true)); }
  }

  async restore(): Promise<void> {
    const revision = ++this.revision;
    this.loading = true; this.busy(); notice(this.status, "正在读取会话…");
    notice(el("#filesStatus"), "");
    try {
      const conversation = await loadAnalysisSession();
      if (revision !== this.revision) return;
      this.messages.replaceChildren(); this.welcome.hidden = conversation.messages.length > 0;
      for (const item of conversation.messages) {
        if (item.role === "assistant") {
          const turn = new AnalysisTurn(this.messages, () => this.scroll());
          for (const event of item.activity || []) turn.accept(event);
          turn.finish(item.text || undefined, item.status);
        } else this.add(item.role === "status" ? "status-message" : item.role, item.text);
      }
      this.files.setArtifacts(conversation.artifacts);
      this.files.setUploads(conversation.uploads || []);
      this.updateWelcome();
      notice(this.status, conversation.status === "running" ? "该会话正在运行，稍后刷新查看。" : "");
      await this.refreshList();
    } catch (error) { notice(this.status, `会话读取失败：${errorText(error)}`, true); }
    finally { if (revision === this.revision) { this.loading = false; this.busy(); } }
  }

  private async send(): Promise<void> {
    const text = this.input.value.trim(); if (!text || this.isBusy()) return;
    this.revision++; this.active = new AbortController(); this.busy();
    this.add("user", text); this.input.value = ""; autoSize(this.input);
    const turn = new AnalysisTurn(this.messages, () => this.scroll());
    notice(this.status, "正在分析，可先输入下一条消息；本轮结束后可发送。");
    try {
      const result = await runGeneralAnalysis(text, {}, this.active.signal, event => {
        turn.accept(event);
        if (event.phase === "review") {
          const messages: Record<string, string> = {
            started: "正文已生成，正在检查回答是否充分。可先输入下一条消息。",
            needs_work: "检查发现需要补充，正在继续分析。可先输入下一条消息。",
            accepted: "检查已通过，正在保存本轮结果。可先输入下一条消息。",
          };
          if (messages[event.status || ""]) notice(this.status, messages[event.status!]);
        }
      });
      turn.finish(result.output || "本轮没有返回文本结果。", result.status);
      this.files.setArtifacts(result.artifacts); notice(this.status, result.status === "completed" ? "" : "本轮仍有未解决事项，可继续补充信息。");
    } catch (error) {
      const stopped = this.active.signal.aborted;
      turn.finish(undefined, stopped ? "cancelled" : "failed");
      notice(this.status, stopped ? "已停止。会话与已生成文件会保留。" : errorText(error), !stopped);
      this.add("status-message", this.status.textContent || "");
      try { this.files.setArtifacts((await loadAnalysisSession()).artifacts); } catch { /* Show the original request error. */ }
    } finally {
      this.active = undefined; this.busy(); this.input.focus();
      void this.refreshList().catch(error => notice(this.status, `历史列表刷新失败：${errorText(error)}`, true));
    }
  }
}
