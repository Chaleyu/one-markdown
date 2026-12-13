import {createVscodeMock,loadCjs,MockUri} from "./measure-utils.mjs";
import {buildSync} from "esbuild";
import {mkdtemp,writeFile,rm,realpath,symlink,mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";
const root=await realpath(await mkdtemp(path.join((await import("node:os")).tmpdir(),"limits-")));
const mock=createVscodeMock({workspaceRoot:root,documents:[]});
const api=mock.vscode;
api.l10n={t:s=>s};
api.workspace.isTrusted=true;
api.RelativePattern=class {};
const token={isCancellationRequested:false,onCancellationRequested(){return {dispose(){}}}};
const files=Array.from({length:10001},(_,i)=>MockUri.file(path.join(root,i+".md")));
api.workspace.findFiles=async(a,b,max)=>files.slice(0,max);
const {scanWorkspace,ExplorerIndex}=loadCjs(path.resolve("out/resource-commands.cjs"));
try{
await assert.rejects(scanWorkspace(root,token),/10000/);
console.log("10001 file listing safely rejected");
const total=process.env.OM_SCALE==="5000"?5000:10000;
files.length=total;
for(let j=0;j<files.length;j+=64)await Promise.all(files.slice(j,j+64).map((file,i)=>writeFile(file.fsPath,"# Sample "+(j+i)+"\n\n- [ ] Task")));
for(const key of ["cold","hot","update"]){
 if(key==="update")await writeFile(files[0].fsPath,"# Changed");
 const start=performance.now();
 const records=await scanWorkspace(root,token);
 assert.equal(records.length,total);
 assert.equal(records[0].entry.headings[0].text,key==="update"?"Changed":"Sample 0");
 console.log(key,records.length,Math.round(performance.now()-start),"ms");
}
const timings=[];
for(let i=0;i<9;i++){
  const n=(i*997+1)%total;
  await writeFile(files[n].fsPath,"# Revised "+i);
  const start=performance.now();
  const records=await scanWorkspace(root,token);
  timings.push(performance.now()-start);
  assert.equal(records[n].entry.headings[0].text,"Revised "+i);
}
console.log("Full update ms",timings.map(n=>n.toFixed(2)).join(", "), "median",timings.sort((a,b)=>a-b)[4].toFixed(2));
const index=new ExplorerIndex();
await index.read(root,token);
for(const key of ["hot","update"]){
 if(key==="update"){await writeFile(files[1].fsPath,"# Updated");index.invalidate(files[1].fsPath);}
 const start=performance.now(),entries=await index.read(root,token);
 if(key==="update")assert.equal(entries[1].entry.headings[0].text,"Updated");
 console.log("Explorer",key,entries.length,(performance.now()-start).toFixed(2),"ms");
}
const original=files[0];
await mkdir(path.join(root,"real"));
await writeFile(path.join(root,"real","a.md"),"content");
await symlink(path.join(root,"real"),path.join(root,"alias"),"dir");
await symlink(original.fsPath,path.join(root,"link.md"));
for(const name of ["link.md","alias/a.md"]){
 files[0]=MockUri.file(path.join(root,name));
 await assert.rejects(scanWorkspace(root,token),/Document changed/);
}
files[0]=original;
console.log("File and directory symlink rejection passed");
buildSync({entryPoints:["src/document/wave-form.ts","src/document/chinese-hints.ts"],platform:"node",bundle:true,outdir:root,outExtension:{".js":".cjs"}});
const {parseWaveForm}=loadCjs(path.join(root,"wave-form.cjs"));
const {proseHints}=loadCjs(path.join(root,"chinese-hints.cjs"));
const model=JSON.stringify({signal:Array.from({length:100},(_,i)=>({name:"sig"+i,wave:"0"+".".repeat(999)}))});
assert.equal(parseWaveForm(model).signal.length,100);
console.log("100 × 1000 wave model parsed",model.length);
assert.equal(proseHints("x".repeat(10*1024*1024),[]).length,0);
console.log("10 MiB hints skip passed");
}finally{await rm(root,{recursive:true,force:true})}
