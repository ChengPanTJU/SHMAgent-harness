import {download, icon, el} from "./shared/dom.js";
import {HarnessView} from "./harness/view.js";
import {sampleCSV} from "./analysis_chat.js";

document.querySelectorAll<HTMLElement>("[data-icon]").forEach(node=>node.innerHTML=icon(node.dataset.icon!));
const closeNav=()=>document.body.classList.remove("sidebar-open");
el("#sidebarToggle").addEventListener("click",()=>document.body.classList.toggle(matchMedia("(max-width: 799px)").matches?"sidebar-open":"sidebar-collapsed"));
el("#sidebarBackdrop").addEventListener("click",closeNav);
el("[data-nav]").addEventListener("click",closeNav);
el(".brand").addEventListener("click",closeNav);
el("#about").addEventListener("click",()=>el<HTMLDialogElement>("#guide").showModal());
el("#sample").addEventListener("click",()=>download("synthetic.csv",sampleCSV));
document.addEventListener("keydown",event=>{if(event.key==="Escape")closeNav();});
new HarnessView(closeNav);
