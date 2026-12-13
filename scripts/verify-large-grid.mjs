import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const chrome = process.env.CHROME_PATH ?? (process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const root = await mkdtemp(path.join(os.tmpdir(), "one-grid-"));
try {
  const page=path.join(root,"index.html");
  await writeFile(page,`<nav></nav><table></table><script>
window.onerror=e=>document.title=String(e);
const acquireVsCodeApi=()=>({postMessage(m){
  if(m.type==="ready"){
    const values=Array.from({length:3125},(_,r)=>Array.from({length:64},(_,c)=>r+"-"+c));
    window.postMessage({values,zh:true},"*");
    setTimeout(()=>{
      const rows=document.querySelector("table").rows;
      if(rows.length!==3126||document.querySelectorAll("td input").length>1300)throw Error("virtual rows");
      const filter=document.querySelector("nav input:last-of-type");
      filter.value="3124-0";filter.dispatchEvent(new Event("input"));
      const first=rows[1].querySelector("input");
      first.focus();first.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown"}));
      const active=document.activeElement;
      if(active.value!=="3124-0")throw Error("last row");
      for(let i=0;i<63;i++)document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Tab"}));
      if(document.activeElement.value!=="3124-63")throw Error("last column");
      document.activeElement.value="corner";document.activeElement.dispatchEvent(new Event("input"));
      active.value="updated";active.dispatchEvent(new Event("input"));
      document.querySelector("button").click();
    },250);
  }else if(m.type==="apply"&&m.values[3124][63]==="corner"&&m.values[3124][0]==="updated"&&m.values[3123][0]==="3123-0")document.title="pass";
}});
</script><script src="${pathToFileURL(path.resolve("out/table-grid.js")).href}"></script>`);
  const dom=execFileSync(chrome,["--headless","--no-first-run","--disable-background-networking",
    "--host-resolver-rules=MAP * ~NOTFOUND","--user-data-dir="+path.join(root,"profile"),
    "--virtual-time-budget=2500","--dump-dom",pathToFileURL(page).href],{encoding:"utf8",maxBuffer:16*1024*1024,timeout:30000});
  assert.ok(dom.includes("<title>pass</title>"),dom.match(/<title>.*<\/title>/)?.[0]??"Grid interaction failed");
  console.log("200,000 cell grid and filtered keyboard navigation passed");
} finally {await rm(root,{recursive:true,force:true,maxRetries:4});}
