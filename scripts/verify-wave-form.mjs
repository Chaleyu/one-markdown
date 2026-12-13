// Offline browser smoke test with the VS Code message boundary simulated.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const chrome = process.env.CHROME_PATH ?? (process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const root = await mkdtemp(path.join(os.tmpdir(), "one-wave-"));
try {
  for (const initial of [{signal:[["bus",{name:"clk",wave:"0..."}]]},
    {reg:[{name:"data",bits:3},{name:"reserved",bits:5}],config:{bits:8}},
    {signal:Array.from({length:200},(_,i)=>({name:"S"+i,wave:"0"+".".repeat(4999)}))}]) {
    const page = path.join(root, "form.html");
    await writeFile(page, `<img><main></main><output></output><button id="add"></button>
<button id="apply"></button><p id="note"></p><pre></pre>
<script>
const initial = ${JSON.stringify(initial)};
const acquireVsCodeApi = () => ({postMessage(m) {
  if (m.type === "ready") {
    window.postMessage({initial,zh:true},"*");
    setTimeout(() => {
      if(initial.signal?.length===200){
        if(document.querySelectorAll("aside button").length!==24*64)return;
        for(let i=0;i<8;i++)document.querySelector("#downRows").click();
        for(let i=0;i<78;i++)document.querySelector("#next").click();
        const cells=document.querySelectorAll("aside button");
        if(cells.length!==8*8)return;
        cells[cells.length-1].click();
      }else if (initial.signal) {
        const cells = document.querySelectorAll("aside button");
        cells[0].dispatchEvent(new PointerEvent("pointerdown",{button:0}));
        cells[2].dispatchEvent(new PointerEvent("pointerenter",{buttons:1}));
        window.dispatchEvent(new PointerEvent("pointerup"));
        setTimeout(()=>{
          document.querySelector("#undo").click();
          if (document.querySelector("[data-wave]").value !== "0...") throw Error("Undo failed");
          document.querySelector("#redo").click();
          const click=id=>document.getElementById(id).click();
          click("select");
          const pick=(n,shiftKey=false)=>document.querySelectorAll("aside button")[n].dispatchEvent(new MouseEvent("click",{shiftKey}));
          pick(0);pick(1,true);
          if(!document.querySelector("nav span").textContent.includes("Δ 1"))throw Error("measure");
          click("copy");pick(2);click("paste");
          if(document.querySelector("[data-wave]").value!=="1111")throw Error("paste");
          click("undo");click("select");
          const group=document.querySelector("details");group.open=false;
          const search=document.querySelector("input[type=search]");search.value="clk";click("find");
          if(!group.open||document.activeElement.value!=="clk")throw Error("search");
        },220);
      }
      else {
        const range = document.querySelector("aside input");
        range.value = "4";
        range.dispatchEvent(new Event("input"));
        range.dispatchEvent(new Event("change"));
      }
      setTimeout(() => document.querySelector("#apply").click(), 350);
    }, 250);
  } else {
    const result = JSON.parse(m.text);
    if(result.signal?.length===200){
      if(document.querySelector("img").naturalWidth&&result.signal[199].wave.at(-1)==="x"&&result.signal[198].wave.at(-1)===".")document.title="pass";
      return;
    }
    const ok = result.signal ? result.signal[0][1].wave === "111." :
      result.reg.map(row => row.bits).join(",") === "4,4";
    if (ok && document.querySelector("img").naturalWidth) document.title = "pass";
  }
}});
</script><script src="${pathToFileURL(path.resolve(process.argv[2]??"out/wave-form.js")).href}"></script>`);
    const dom = execFileSync(chrome, ["--headless", "--no-first-run", "--disable-background-networking",
      "--host-resolver-rules=MAP * ~NOTFOUND", "--user-data-dir=" + path.join(root,"profile"),
      "--virtual-time-budget=3500", "--dump-dom", pathToFileURL(page).href],
    { encoding: "utf8", timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
    assert.ok(dom.includes("<title>pass</title>"), "Wave form failed: " + JSON.stringify(initial).slice(0,150));
  }
  console.log("Waveform grid, 200 × 5000 last cell and register boundary passed");
} finally { await rm(root, {recursive:true,force:true,maxRetries:4}); }
