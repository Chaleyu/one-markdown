import assert from "node:assert/strict";
import path from "node:path";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {MockTextDocument,MockUri,createVscodeMock,loadCjs} from "./measure-utils.mjs";

const seconds=Number(process.argv[2]??600);
assert.ok(Number.isFinite(seconds)&&seconds>=20);
const root=await mkdtemp(path.join(tmpdir(),"pdf-soak-"));
const extension=path.resolve(process.argv[3]??".");
const uri=MockUri.file(path.join(root,"sample.md"));
const documents=[];
const harness=createVscodeMock({workspaceRoot:root,documents});
const {ExportHost}=loadCjs(path.join(extension,"out/export-host.cjs"));
const host=new ExportHost({extensionUri:MockUri.file(extension)},()=>{});
const start=performance.now(),rss=[],samples=[];
let peak=0,count=0;
const timer=setInterval(()=>{peak=Math.max(peak,process.memoryUsage.rss()/1048576);},50);
try{
  while(performance.now()-start<seconds*1000){
    const source="# Run "+(++count)+"\n\n"+("## Section\n\nHello **world** 中文 $x^2$\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n").repeat(16);
    const doc=harness.state.documents[0]=new MockTextDocument(uri,source);
    const result=await host.exportPdf(doc);
    const pdf=Buffer.from(result.pdf);
    assert.equal(pdf.subarray(0,5).toString(),"%PDF-");
    assert.ok(pdf.subarray(-64).includes("%%EOF"));
    assert.ok(result.typstSource.includes("Run "+count));
    const memory=process.memoryUsage.rss()/1048576;
    rss.push(memory);
    if(count%100===0){samples.push(Math.round(memory));console.log(count,Math.round(memory),"MiB");}
  }
  const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
  const n=Math.floor(rss.length/4);
  const growth=median(rss.slice(-n))-median(rss.slice(n,n*2));
  console.log(JSON.stringify({seconds,count,peakHostMiB:peak,medianDeltaMiB:growth,samples}));
  assert.ok(n>=4&&peak<768&&growth<80);
}finally{
  clearInterval(timer);
  await host.dispose();
  await rm(root,{recursive:true,force:true});
}
