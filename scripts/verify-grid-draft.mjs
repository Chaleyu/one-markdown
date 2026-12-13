import {build} from "esbuild";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
let handle,document={version:1,getText:()=>"| A | B |\n|---|---|\n| 1 | 2 |",offsetAt:()=>2},editor={document,selections:[{}],selection:{active:{}}},prompts=0,opened=[];
const vscode={window:{createWebviewPanel(){return {dispose(){},webview:{asWebviewUri:()=>'',onDidReceiveMessage(fn){handle=fn},postMessage(msg){opened.push(msg.values[1][0]);return handle({type:"draft",values:msg.values,order:[0,1]})}}}},showInformationMessage(){return ++prompts===2?"Restore":undefined}},ViewColumn:{Beside:2},Uri:{joinPath(){}},l10n:{t:x=>x},env:{language:'en'}};
const m={exports:{}},code=(await build({entryPoints:["src/extension/grid.ts"],platform:"node",format:"cjs",bundle:true,external:['vscode','./table-editing-service'],write:false})).outputFiles[0].text;
new Function('module','require',code)(m,n=>n==='vscode'?vscode:n==='./table-editing-service'?{activeSourceEditor:()=>editor}:require(n));
for(let i=0;i<3;i++){
 await m.exports.openGrid({});
 await handle({type:"ready"});
 if(!i)await handle({type:"draft",values:[['A','B'],['Edited','2']],order:[0,1]});
}
assert.equal(prompts,2);
assert.equal(opened.at(-1),"Edited");
console.log("Dismissal retains the recoverable draft");
