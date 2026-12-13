import assert from "node:assert/strict";
import {Worker} from "node:worker_threads";
import path from "node:path";
import {once} from "node:events";
const worker=new Worker(path.resolve(process.argv[2]??"out/export-worker.cjs"),{resourceLimits:{maxOldGenerationSizeMb:512}});
const sample="Technical reference. ".repeat(48)+"\n\n";
const size=10*1024*1024;
try{
  for(const n of [size,size+1]){
    const markdown=sample.repeat(Math.ceil(n/sample.length)).slice(0,n);
    worker.postMessage({type:"export",id:n,sourceOnly:true,source:{markdown,documentVersion:1,documentUri:"file:///probe.md"},paper:{}});
    const [reply]=await once(worker,"message",{signal:AbortSignal.timeout(60000)});
    assert.equal(reply.ok,n===size,JSON.stringify(reply.error));
    if(reply.ok)assert.ok(reply.result.typstSource.length>10000000);
    else assert.match(reply.error.message,/byte limit/);
  }
  console.log("10 MiB conversion and overflow rejection passed");
}finally{await worker.terminate();}
