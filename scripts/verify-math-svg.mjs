import {Worker} from "node:worker_threads";
import assert from "node:assert/strict";
import path from "node:path";
import {once} from "node:events";
const worker=new Worker(path.resolve(process.argv[2]??"out/export-worker.cjs"),{workerData:{
  action:"formulaSvg",tex:"\\frac{\\RR}{2}",macros:{"\\RR":"x"},display:true}});
try{
  const [result]=await once(worker,"message",{signal:AbortSignal.timeout(15000)});
  assert.match(result.svg,/<svg/);
  assert.doesNotMatch(result.svg,/<script|<foreignObject|<image/i);
  console.log("Standalone equation SVG passed");
}finally{await worker.terminate();}
