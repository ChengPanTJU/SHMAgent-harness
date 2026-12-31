import type { AnalysisEvent, UploadedFile } from "../analysis_chat.js";
import { el, icon } from "../shared/dom.js";

export class ConversationFiles {
  uploads: UploadedFile[] = [];
  private artifacts: NonNullable<AnalysisEvent["artifacts"]> = [];
  private busy = false;
  private panel = el("#conversationFiles");
  private toggle = el<HTMLButtonElement>("#toggleFiles");

  constructor(private remove: (file: UploadedFile) => void) {
    this.toggle.addEventListener("click", () => this.open(Boolean(this.panel.hidden), true));
    el("#closeFiles").addEventListener("click", () => this.open(false, true));
    el("#panelUploadButton").addEventListener("click", () => el<HTMLInputElement>("#uploadData").click());
    el("#stopFileUpload").addEventListener("click", () => el("#stopHarness").click());
    this.panel.addEventListener("keydown", event => { if (event.key === "Escape") this.open(false, true); });
    const wide = window.matchMedia("(min-width: 1100px)");
    wide.addEventListener("change", event => this.open(event.matches));
    this.open(wide.matches);
  }

  open(value = true, focus = false): void {
    this.panel.hidden = !value;
    el("#harnessView").classList.toggle("files-open", value);
    this.toggle.setAttribute("aria-expanded", String(value));
    if (focus) (value ? el("#closeFiles") : this.toggle).focus();
  }

  setBusy(value: boolean): void {
    this.busy = value;
    this.panel.querySelectorAll<HTMLButtonElement>(".delete-upload, #panelUploadButton").forEach(button => { button.disabled = value; });
  }

  setUploads(files: UploadedFile[]): void { this.uploads = files; this.render(); }
  setArtifacts(files: AnalysisEvent["artifacts"]): void { this.artifacts = files || []; this.render(); }

  private render(): void {
    this.list(el("#harnessUploads"), this.uploads, true);
    this.list(el("#harnessFiles"), this.artifacts, false);
    el("#uploadsEmpty").hidden = this.uploads.length > 0;
    el("#artifactsEmpty").hidden = this.artifacts.length > 0;
    el("#uploadCount").textContent = String(this.uploads.length);
    el("#artifactCount").textContent = String(this.artifacts.length);
    el("#fileCount").textContent = String(this.uploads.length + this.artifacts.length);
    this.setBusy(this.busy);
  }

  private list(root: HTMLElement, files: UploadedFile[], uploaded: boolean): void {
    root.replaceChildren(); root.hidden = !files.length;
    for (const file of files) {
      const row = document.createElement("article"); row.className = `conversation-file ${uploaded ? "uploaded-file" : "generated-file"}`;
      const heading = document.createElement("div"); heading.className = "conversation-file-heading";
      const link = document.createElement("a"); link.className = "conversation-file-link";
      link.href = file.path;
      link.target = "_blank"; link.rel = "noopener noreferrer"; link.title = `${uploaded ? "下载" : "打开"} ${file.name}`; link.innerHTML = icon("file");
      link.download = file.name;
      const name = document.createElement("span"); name.textContent = file.name; link.append(name); heading.append(link);
      if (uploaded) {
        const button = document.createElement("button"); button.type = "button"; button.className = "icon-button delete-upload";
        button.title = `删除 ${file.name}`; button.setAttribute("aria-label", `删除上传文件 ${file.name}`);
        button.innerHTML = icon("trash"); button.addEventListener("click", () => this.remove(file)); heading.append(button);
      }
      const size = document.createElement("small"); size.className = "file-size";
      size.textContent = file.size < 1024 ? `${file.size} B` : file.size < 1024 * 1024 ? `${Math.ceil(file.size / 1024)} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`;
      const path = document.createElement("code"); path.className = "file-path"; path.textContent = uploaded ? "本地输入" : "点击下载";
      if (!uploaded && file.name.endsWith(".svg")) {
        const preview=document.createElement("img"); preview.src=file.path;
        preview.alt="本轮读数趋势图"; preview.className="chart-preview";
        link.append(preview); link.classList.add("with-preview");
      }
      row.append(heading, size, path); root.append(row);
    }
  }
}
