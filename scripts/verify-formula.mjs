import {execFileSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const dir=await mkdtemp(tmpdir()+"/formula-");
try{
  await writeFile(dir+"/index.html",`<!doctype html><nav></nav><textarea></textarea><input type="checkbox"><button id="apply"></button><article></article>
  <script>
  function acquireVsCodeApi(){return {postMessage(m){
    if(m.type==="ready"){
      window.postMessage({text:"$$x$$",zh:false},"*");
      setTimeout(()=>{
        if(!document.querySelector("math")||!document.querySelector("input[type=checkbox]").checked)return;
        const press=s=>[...document.querySelectorAll("button")].find(b=>b.textContent===s).click();
        press("Edit matrix");
        const cells=document.querySelectorAll("td input");if(cells.length!==4)throw Error("matrix cells");
        cells[1].value="7";document.querySelector("textarea").select();press("Insert matrix");
        if(!document.querySelector("textarea").value.includes("1&7"))throw Error("matrix value");
        document.querySelector("textarea").select();
        [...document.querySelectorAll("button")].find(b=>b.textContent==="Insert sized matrix").click();
        if(document.querySelectorAll("mtd").length===4)document.querySelector("#apply").click();
      },100);
    }else if(m.block&&m.value.includes("bmatrix"))document.title="Passed";
  }}}
  </script><script src="${pathToFileURL(process.argv[2]??"out/formula.js")}"></script>`);
  const html=execFileSync(process.env.CHROME_PATH??(process.platform==="darwin"?"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome":"google-chrome"),
    ["--headless","--disable-gpu","--user-data-dir="+dir+"/profile","--virtual-time-budget=1000","--dump-dom",pathToFileURL(dir+"/index.html").href],{encoding:"utf8"});
  assert.match(html,/<title>Passed<\/title>/);
  console.log("Equation preview and matrix insertion passed");
}finally{await rm(dir,{recursive:true,force:true});}
