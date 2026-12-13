import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import path from "node:path";

const seconds=Number(process.argv[2]??300),root=process.argv[3]??"out";
assert.ok(Number.isFinite(seconds)&&seconds>=20);
const start=performance.now(),memory=[];
const launch=(file,maxOldGenerationSizeMb)=>new Worker(path.resolve(root,file),{resourceLimits:{maxOldGenerationSizeMb}});
const writing=launch("writing-worker.cjs",256),pdf=launch("export-worker.cjs",512);
async function send(worker,msg){
  const result=once(worker,"message",{signal:AbortSignal.timeout(10000)});
  worker.postMessage(msg);return (await result)[0];
}
let i=0,peak=0;
const body="## Heading\n\n- [ ] task\n\nCheck 25 MHz and [example](other.md)\n\n".repeat(60);
try{
  while(performance.now()-start<seconds*1000){
    const source="# Sample "+(++i)+"\n\n"+body;
    const [items,reply]=await Promise.all([
      send(writing,{action:"batch",source:"",options:{texts:[source,source.replace("Sample","Test")]}}),
      send(pdf,{type:"export",id:i,sourceOnly:true,source:{markdown:source,documentVersion:i,documentUri:"file:///probe.md"},paper:{}})
    ]);
    assert.equal(items[0].headings[0].text,"Sample "+i);
    assert.equal(items[1].tasks.length,60);
    assert.equal(reply.ok,true,JSON.stringify(reply.error));
    assert.ok(reply.result.typstSource.includes("Sample "+i));
    const rss=process.memoryUsage.rss()/1048576;
    peak=Math.max(peak,rss);
    if(i%50===0)memory.push(rss);
    if(i%500===0)console.log(i,Math.round(rss),"MiB");
    await delay(25);
  }
  const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
  const n=Math.max(1,Math.floor(memory.length/4));
  const growth=median(memory.slice(-n))-median(memory.slice(n,n*2));
  console.log({seconds,iterations:i,peakRssMiB:peak,medianRssDeltaMiB:growth});
  assert.ok(memory.length>=4&&peak<768&&growth<80);
}finally{await Promise.all([writing.terminate(),pdf.terminate()]);}
