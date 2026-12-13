import {build} from "esbuild";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import path from "node:path";
const require=createRequire(import.meta.url);
let handle,inserted,provider,update,enabled=false;
const doc={version:1,uri:{fsPath:path.resolve("example.md")},getText:()=>" $x$ ",lineAt:()=>({text:"a $x$ b"})};
const editor={document:doc,selections:[{}],selection:{start:{line:0,character:1},end:{line:0,character:6}},
  edit(fn){fn({replace(_selection,value){inserted=value;}});return true;}};
const api={
  Disposable:class {static from(){}},
  DocumentDropOrPasteEditKind:{Empty:{append:()=>({})}},
  DocumentPasteEdit:class {constructor(insertText){this.insertText=insertText;}},
  WorkspaceEdit:class {createFile(file,options){this.file=file;this.options=options;}},
  Uri:{file:x=>x,joinPath:()=>""},env:{language:"en"},ViewColumn:{Beside:2},
  window:{visibleTextEditors:[editor],createWebviewPanel:()=>({dispose(){},webview:{
    asWebviewUri:()=>"",onDidReceiveMessage(fn){handle=fn;}
  }})},
  workspace:{isTrusted:true,getConfiguration:()=>({get:(key,fallback)=>key==="images.pasteCompressed"?enabled:fallback}),
    onDidChangeConfiguration(fn){update=()=>fn({affectsConfiguration:()=>true});},onDidChangeWorkspaceFolders(){}},
  languages:{registerDocumentPasteEditProvider(_selector,p){provider=p;return {dispose(){provider=undefined;}};}}
};
async function load(file){
  const code=await build({entryPoints:["src/extension/"+file+".ts"],platform:"node",format:"cjs",bundle:true,
    external:["vscode","./table-editing-service"],write:false});
  const module={exports:{}};
  new Function("module","require",code.outputFiles[0].text)(module,id=>id==="vscode"?api:
    id==="./table-editing-service"?{activeSourceEditor:()=>editor}:require(id));
  return module.exports;
}
const {formula}=await load("formula");
for(const block of [true,false]){
  formula({});
  await handle({type:"apply",value:"y",block});
  assert.equal(inserted,block?" \n$$\ny\n$$\n ":" $y$ ");
}
const {registerImagePaste}=await load("convert-images");
registerImagePaste();
assert.equal(provider,undefined);
enabled=true;update();
const png=await readFile("assets/typst/sample.png");
const paste=()=>provider.provideDocumentPasteEdits(doc,[{}],{get:()=>({asFile:()=>({data:()=>png})})},{},{});
const [edit]=await paste();
assert.match(edit.insertText,/^!\[\]\(image-[0-9a-f]+\.png\)$/);
assert.equal(edit.additionalEdit.options.overwrite,false);
assert.ok(edit.additionalEdit.options.contents.length<=png.length);
api.workspace.isTrusted=false;
assert.equal(await paste(),undefined);
enabled=false;update();assert.equal(provider,undefined);
console.log("Formula selection boundaries and opt-in trusted PNG paste passed");
