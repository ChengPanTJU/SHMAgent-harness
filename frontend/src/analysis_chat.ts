export interface AnalysisEvent {
  type?: string;
  phase?: string;
  status?: string;
  session_id?: string;
  text?: string;
  item_id?: string;
  tool?: string;
  feedback?: string;
  error?: string;
  output?: string;
  artifacts?: Array<{ name: string; path: string; media_type: string; size: number }>;
}
export interface Conversation extends AnalysisEvent {
  messages: Array<{ role: "user" | "assistant" | "status"; text: string; status?: string; activity?: AnalysisEvent[] }>;
  uploads?: UploadedFile[];
}
export interface UploadedFile { name: string; path: string; size: number }
export interface ConversationSummary { session_id: string; latest_request: string; status: string }

// The public edition uses a deterministic in-browser adapter. There is no API client.
type Point = { time: string; value: number | null };
type LocalSession = Conversation & {
  id: string; rows: Map<string,Point[]>; uploads: UploadedFile[];
  artifacts: NonNullable<Conversation["artifacts"]>;
};
const sessions = new Map<string,LocalSession>();
let active = "", counter = 0;
export const sampleCSV = "time,value\n" +
  [1.23,1.27,1.21,1.13,1.14,1.2,null,1.31,1.38,1.49,1.52,1.56,
   1.55,1.54,1.61,7.15,1.48,1.45,1.41,1.35,1.3,1.28,1.25,1.21]
   .map((n,i)=> String(i).padStart(2,"0")+":00,"+(n??"")).join("\n")+"\n";
function parseCSV(raw:string):Point[] {
  const lines=raw.replace(/^\uFEFF/,"").trimEnd().split(/\r?\n/);
  if(lines.shift()?.trim().toLowerCase()!=="time,value") throw Error("需要两列，首行请写 time,value。可先下载样例。");
  if(lines.length<1 || lines.length>1000) throw Error("请提供 1 至 1,000 行记录。");
  const seen=new Set<string>();
  const points=lines.map((line,i)=>{
    const columns=line.split(",").map(v=>v.trim()), [time,value]=columns;
    const err="第 "+(i+2)+" 行";
    if(columns.length!==2 || !/^[a-zA-Z0-9][a-zA-Z0-9_: ./-]{0,31}$/.test(time)) throw Error(err+"需要时间标签和数值，时间请使用 08:00 等格式。");
    if(seen.has(time))throw Error(err+"的时间标签重复，请先区分同一时间的读数。");
    seen.add(time);
    if(!value)return {time,value:null};
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(value)||!Number.isFinite(+value)||Math.abs(+value)>1e12)
      throw Error(err+"需要有限数值（绝对值不超过 10¹²），缺失可留空。");
    return {time,value:+value};
  });
  if(!points.some(p=>p.value!==null))throw Error("数值列全部缺失，请至少保留一个有效读数。");
  return points;
}
export function newAnalysisSession(){
  active="session-"+(++counter);
  sessions.set(active,{id:active,messages:[],uploads:[],artifacts:[],rows:new Map()});
  return active;
}
newAnalysisSession();
export const currentAnalysisSession=()=>active;
function session(id=active):LocalSession {
  const obj=sessions.get(id);
  if(!obj)throw Error("对话不存在。");
  return obj;
}
export function selectAnalysisSession(id:string){active=session(id).id;}
export async function listAnalysisSessions():Promise<ConversationSummary[]> {
  return [...sessions.values()].reverse().filter(s=>s.messages.length||s.uploads.length).map(s=>({
    session_id:s.id,latest_request:s.messages.filter(m=>m.role==="user").pop()?.text || s.uploads[0]?.name || "未命名",status:s.status||"completed"
  }));
}
export async function loadAnalysisSession():Promise<Conversation>{
  const s=session();
  return {messages:s.messages.slice(),uploads:s.uploads.slice(),artifacts:s.artifacts.slice(),status:s.status};
}
export async function deleteAnalysisSession(id:string){
  const s=session(id);
  for(const f of [...s.uploads,...s.artifacts])URL.revokeObjectURL(f.path);
  sessions.delete(id);
}
function resource(name:string, data:string, media_type:string){
  const blob=new Blob([data],{type:media_type});
  return {name,size:blob.size,media_type,path:URL.createObjectURL(blob)};
}
export async function uploadAnalysisFile(id:string,file:File,signal:AbortSignal):Promise<UploadedFile>{
  const s=session(id);
  if(s.rows.has(file.name))throw Error("已有同名数据。请先删除旧文件或给新文件改名。");
  if(!/\.csv$/i.test(file.name)||file.size>256*1024)throw Error("请使用不超过 256 KiB 的 CSV。");
  const raw=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
  signal.throwIfAborted();
  const rows=parseCSV(raw),uploaded=resource(file.name,raw,"text/csv;charset=utf-8");
  s.rows.set(file.name,rows);s.uploads.push(uploaded);
  return uploaded;
}
export async function deleteAnalysisFile(id:string,name:string){
  const s=session(id),i=s.uploads.findIndex(t=>t.name===name);
  if(i<0)throw Error("文件已移除。");
  URL.revokeObjectURL(s.uploads[i].path);s.uploads.splice(i,1);s.rows.delete(name);
}
function percentile(sorted:number[],p:number){
  const idx=(sorted.length-1)*p,i=Math.floor(idx);
  return sorted[i]+(idx-i)*((sorted[i+1]??sorted[i])-sorted[i]);
}
function fmt(v:number){return Number(v.toPrecision(5)).toString();}
function summarize(rows:Point[]) {
  const valid=rows.filter((t):t is {time:string;value:number}=>t.value!==null);
  const sorted=valid.map(t=>t.value).sort((a,b)=>a-b);
  const q1=percentile(sorted,.25),q3=percentile(sorted,.75);
  const low=q1-1.5*(q3-q1), high=q3+1.5*(q3-q1);
  const peak=valid.reduce((a,b)=>a.value>=b.value?a:b);
  const missing=rows.filter(p=>p.value===null);
  const enough=valid.length>=4;
  const flagged=enough?valid.filter(t=>t.value<low||t.value>high):[];
  return {valid,peak,sorted,median:percentile(sorted,.5),missing,flagged,low,high,enough};
}
function chart(rows:Point[],flags:Set<string>){
  const {sorted}=summarize(rows),min=sorted[0],max=sorted[sorted.length-1];
  const x=(i:number)=>rows.length===1?376:60+626*i/(rows.length-1);
  const y=(v:number)=>max===min?149:248-198*(v-min)/(max-min);
  const out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 304" width="740" height="304" role="img" aria-label="读数趋势，橙色为待复核点，缺失处断开"><rect width="740" height="304" fill="#fafcfc" rx="10"/><g font-family="sans-serif" font-size="13" fill="#36525a"><text x="18" y="25">读数趋势</text><text x="700" y="25" text-anchor="end" fill="#ad4c15">橙色标出待复核值 · 缺失处断开</text>'];
  for(let i=0;i<=(min===max?0:3);i++){
    const v=min+i*(max-min)/3;
    out.push('<path d="M60 '+y(v)+'h626" stroke="#d5e0e0"/><text x="54" y="'+(y(v)+4)+'" text-anchor="end">'+fmt(v)+'</text>');
  }
  rows.forEach(({value,time},i)=>{
    const prev=rows[i-1]?.value;
    if(value===null)out.push('<path d="M'+x(i)+' 50V248" stroke="#98a9b2" stroke-dasharray="3 5"/>');
    else {
      if(prev!=null)out.push('<path d="M'+x(i-1)+' '+y(prev)+'L'+x(i)+' '+y(value)+'" fill="none" stroke="#007a70" stroke-width="2"/>');
      const flag=flags.has(time);
      out.push('<circle cx="'+x(i)+'" cy="'+y(value)+'" r="'+(flag?5:rows.length<80?3:1.3)+'" fill="'+(flag?"#de6018":"#007a70")+'"><title>'+time+' · '+fmt(value)+'</title></circle>');
    }
    if(i===0||i===rows.length-1)out.push('<text x="'+x(i)+'" y="282" text-anchor="'+(i?"end":"start")+'">'+time+'</text>');
  });
  return out.join("")+"</g></svg>";
}
function positions(values:Point[]){return values.slice(0,5).map(p=>p.time).join("、")+(values.length>5?" 等":"");}
export async function runGeneralAnalysis(text:string,_model:unknown,signal:AbortSignal,emit:(e:AnalysisEvent)=>void) {
  const s=session(),activity:AnalysisEvent[]=[];
  const file=s.uploads.at(-1);
  const rows=file?s.rows.get(file.name)!:parseCSV(sampleCSV);
  const serial=1+s.messages.filter(m=>m.role==="assistant").length;
  const origin=file?"本地文件 "+file.name.replace(/[^A-Za-z0-9一-龥_. -]/g,"·"):"内置模拟样例";
  s.messages.push({role:"user",text});
  async function step(event:AnalysisEvent){
    signal.throwIfAborted();emit(event);activity.push(event);
    await new Promise(ok=>setTimeout(ok,120));
    signal.throwIfAborted();
  }
  try{
    await step({phase:"tool",status:"started",tool:"数据质量检查"});
    const stats=summarize(rows);
    const {valid,peak,median,missing,flagged,low,high,enough}=stats;
    const flags=new Set(flagged.map(p=>p.time));
    await step({phase:"tool",status:"completed",tool:"数据质量检查"});
    await step({phase:"tool",status:"started",tool:"趋势与四分位距计算"});
    const quality=/质量|缺失|缺测|空值|missing|quality/i.test(text);
    const trend=/峰|趋势|图|trend|peak/i.test(text);
    const anomaly=/异常|离群|复核|outlier/i.test(text);
    const message=[
      "## "+(quality?"数据质量检查":trend?"趋势与峰值":anomaly?"异常变化筛查":"监测数据概览"),
      origin+" · "+rows.length+" 条记录，"+valid.length+" 条有效。"
    ];
    const checks=[
      "**缺失读数**　"+missing.length+" 条"+(missing.length?"，出现在 "+positions(missing):"")+"。有效率 "+(100*valid.length/rows.length).toFixed(1)+"%。",
      "**峰值**　"+peak.time+" 的读数为 "+fmt(peak.value)+"，有效读数中位数为 "+fmt(median)+"。",
      enough?"**待复核**　"+flagged.length+" 条"+(flagged.length?"，标记时间为 "+positions(flagged):"")+"。按 1.5 倍四分位距计算，参考区间为 ["+fmt(low)+", "+fmt(high)+"]。":"**样本量**　有效读数不足 4 条，跳过四分位距筛查。"
    ];
    const order=quality?[0,1,2]:trend?[1,2,0]:[2,1,0];
    message.push(...order.map(i=>checks[i]),missing.length||flagged.length?"建议核对原始采集记录和相邻时刻读数。图表保留缺口，未插值。":"请结合采样频率与工况复核读数。");
    const table=["time,value,flag",...rows.map(p=>[p.time,p.value??"",p.value===null?"missing":flags.has(p.time)?"review":enough?"in_range":"unchecked"].join(","))].join("\r\n")+"\r\n";
    const svg=chart(rows,flags);
    await step({phase:"tool",status:"completed",tool:"趋势与四分位距计算"});
    if(valid.length+missing.length!==rows.length||flags.size!==flagged.length)throw Error("清单与输入数量不一致。");
    await step({phase:"review",status:"accepted"});
    const prefix=String(serial).padStart(2,"0")+"-";
    s.artifacts.unshift(resource(prefix+"trend.svg",svg,"image/svg+xml"),resource(prefix+"review.csv",table,"text/csv;charset=utf-8"));
    const output=message.join("\n\n")+"\n\n本轮图表和复核清单已放入「文件」。";
    s.messages.push({role:"assistant",text:output,activity,status:"completed"});
    s.status="completed";
    return {output,status:s.status,artifacts:s.artifacts.slice()};
  }catch(e){
    s.messages.push({role:"status",text:signal.aborted?"已停止本轮分析。":"本次计算未完成。"});
    throw e;
  }
}
