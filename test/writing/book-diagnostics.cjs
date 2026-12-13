// Run inside a disposable VS Code Extension Test Host with an empty local workspace.
const assert=require("node:assert/strict"),vscode=require("vscode");
const delay=ms=>new Promise(r=>setTimeout(r,ms));
exports.run=async()=>{
 const ext=vscode.extensions.getExtension("chale.one-markdown");
 await ext.activate();
 const root=vscode.workspace.workspaceFolders[0].uri;
 const config=vscode.workspace.getConfiguration("oneMarkdown",root);
 const id="om-book-"+require("node:crypto").randomUUID();
 const names=[id+"-a.md",id+"-b.md"];
 const urls=names.map(n=>vscode.Uri.joinPath(root,n));
 const settings={"book.chapters":names,technicalDiagnostics:true,"diagnosticSeverity.publishing":"warning"};
 const original=Object.keys(settings).map(k=>[k,config.inspect(k)?.workspaceValue]);
 const created=[];
 try{
   for(const [i,url] of urls.entries()){
     await require("node:fs/promises").writeFile(url.fsPath,Buffer.from(i?"![b](b.png)":'<a id="om-fig-1"></a> **Figure 1**\n\n![a](a.png)'),{flag:"wx"});
     created.push(url);
   }
   for(const [key,value] of Object.entries(settings))await config.update(key,value,vscode.ConfigurationTarget.Workspace);
   const doc=await vscode.workspace.openTextDocument(urls[1]);
   await vscode.window.showTextDocument(doc);
   const issues=()=>vscode.languages.getDiagnostics(doc.uri).filter(d=>d.source==="One Markdown"&&d.code==="publishing");
   for(let i=0;i<30&&!issues().length;i++)await delay(200);
   assert.ok(issues().length);
   assert.equal(issues()[0].severity,vscode.DiagnosticSeverity.Warning);
   const actions=await vscode.commands.executeCommand("vscode.executeCodeActionProvider",doc.uri,issues()[0].range,"quickfix");
   const fix=actions.find(a=>a.edit&&/同步本文|Update all captions/.test(a.title));
   assert.ok(fix,"chapter quick fix");
   assert.ok(await vscode.workspace.applyEdit(fix.edit));
   assert.match(doc.getText(),/\*\*(Figure|图) 2\*\*/);
   await delay(1300);assert.equal(issues().length,0);
   await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
 }finally{
   for(const [key,value] of original)await config.update(key,value,vscode.ConfigurationTarget.Workspace);
   for(const url of created)await vscode.workspace.fs.delete(url);
 }
};
