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
    window.postMessage({values:[["A","B"],["1","2"],["3","4"]],zh:true},"*");
    setTimeout(()=>{
      const clip=new DataTransfer();
      clip.setData("text/plain","x\\ty\\r\\nu\\tv");
      document.querySelectorAll("td input")[2].dispatchEvent(new ClipboardEvent("paste",{clipboardData:clip}));
      if(document.querySelectorAll("td input.selected").length!==4)throw Error("paste");
      document.querySelectorAll("button")[1].click();
      if(document.querySelectorAll("td input")[2].value!=="1")throw Error("undo");
      document.querySelectorAll("button")[2].click();
      if(document.querySelectorAll("td input")[2].value!=="x")throw Error("redo");
      const cells=()=>document.querySelectorAll("td input");
      cells()[2].focus();
      cells()[5].dispatchEvent(new MouseEvent("mousedown",{shiftKey:true}));
      const copy=new DataTransfer();
      cells()[2].dispatchEvent(new ClipboardEvent("copy",{bubbles:true,cancelable:true,clipboardData:copy}));
      if(copy.getData("text/plain")!=="x\\ty\\nu\\tv")throw Error("copy");
      const filter=[...document.querySelectorAll("nav input")].at(-1);
      filter.value="v";filter.dispatchEvent(new Event("input"));
      if(!cells()[2].closest("tr").hidden||cells()[4].closest("tr").hidden)throw Error("filter");
      filter.value="A";filter.dispatchEvent(new Event("input"));
      const filtered=new DataTransfer();filtered.setData("text/plain","p\\nq");
      cells()[1].dispatchEvent(new ClipboardEvent("paste",{clipboardData:filtered}));
      if(cells()[1].value!=="B")throw Error("overflow");
      filter.value="v";filter.dispatchEvent(new Event("input"));
      cells()[1].dispatchEvent(new ClipboardEvent("paste",{clipboardData:filtered}));
      filter.dispatchEvent(new KeyboardEvent("keydown",{key:"z",ctrlKey:true,bubbles:true}));
      if(cells()[3].value!=="y"||cells()[5].value!=="q")throw Error("hidden row or undo");
      document.querySelectorAll("button")[1].click();
      filter.value="";filter.dispatchEvent(new Event("input"));
      document.querySelectorAll("td i")[2].dispatchEvent(new DragEvent("dragstart"));
      cells()[4].closest("td").dispatchEvent(new DragEvent("drop"));
      if(cells()[4].value!=="x")throw Error("fill");
      document.querySelectorAll("button")[1].click();
      filter.value="x";filter.dispatchEvent(new Event("input"));
      cells()[2].focus();cells()[2].value="z";cells()[2].dispatchEvent(new Event("input"));
      cells()[3].focus();const pair=new DataTransfer();pair.setData("text/plain","a\\tb");
      cells()[2].dispatchEvent(new ClipboardEvent("paste",{clipboardData:pair}));
      if(cells()[2].value!=="a"||cells()[4].value!=="u")throw Error("edited filter row");
      filter.value="";filter.dispatchEvent(new Event("input"));
      document.querySelectorAll("button")[1].click();
      document.querySelectorAll("button")[1].click();
      const columns=document.querySelectorAll("th input");
      columns[0].value="u";columns[0].dispatchEvent(new Event("input"));
      cells()[0].focus();cells()[0].dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown"}));
      if(document.activeElement!==cells()[4])throw Error("keyboard");
      columns[0].value="";columns[0].dispatchEvent(new Event("input"));
      const keys=document.querySelector("nav input");
      keys.value="1,-2";
      [...document.querySelectorAll("button")].find(b=>b.textContent==="多列排序").click();
      if(cells()[2].value!=="u")throw Error("column sort");
      document.querySelectorAll("button")[1].click();
      const transpose=[...document.querySelectorAll("button")].find(b=>b.textContent.includes("转置"));
      transpose.click();
      if(document.querySelectorAll("td input")[1].value!=="x")throw Error("transpose");
      document.querySelectorAll("button")[1].click();
      document.querySelector('[placeholder="查找"]').value="x";
      document.querySelector('[placeholder="替换为"]').value="abc";
      const click=text=>[...document.querySelectorAll("button")].find(b=>b.textContent===text).click();
      click("查找");if(document.querySelectorAll(".marked").length!==1)throw Error("find");
      click("替换可见行");if(cells()[2].value!=="abc")throw Error("replace");
      click("撤销");
      cells()[2].focus();
      document.querySelector('[placeholder="下拉值，逗号分隔"]').value="a,b,a";
      click("设置列选项");
      if(cells()[2].list?.options.length!==2||cells()[0].list)throw Error("dropdown");
      click("撤销");if(cells()[2].list)throw Error("undo choices");
      const header=document.querySelectorAll("th");
      header[1].dispatchEvent(new DragEvent("dragstart"));
      header[2].dispatchEvent(new DragEvent("drop"));
      document.querySelector("button").click();
    },250);
  }else if(m.type==="apply" && JSON.stringify(m.values)==='[["B","A"],["y","x"],["v","u"]]'&&m.order.join()==="1,0") document.title="pass";
}});
</script><script src="${pathToFileURL(path.resolve("out/table-grid.js")).href}"></script>`);
  const dom=execFileSync(chrome,["--headless","--no-first-run","--disable-background-networking",
    "--host-resolver-rules=MAP * ~NOTFOUND","--user-data-dir="+path.join(root,"profile"),
    "--virtual-time-budget=2500","--dump-dom",pathToFileURL(page).href],{encoding:"utf8",timeout:30000});
  assert.ok(dom.includes("<title>pass</title>"),dom.match(/<title>.*<\/title>/)?.[0]??"Grid interaction failed");
  console.log("Grid selection, TSV paste and column drag passed");
} finally {await rm(root,{recursive:true,force:true,maxRetries:4});}
