import {build} from "esbuild";
import {createRequire} from "node:module";
import {mkdtemp,writeFile,rm,readFile,readdir} from "node:fs/promises";
import path from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const root=await mkdtemp(path.join(tmpdir(),"om-output-")),require=createRequire(import.meta.url);
let message,closed,report;
const uri=fsPath=>({scheme:"file",fsPath});
const inputs=["a.png","b.png","c.png"].map(n=>uri(path.join(root,n)));
const api={Uri:{file:uri,joinPath:()=>""},ViewColumn:{Beside:2},env:{language:"en"},
 window:{showOpenDialog(o){return o.canSelectFolders?[uri(root)]:inputs;},showInputBox:()=>"100",
 showInformationMessage(_,options){report=options.detail;},
 showQuickPick(items){assert.deepEqual(items,["webp","jpeg","png"]);return "webp";},
 createWebviewPanel(){return {onDidDispose(fn){closed=fn;},dispose(){closed();},webview:{onDidReceiveMessage(fn){message=fn;},asWebviewUri:()=>"",postMessage:()=>true}};}}};
const code=(await build({entryPoints:["src/extension/convert-images.ts"],bundle:true,platform:"node",format:"cjs",external:["vscode"],write:false})).outputFiles[0].text;
function load(){const mod={exports:{}};new Function("module","require",code)(mod,key=>key==="vscode"?api:require(key));return mod.exports;}
try {
  for(const input of inputs)await writeFile(input.fsPath,"original");
  const convert=load().convertImages;
  async function batch(){
    await convert({});
    await message({index:-1});
    for(let i=0;i<3;i++)await message({index:i,bytes:new Uint8Array([1,2,i%2]).buffer});
  }
  await batch();
  const outputs=(await readdir(root)).filter(file=>file.endsWith(".webp"));
  assert.equal(outputs.length,2);
  assert.ok(report.includes("a → ") && report.includes("c → "));
  for(const file of outputs)await writeFile(path.join(root,file),"user edit");
  await batch();
  for(const file of outputs)assert.equal(await readFile(path.join(root,file),"utf8"),"user edit");
  for(const input of inputs)assert.equal(await readFile(input.fsPath,"utf8"),"original");
  console.log("Batch deduplication, exclusive output and original file preservation passed");
}finally{await rm(root,{recursive:true,force:true});}
