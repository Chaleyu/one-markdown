const fs=require("node:fs"),vscode=require("vscode"),assert=require("node:assert/strict");
const delay=ms=>new Promise(r=>setTimeout(r,ms));
// Use only in an empty disposable local test workspace.
exports.run=async()=>{
 const ext=vscode.extensions.getExtension("chale.one-markdown");
 await ext.activate();
 const root=vscode.workspace.workspaceFolders[0].uri;
 const url=name=>vscode.Uri.joinPath(root,name);
 assert.equal(root.scheme,"file");
 assert.ok(vscode.workspace.isTrusted,"Trusted disposable workspace required");
 assert.deepEqual(fs.readdirSync(root.fsPath),[],"This test requires a disposable empty workspace");
 const config=vscode.workspace.getConfiguration("oneMarkdown",root);
 await config.update("technicalDiagnostics",true,vscode.ConfigurationTarget.Workspace);
 await config.update("bibliographyFiles",["shared.bib","test.bib"],vscode.ConfigurationTarget.Workspace);
 fs.mkdirSync(url("images").fsPath);
 fs.writeFileSync(url("images/test.png").fsPath,"fixture");
 fs.writeFileSync(url("shared.bib").fsPath,"@xdata{shared,year=2026}",{flag:"wx"});
 fs.writeFileSync(url("test.bib").fsPath,"@book{example,title={Hello},xdata={shared},ids={旧名}}",{flag:"wx"});
 fs.writeFileSync(url("fix.md").fsPath,"[-@exampl, p. 7; @旧名]\n\n![x](old/test.png)\n\n| A | B | C |\n|---|---|---|\n| a | c |\n",{flag:"wx"});
 const doc=await vscode.workspace.openTextDocument(url("fix.md"));
 await vscode.window.showTextDocument(doc);
 for(const [line,expected] of [[0,"[-@example, p. 7; @旧名]"],[2,"images/test.png"],[6,"| a | c |  |"]]){
   const hasIssue=()=>vscode.languages.getDiagnostics(doc.uri).some(d=>d.source==="One Markdown" && d.range.start.line===line);
   for(let n=0;n<40&&!hasIssue();n++)await delay(150);
   assert.ok(hasIssue(),"Expected diagnostic on line "+line);
   if(line===0){
     const citations=vscode.languages.getDiagnostics(doc.uri).filter(d=>d.source==="One Markdown"&&d.code==="citation");
     assert.deepEqual(citations.map(d=>doc.getText(d.range)),["exampl"]);
   }
   const actions=await vscode.commands.executeCommand("vscode.executeCodeActionProvider",doc.uri,doc.lineAt(line).range,"quickfix");
   const fix=actions.find(a=>a.edit?.get(doc.uri).some(e=>line===6
     ? e.range.start.line===6 && !e.newText.includes("<a")
     : e.newText.includes(line===0?"example":"images/test.png")));
   assert.ok(fix,JSON.stringify([line,actions.map(a=>a.title),vscode.languages.getDiagnostics(doc.uri).map(d=>d.message)]));
   assert.ok(await vscode.workspace.applyEdit(fix.edit));
   assert.ok(doc.lineAt(line).text.includes(expected),doc.lineAt(line).text);
 }
 if(process.env.ONE_MARKDOWN_WRITING_RESULT){
   fs.writeFileSync(process.env.ONE_MARKDOWN_WRITING_RESULT,JSON.stringify({
     vscodeVersion:vscode.version,extensionVersion:ext.packageJSON.version,
     repairs:["citation with locator and alias","missing image","short table row"],success:true
   }),{flag:"wx"});
 }
};
