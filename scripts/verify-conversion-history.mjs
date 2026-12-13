import {build} from "esbuild";
import {createRequire} from "node:module";
import {mkdtemp,writeFile,rm,readFile} from "node:fs/promises";
import path from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
const root=await mkdtemp(path.join(tmpdir(),"om-history-")),require=createRequire(import.meta.url);
const state=new Map(),secrets=new Map(),moved=[];
let message,closed,confirm;
const uri=fsPath=>({scheme:"file",fsPath});
const inputs=["a.png","b.png","c.png"].map(n=>uri(path.join(root,n)));
const api={Uri:{file:uri,joinPath:()=>""},ViewColumn:{Beside:2},env:{language:"en"},
 workspace:{isTrusted:true,fs:{async delete(u,opts){assert.equal(opts.useTrash,true);assert.equal(opts.recursive,false);moved.push(u.fsPath);}}},
 window:{showOpenDialog(o){return o.canSelectFolders?[uri(root)]:inputs;},showInputBox:()=>"100",
 showInformationMessage(){},showWarningMessage:async (...args)=>confirm?.(...args),
 showQuickPick(items,o){if(o?.canPickMany)return items;return items.includes("Undo converted copies")?"Undo converted copies":items[0];},
 createWebviewPanel(){return {onDidDispose(fn){closed=fn;},dispose(){closed();},webview:{onDidReceiveMessage(fn){message=fn;},asWebviewUri:()=>"",postMessage:()=>true}};}}};
const context={workspaceState:{get:k=>state.get(k),update:(k,v)=>state.set(k,v)},
 secrets:{get:k=>secrets.get(k),store:(k,v)=>secrets.set(k,v),delete:k=>secrets.delete(k)}};
const code=(await build({entryPoints:["src/extension/convert-images.ts"],bundle:true,platform:"node",format:"cjs",external:["vscode"],write:false})).outputFiles[0].text;
function load(){const mod={exports:{}};new Function("module","require",code)(mod,key=>key==="vscode"?api:require(key));return mod.exports;}
const records=()=>JSON.parse([...secrets.values()][0]);
try{
 for(const input of inputs)await writeFile(input.fsPath,"original");
 await load().convertImages(context);
 await message({index:-1});
 for(let i=0;i<3;i++)await message({index:i,bytes:new Uint8Array([1,2,i]).buffer});
 assert.equal(records()[0].outputs.length,3);
 assert.equal(JSON.stringify([...state]).includes(root),false);
 const [a,b,c]=records()[0].outputs;
 await writeFile(a.file,"changed");
 confirm=async()=>undefined;
 await load().conversionHistory(context);
 assert.deepEqual(moved,[]);
 confirm=async()=>{await writeFile(b.file,"changed while prompting");return "Move to Trash";};
 await load().conversionHistory(context);
 assert.deepEqual(moved,[c.file]);
 assert.equal(records()[0].outputs.length,2);
 for(const input of inputs)assert.equal(await readFile(input.fsPath,"utf8"),"original");
 console.log("Recovery after module reload, cancel, changed copies, Trash-only and originals passed");
}finally{await rm(root,{recursive:true,force:true});}
