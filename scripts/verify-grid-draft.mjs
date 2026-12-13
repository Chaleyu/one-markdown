import {build} from "esbuild";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
let close,reveals=0;
let handle,document={version:1,getText:()=>"| A | B |\n|---|---|\n| 1 | 2 |",offsetAt:()=>2},editor={document,selections:[{}],selection:{active:{}}},prompts=0,opened=[];
const vscode={workspace:undefined,window:{createWebviewPanel(){return {reveal(){reveals++},onDidDispose(cb){close=cb},dispose(){close?.()},webview:{asWebviewUri:()=>'',onDidReceiveMessage(fn){handle=fn},postMessage(msg){opened.push(msg.values[1][0]);return undefined}}}},showInformationMessage(){return ++prompts===2?"Restore":undefined}},ViewColumn:{Beside:2},Uri:{joinPath(){}},l10n:{t:x=>x},env:{language:'en'}};
const m={exports:{}},code=(await build({entryPoints:["src/extension/grid.ts"],platform:"node",format:"cjs",bundle:true,external:['vscode','./table-editing-service'],write:false})).outputFiles[0].text;
new Function('module','require',code)(m,n=>n==='vscode'?vscode:n==='./table-editing-service'?{activeSourceEditor:()=>editor}:require(n));
for(let i=0;i<3;i++){
 await m.exports.openGrid({});
 await handle({type:"ready"});
 if(!i)await handle({type:"cell",r:1,c:0,value:"Edited"});
 if(!i)await m.exports.openGrid({});
 close();
}
assert.equal(reveals,1);
assert.equal(prompts,2);
assert.equal(opened.at(-1),"Edited");
console.log("Dismissal retains the recoverable draft");

const storage=new Map();
const context={secrets:{
  async store(k,v){storage.set(k,v)},async get(k){return storage.get(k)},async delete(k){storage.delete(k)}
}};
vscode.workspace={getConfiguration:()=>({get:()=>true})};
vscode.window.showInformationMessage=()=>"Restore";
editor.document={...document,uri:{scheme:"file",toString:()=>"file:///test.md"}};
await m.exports.openGrid(context);
await handle({type:"ready"});
await handle({type:"cell",r:1,c:0,value:"Persistent"});
close();
assert.equal(storage.size,1);
for(const changed of [true,false]){
  editor.document={...editor.document,version:4,getText:()=>document.getText()+(changed?"\n\nDifferent":"")};
  await m.exports.openGrid(context);
  await handle({type:"ready"});
  assert.equal(opened.at(-1),changed?"1":"Persistent");
  if(!changed)await handle({type:"discard"});
}
assert.equal(storage.size,0);
console.log("Draft restore, changed document rejection and discard passed");
