const {chromium}=require("playwright-core"),fs=require("node:fs"),{pathToFileURL}=require("node:url"),assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,channel:process.env.CHROME_PATH?undefined:"chrome",headless:true});
  try{
   const page=await browser.newPage({viewport:{width:1366,height:850},acceptDownloads:true,locale:"zh-CN"});
   page.setDefaultTimeout(4500);
   const errors=[];
   page.on("pageerror",e=>{errors.push(e.message);console.error("JS error",e.message)});
   page.on("console",e=>{if(e.type()==="error"){errors.push(e.text());console.error(e.text().slice(0,160))}});
   page.on("request",r=>{if(/^https?:/.test(r.url()))errors.push("external request")});
   await page.goto(pathToFileURL(process.cwd()+"/index.html").href);
   await page.waitForTimeout(160);
   const click=t=>page.locator(t).first().click();
   const text=t=>page.locator(t).innerText();
   const upload=async(x,name="other.csv")=>{await page.locator("#uploadData").setInputFiles({name,mimeType:"text/csv",buffer:Buffer.from(x)});await page.waitForTimeout(130)};
   const ready=async()=>{await page.waitForFunction(()=>!document.querySelector("#sendHarness").disabled)};
   async function send(t){
     await ready();await page.fill("#harnessInput",t);await click("#sendHarness");await ready();
   }
   
   await click("#about");await click("#guide button");
   await click("[data-question]:last-child");await click("#sendHarness");await ready();
   const reply=await text("#harnessMessages"); 
   assert.match(reply,/06:00/);assert.match(reply,/15:00/);assert.match(reply,/95\.8%/);
   assert.equal(await text("#artifactCount"),"2");
   await page.waitForTimeout(220);
   assert.ok(await page.locator(".chart-preview").evaluate(el=>el.naturalWidth>0));
   for (const [a,expect] of [["#sample","time,value"],["a[download$='review.csv']","06:00,,missing"],["a[download$='.svg']","<svg"]]){
     const [d]=await Promise.all([page.waitForEvent("download"),click(a)]);const content=fs.readFileSync(await d.path(),"utf8");assert.ok(content.includes(expect));
     if(a==="#sample")assert.equal(content,fs.readFileSync("./examples/synthetic.csv","utf8"));
     if(a.includes("review"))assert.match(content,/15:00,7.15,review/);
   }
   await click("#newChat");await ready();
   await upload("time,value\na,2\na,3");assert.match(await text("#harnessStatus"),/重复/);
   await upload("time,value\n=123,2");assert.equal(await text("#uploadCount"),"0");
   await upload("time,value\n09:00,3\n10:00,3\n11:00,3\n12:00,3\n13:00,99\n");
   assert.equal(await text("#uploadCount"),"1");
   await send("趋势");assert.match(await text("#harnessMessages"),/13:00.+99/);
   await send("数据质量");assert.equal(await text("#artifactCount"),"4");
   await page.fill("#harnessInput","<img src=x onerror=alert(6)>");await click("#sendHarness");await click("#stopHarness");await ready();
   assert.match(await text("#harnessStatus"),/已停止/);assert.equal(await text("#artifactCount"),"4");
   await page.locator("#sessionList button").filter({hasText:"找出异常"}).first().click();await ready();
   assert.match(await text("#harnessMessages"),/7\.15/);assert.equal(await text("#artifactCount"),"2");
   await page.setViewportSize({width:390,height:844});await page.waitForTimeout(280);
   
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
   await click("#toggleFiles");await click("#closeFiles");await click("#sidebarToggle");await click("#newChat");await ready();
   await upload("time,value\nA,1\nB,\n");await send("缺失");assert.match(await text("#harnessMessages"),/不足 4 条/);
   await click("#toggleFiles");page.once("dialog",d=>d.accept());await click(".delete-upload");await ready();assert.equal(await text("#uploadCount"),"0");await click("#closeFiles");
   await page.reload(); await ready();assert.equal(await text("#artifactCount"),"0");assert.equal(await text("#uploadCount"),"0");
   assert.deepEqual(errors,[]);
   console.log("OK • sample, download, custom upload, bad CSV, prompt, stop, history, mobile and reload. No external requests.");
  }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,460));process.exitCode=1;});