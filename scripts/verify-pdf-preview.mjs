import {readFile, writeFile, mkdtemp, rm} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const chrome=process.env.CHROME_PATH ?? (process.platform==="darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const temp=await mkdtemp(path.join(os.tmpdir(),"om-preview-"));
try {
  const page=path.join(temp,"test.html");
  const bytes=await readFile(process.argv[2]);
  const script=await readFile(process.env.ONE_MARKDOWN_PREVIEW??"out/pdf-preview.mjs");
  await writeFile(page,`<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src blob: data:; font-src blob: data:; script-src 'nonce-test'">
<nav></nav><canvas></canvas><script nonce="test">
const sync=${process.argv[3]==="sync"};
let sourceLine;
if(sync)window.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),16);
window.acquireVsCodeApi=()=>({postMessage(m){
 if(m.type==="cursor"){window.postMessage({type:"cursor",line:6},"*");return;}
 if(m.type==="source"){sourceLine=m.line;return;}
 window.postMessage({headings:sync?[{text:"First",line:0},{text:"Second",line:6}]:[],pdf:Uint8Array.from(atob("${bytes.toString("base64")}"),c=>c.charCodeAt(0)).buffer},"*")}});
window.onerror=e=>document.title=String(e);
if(sync){
 setTimeout(()=>[...document.querySelectorAll("button")].find(b=>b.textContent==="Go to cursor").click(),1300);
 setTimeout(()=>[...document.querySelectorAll("button")].find(b=>b.textContent==="Show source").click(),2300);
}
setTimeout(()=>{
  const c=document.querySelector("canvas");
  if(sync && sourceLine!==6)return;
  if(!document.querySelector("output")?.textContent.startsWith(sync?"2 / ":"1 / "))return;
  const pixels=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
  if(pixels.some((v,i)=>i%4===0 && v<160))document.title="pass";
},3000);
if(sync){
 const click=title=>[...document.querySelectorAll("button")].find(b=>b.textContent===title).click();
 setTimeout(()=>{
   if(document.title!=="pass")return;
   document.title="searching";
   document.querySelector("input").value="First";
   click("Find next");
 },3100);
 setTimeout(()=>{
   if(document.title==="searching"&&/1 [/] 2 · [1-9]/.test(document.querySelector("output").textContent))click("Continuous");
 },3600);
 setTimeout(()=>{
   if(document.querySelectorAll("main div[data-page]").length===2&&document.querySelector("canvas").hidden)document.title="pass";
 },4100);
}
</script><script type="module" nonce="test" src="data:text/javascript;base64,${script.toString("base64")}"></script>`);
  const dom=execFileSync(chrome,["--headless","--no-first-run","--disable-background-networking",
    "--host-resolver-rules=MAP * ~NOTFOUND","--user-data-dir="+path.join(temp,"profile"),
    "--virtual-time-budget=4500","--dump-dom",pathToFileURL(page).href],{encoding:"utf8",timeout:30000,maxBuffer:32*1024*1024});
  assert.ok(dom.includes("<title>pass</title>"),dom.match(/<nav>.*<\/nav>/)?.[0] || "No preview");
  console.log("Offline PDF canvas passed");
}finally{await rm(temp,{recursive:true,force:true,maxRetries:4});}
