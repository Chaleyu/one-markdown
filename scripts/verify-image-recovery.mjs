// Exercise the packaged command against temporary files and a simulated partial workspace edit.
import assert from "node:assert/strict";
import {mkdir,mkdtemp,writeFile,rm,readFile} from "node:fs/promises";
import path from "node:path";
import {createVscodeMock,loadCjs,MockUri} from "./measure-utils.mjs";

await mkdir(".acceptance",{recursive:true});
const root=await mkdtemp(path.resolve(".acceptance/image-recovery-"));
const {vscode:api,state}=createVscodeMock({workspaceRoot:root});
const source="![chart](old.png)";
const docs=["one.md","two.md"].map(file=>({
  uri:MockUri.file(path.join(root,file)),text:source,
  getText(){return this.text;},positionAt(offset){return offset;}
}));
state.documents=docs;
api.l10n={t:message=>message};
api.RelativePattern=class {};
api.ProgressLocation={Notification:15};
api.CancellationError=class extends Error {};
api.Range=class {constructor(start,end){this.start=start;this.end=end;}};
api.WorkspaceEdit=class {
  changes=[];
  get size(){return this.changes.length;}
  replace(uri,range,text){this.changes.push({uri,range,text});}
  renameFile(){this.rename=true;}
};
api.window.withProgress=(_,task)=>task({},{isCancellationRequested:false,onCancellationRequested(){return {dispose(){}};}});
api.window.showQuickPick=items=>items[0];
api.window.showInputBox=()=>"new";
api.window.showWarningMessage=()=>"Rename image";
api.workspace.isTrusted=true;
api.workspace.findFiles=async()=>docs.map(doc=>doc.uri);
api.workspace.openTextDocument=async uri=>docs.find(doc=>doc.uri.fsPath===uri.fsPath);
const host=loadCjs(path.resolve(process.argv[2]??"out/resource-commands.cjs"));
try{
  await writeFile(path.join(root,"old.png"),"original");
  for(const doc of docs)await writeFile(doc.uri.fsPath,source);
  for(const conflict of [false,true]){
    const errors=[];
    api.window.showErrorMessage=message=>errors.push(message);
    let calls=0;
    api.workspace.applyEdit=async edit=>{
      calls++;
      const {uri,range,text}=edit.changes[0];
      const doc=await api.workspace.openTextDocument(uri);
      doc.text=doc.text.slice(0,range.start)+text+doc.text.slice(range.end);
      if(edit.rename){
        assert.equal(edit.changes.length,2);
        assert.equal(doc.text,"![chart](new.png)");
        if(conflict)doc.text+=" user edit";
        return false;
      }
      return true;
    };
    await host.runResourceCommand(docs[0],"renameImage");
    assert.match(errors.join(" "),conflict?/Rename interrupted/:/Original links retained/);
    assert.equal(calls,conflict?1:2);
    assert.equal(docs[0].text,conflict?"![chart](new.png) user edit":source);
    assert.equal(docs[1].text,source);
    assert.equal(await readFile(path.join(root,"old.png"),"utf8"),"original");
  }
  console.log("Partial image rename recovery and concurrent edit protection passed");
  const unused=MockUri.file(path.join(root,"unused.png"));
  await writeFile(unused.fsPath,"unused");
  api.workspace.findFiles=async()=>[...docs.map(doc=>doc.uri),unused,MockUri.file(path.join(root,"old.png"))];
  api.window.showQuickPick=(items,options)=>options.canPickMany?items:items[0];
  const removed=[];
  api.workspace.fs.delete=async(uri,options)=>removed.push([uri.fsPath,options]);
  for(const changed of [true,false]){
    const messages=[];
    api.window.showErrorMessage=message=>messages.push(message);
    api.window.showWarningMessage=async()=>{
      if(changed)await writeFile(unused.fsPath,"new contents");
      return "Move to Trash";
    };
    await host.runResourceCommand(docs[0],"images");
    if(changed){
      assert.match(messages.join(" "),/usage changed/);
      assert.deepEqual(removed,[]);
    }else{
      assert.deepEqual(messages,[]);
      assert.deepEqual(removed,[[unused.fsPath,{recursive:false,useTrash:true}]]);
    }
  }
  console.log("Image cleanup recheck and Trash-only request passed");
}finally{await rm(root,{recursive:true,force:true});}
