import {execFileSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const dir=await mkdtemp(tmpdir()+"/convert-images-");
try{
  await writeFile(dir+"/index.html",`<!doctype html><output></output><nav></nav><textarea></textarea><input type="checkbox"><button id="apply"></button><article></article>
  <script>
  function acquireVsCodeApi(){return {postMessage(m){
    if(m.index===-1){
      setInterval(()=>document.body.dataset.now=Date.now(),1);
      const canvas=document.createElement("canvas");
      canvas.width=80;canvas.height=40;
      window.convert=(index,crop)=>window.postMessage({index,crop,name:"sample",format:"webp",width:40,bytes:Uint8Array.from(atob(canvas.toDataURL().split(",")[1]),c=>c.charCodeAt(0)).buffer},"*");
      window.convert(0,"original");
    }else createImageBitmap(new Blob([m.bytes])).then(b=>{
      if(b.width!==40)return;
      if(m.index===0&&b.height===20)window.convert(1,"1:1");
      if(m.index===1&&b.height===40)document.title="Passed";
    });
  }}}
  </script><script src="${pathToFileURL(process.argv[2]??"out/convert-images.js")}"></script>`);
  const html=execFileSync(process.env.CHROME_PATH??(process.platform==="darwin"?"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome":"google-chrome"),
    ["--headless","--disable-gpu","--user-data-dir="+dir+"/profile","--virtual-time-budget=100000","--dump-dom",pathToFileURL(dir+"/index.html").href],{encoding:"utf8"});
  assert.match(html,/<title>Passed<\/title>/);
  console.log("WebP conversion, resizing and square crop passed");
}finally{await rm(dir,{recursive:true,force:true});}
