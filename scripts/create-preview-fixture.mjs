import {Worker} from "node:worker_threads";
import path from "node:path";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
const folder=path.resolve(".acceptance","preview-"+Date.now());
await mkdir(folder,{recursive:true});
const worker=new Worker(path.resolve("out/export-worker.cjs"));
const fixture=path.join(folder,"report.pdf");
try{
  const result=await new Promise((resolve,reject)=>{
    worker.once("error",reject);
    worker.on("message",async m=>{
      try{
        if(m.type==="resource-request"){
          assert.equal(m.method,"readAsset");
          const file=path.resolve(m.path);
          assert.ok(file.startsWith(path.resolve("assets")+path.sep));
          worker.postMessage({type:"resource-response",id:m.id,ok:true,data:await readFile(file)});
        }else if(m.type==="export-result"){
          if(!m.ok)reject(new Error(JSON.stringify(m.error)));
          else resolve(m.result);
        }
      }catch(e){reject(e);}
    });
    worker.postMessage({type:"export",id:1,source:{documentUri:"file:///example.md",documentVersion:1,
      markdown:"# 接口说明\n\n[表 1](#om-tab-1)\n\n<!-- pagebreak -->\n\n<a id=\"om-tab-1\"></a> **表 1**\n\n| Signal | Period |\n|---|---|\n| CLK | 10 ns |"},
      paper:{chapterFigures:true,numberHeadings:true,figureList:true,language:"zh"}});
  });
  assert.ok(result.typstSource.includes("表 1-1"));
  await writeFile(fixture,result.pdf);
  console.log(fixture);
}finally{await worker.terminate();}
