import {Worker} from "node:worker_threads";
import path from "node:path";
import * as vscode from "vscode";

const idle:Worker[]=[];
let expiry:NodeJS.Timeout|undefined;
export function disposeStats(){
  clearTimeout(expiry);
  for(const worker of idle.splice(0))void worker.terminate();
}

async function stamps(root:string,files:string[],token:vscode.CancellationToken){
  const worker=idle.pop()??new Worker(path.join(__dirname,"stat-worker.cjs"),{resourceLimits:{maxOldGenerationSizeMb:32}});
  const forget=()=>{const index=idle.indexOf(worker);if(index>=0)idle.splice(index,1);};
  let cancel:vscode.Disposable|undefined;
  let timer:NodeJS.Timeout|undefined;
  let reuse=false;
  try{
    const list=await new Promise<string[]>((resolve,reject)=>{
      worker.once("message",resolve);
      worker.once("error",reject);
      worker.once("exit",()=>reject(Error("Stat worker exited")));
      cancel=token.onCancellationRequested(()=>reject(new vscode.CancellationError()));
      timer=setTimeout(()=>reject(Error("Index metadata timed out")),30000);
      worker.postMessage({root,files});
    });
    reuse=true;
    return list;
  }finally{
    cancel?.dispose();
    clearTimeout(timer);
    for(const event of ["message","error","exit"])worker.removeAllListeners(event);
    worker.once("error",forget);
    worker.once("exit",forget);
    if(reuse&&idle.length<4){
      idle.push(worker);
      worker.unref();
      clearTimeout(expiry);
      expiry=setTimeout(disposeStats,15000);
      expiry.unref();
    }else void worker.terminate();
  }
}
let busy=false;
export async function readStamps(root:string,files:string[],token:vscode.CancellationToken){
  if(files.length<2048||busy)return;
  if(token.isCancellationRequested)throw new vscode.CancellationError();
  busy=true;
  try{
    const width=Math.ceil(files.length/4);
    const chunks=await Promise.allSettled([0,1,2,3].map(i=>stamps(root,files.slice(i*width,(i+1)*width),token)));
    return chunks.flatMap(chunk=>{
      if(chunk.status==="rejected")throw chunk.reason;
      return chunk.value;
    });
  }finally{busy=false;}
}
