import * as vscode from "vscode";
import {bibEntries,missingCitations} from "../document/bibliography";
import {analyze} from "./writing-worker";
import {proseHints} from "../document/chinese-hints";

import path from "node:path";
import {realpath,stat} from "node:fs/promises";
import {localLinks,localTarget,linkPath,planLinkRepair} from "../document/local-links";
import {isSupportedImagePath} from "../document/image-insertion";
import {boundedFile,inside} from "../document/local-files";
import {markdownFile} from "../document/resource-audit";

async function previousChapters(doc:vscode.TextDocument,token:vscode.CancellationToken){
  const root=vscode.workspace.getWorkspaceFolder(doc.uri)?.uri;
  if(!vscode.workspace.isTrusted||doc.uri.scheme!=="file"||root?.scheme!=="file")return [];
  const names=vscode.workspace.getConfiguration("oneMarkdown",doc.uri).get<string[]>("book.chapters",[]);
  if(!Array.isArray(names)||names.length>64)return [];
  const files=names.map(name=>path.resolve(root.fsPath,name));
  const index=files.indexOf(doc.uri.fsPath);
  if(index<=0)return [];
  let budget=10*1024*1024;
  const prior:string[]=[];
  for(const file of files.slice(0,index)){
    if(token.isCancellationRequested)throw new vscode.CancellationError();
    if(!inside(root.fsPath,file)||!markdownFile.test(file))throw Error("Invalid chapter");
    const open=vscode.workspace.textDocuments.find(d=>d.uri.scheme==="file"&&d.uri.fsPath===file);
    const text=open?.getText()??(await boundedFile(root.fsPath,file,2097152)).toString("utf8");
    if((budget-=Buffer.byteLength(text))<0)throw Error("Book exceeds 10 MiB");
    prior.push(text);
  }
  return prior;
}

export function chineseHints() {
  let active: vscode.Disposable | undefined;
  function configure() {
    active?.dispose();
    active = undefined;
    const doc = vscode.window.activeTextEditor?.document;
    if (doc?.languageId !== "markdown") return;
    const config = vscode.workspace.getConfiguration("oneMarkdown", doc.uri);
    const technical = config.get<boolean>("technicalDiagnostics", false);
    const hints = config.get<boolean>("chineseHints", false);
    if (!technical && !hints) return;
    const ignored = new Set(config.get<string>("ignoredChecks", "").split(",").map(s => s.trim()));
    const prose = hints && !ignored.has("prose");
    if (technical || prose) active = activeHints(doc, config, technical, prose, ignored);
  }
  configure();
  return vscode.Disposable.from(
    vscode.window.onDidChangeActiveTextEditor(configure),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration("oneMarkdown")) configure();
    }),
    new vscode.Disposable(() => active?.dispose())
  );
}

function activeHints(doc: vscode.TextDocument, config: vscode.WorkspaceConfiguration,
  technical: boolean, prose: boolean, ignored: ReadonlySet<string>) {
  const collection=vscode.languages.createDiagnosticCollection("oneMarkdown.prose");
  const missingImages=new WeakMap<vscode.Diagnostic,{version:number;index:number;name:string;root:string}>();
  const numbering=new WeakMap<vscode.Diagnostic,{version:number;edit:vscode.WorkspaceEdit;title?:string}>();
  const suggestions=new WeakMap<vscode.Diagnostic,{version:number;keys:string[]}>();
  const fixes=new WeakMap<vscode.Diagnostic,{version:number;range:vscode.Range;text:string}>();
  const names={space:vscode.l10n.t("Chinese and Latin spacing"),unit:vscode.l10n.t("Number and unit spacing"),
    punctuation:vscode.l10n.t("Chinese punctuation"),term:vscode.l10n.t("Preferred terminology")};
  let timer:NodeJS.Timeout|undefined;
  let pending:vscode.CancellationTokenSource|undefined;
  function schedule(){
    pending?.cancel();pending?.dispose();pending=undefined;
    clearTimeout(timer);
    collection.clear();
    const severity=(key:string,fallback:vscode.DiagnosticSeverity)=>{
      const value=config.get<string>("diagnosticSeverity."+key);
      return value==="error"?vscode.DiagnosticSeverity.Error:value==="warning"?vscode.DiagnosticSeverity.Warning:
        value==="hint"?vscode.DiagnosticSeverity.Hint:value==="information"?vscode.DiagnosticSeverity.Information:fallback;
    };
    timer=setTimeout(async()=>{
      if(doc.isClosed || doc!==vscode.window.activeTextEditor?.document)return;
      const text=doc.getText(),version=doc.version;
      if(text.length>256*1024)return;
      const diagnostics=prose?proseHints(text,config.get<string[]>("terms",[])).map(h=>{
        const range=new vscode.Range(doc.positionAt(h.start),doc.positionAt(h.end));
        const diagnostic=new vscode.Diagnostic(h.start===h.end ?
          new vscode.Range(range.start,doc.positionAt(h.start+1)):range,names[h.kind],severity("prose",vscode.DiagnosticSeverity.Hint));
        diagnostic.source="One Markdown";diagnostic.code="prose";
        fixes.set(diagnostic,{version:doc.version,range,text:h.replacement});
        return diagnostic;
      }):[];
      collection.set(doc.uri,diagnostics);
      if(!technical)return;
      const task=pending=new vscode.CancellationTokenSource();
      try{
        const prior=await previousChapters(doc,task.token);
        const issues=await analyze("publication",text,task.token,{prior,zh:vscode.env.language==="zh-cn"});
        if(task!==pending||doc.isClosed||doc.version!==version||doc!==vscode.window.activeTextEditor?.document)return;
        const extra=issues.filter(i=>!ignored.has(i.code)).map(i=>{
          const line=doc.lineAt(Math.max(0,Math.min(doc.lineCount-1,i.line)));
          const d=new vscode.Diagnostic(line.range,i.label,severity(i.code,i.code==="wave"?vscode.DiagnosticSeverity.Warning:vscode.DiagnosticSeverity.Information));
          if(i.changes){
            const edit=new vscode.WorkspaceEdit();
            for(const c of i.changes)edit.replace(doc.uri,new vscode.Range(doc.positionAt(c.start),doc.positionAt(c.end)),c.newText);
            numbering.set(d,{version,edit,title:i.action});
          }
          d.code=i.code;d.source="One Markdown";return d;
        });
        collection.set(doc.uri,[...diagnostics,...extra]);
        const root=vscode.workspace.getWorkspaceFolder(doc.uri)?.uri;
        if(root?.scheme==="file"&&vscode.workspace.isTrusted&&!ignored.has("image")&&text.includes("![")){
          const links=localLinks(text);
          const missing:vscode.Diagnostic[]=[];
          let count=0;
          for(const [index,link] of links.entries()){
            if(!link.image||!link.file||!isSupportedImagePath(link.file))continue;
            if(++count>100||task.token.isCancellationRequested)break;
            const file=localTarget(doc.uri.fsPath,root.fsPath,link);
            if(!file)continue;
            try{await stat(file);}
            catch(error){
              if((error as NodeJS.ErrnoException).code!=="ENOENT")continue;
              const d=new vscode.Diagnostic(doc.lineAt(link.line).range,
                (vscode.env.language==="zh-cn"?"图片不存在 ":"Missing image ")+link.file,severity("image",vscode.DiagnosticSeverity.Warning));
              d.source="One Markdown";d.code="image";missingImages.set(d,{version,index,name:path.basename(file),root:root.fsPath});
              missing.push(d);
            }
          }
          if(task!==pending||doc.isClosed||doc.version!==version)return;
          extra.push(...missing);collection.set(doc.uri,[...diagnostics,...extra]);
        }
        const bib=config.get<string[]>("bibliographyFiles",[]);
        if(!vscode.workspace.isTrusted||root?.scheme!=="file"||ignored.has("citation")||!Array.isArray(bib)||!bib.length||bib.length>8||!text.includes("[@")&&!text.includes("[-@"))return;
        const sources:string[]=[];
        for(const name of bib){
          if(task.token.isCancellationRequested)return;
          if(typeof name!=="string"||!name.toLowerCase().endsWith(".bib")||path.isAbsolute(name)||!inside(root.fsPath,path.resolve(root.fsPath,name)))throw Error("Invalid bibliography path");
          const file=path.resolve(root.fsPath,name);
          const content=await boundedFile(root.fsPath,file,1048576);
          const open=vscode.workspace.textDocuments.find(d=>d.uri.fsPath===file);
          sources.push(open?.getText()??content.toString("utf8"));
        }
        if(task!==pending||doc.isClosed||doc.version!==version)return;
        const keys=new Set(bibEntries(sources).keys());
        const names=[...keys].filter(key=>/^[\p{L}\p{M}\p{N}_:./+!?&-]+$/u.test(key)).slice(0,5000);
        const missing=missingCitations(text,keys).slice(0,100).map(site=>{
          const title=vscode.env.language==="zh-cn"?"缺少引文键 ":"Missing citation ";
          const d=new vscode.Diagnostic(new vscode.Range(doc.positionAt(site.start),doc.positionAt(site.end)),title+site.key,severity("citation",vscode.DiagnosticSeverity.Warning));
          d.code="citation";d.source="One Markdown";
          suggestions.set(d,{version,keys:names});return d;
        });
        collection.set(doc.uri,[...diagnostics,...extra,...missing]);
      }catch(error){if(task===pending&&!task.token.isCancellationRequested)console.warn("Publication checks unavailable",String(error));}
      finally{if(task===pending){pending=undefined;task.dispose();}}
    },500);
  }
  schedule();
  return vscode.Disposable.from(collection,new vscode.Disposable(()=>{clearTimeout(timer);pending?.cancel();pending?.dispose();pending=undefined;}),
    vscode.workspace.onDidChangeTextDocument(e => {
      if (!e.contentChanges.length) return;
      if (e.document === doc || (technical &&
          (e.document.languageId === "markdown" || /\.bib$/i.test(e.document.uri.path)))) schedule();
    }),
    vscode.languages.registerCodeActionsProvider("markdown",{
      async provideCodeActions(doc,range,_context,token){
        const actions:vscode.CodeAction[]=[];
        for(const d of collection.get(doc.uri)??[]){
          if(d.code==="wave"&&d.range.intersection(range)){
            const title=vscode.env.language==="zh-cn"?"选中波形问题行":"Select waveform issue line";
            const action=new vscode.CodeAction(title,vscode.CodeActionKind.QuickFix);
            action.command={title,command:"vscode.open",arguments:[doc.uri,{selection:d.range}]};action.diagnostics=[d];actions.push(action);
          }
          const image=missingImages.get(d);
          if(image&&doc.version===image.version&&d.range.intersection(range)&&vscode.workspace.isTrusted){
            const source=doc.getText(),links=localLinks(source);
            const pattern=new vscode.RelativePattern(image.root,"**/*.{jpg,jpeg,png,webp,gif,svg,avif,bmp,tiff,tif,ico,JPG,JPEG,PNG,SVG}");
            const files=await vscode.workspace.findFiles(pattern,"**/{node_modules,.git}/**",2000,token);
            for(const file of files.filter(u=>path.basename(u.fsPath)===image.name).slice(0,5)){
              if(token.isCancellationRequested||doc.version!==image.version)return [];
              const actual=await realpath(file.fsPath).catch(()=>undefined);
              if(!actual||!inside(image.root,actual))continue;
              const label=linkPath(doc.uri.fsPath,file.fsPath);
              const repair=planLinkRepair(source,links,image.index,label+links[image.index]!.suffix);
              if(!repair||repair.count!==1)continue;
              const action=new vscode.CodeAction(vscode.l10n.t("Replace with “{0}”",label),vscode.CodeActionKind.QuickFix);
              const edit=repair.edit;
              action.edit=new vscode.WorkspaceEdit();
              action.edit.replace(doc.uri,new vscode.Range(doc.positionAt(edit.start),doc.positionAt(edit.end)),edit.newText);
              action.diagnostics=[d];actions.push(action);
            }
          }
          const suggest=suggestions.get(d);
          if(suggest&&suggest.version===doc.version&&d.range.intersection(range)){
            const prefix=doc.getText(d.range).toLowerCase();
            const score=(s:string)=>{
              let i=0;
              while(i<prefix.length&&s[i]?.toLowerCase()===prefix[i])i++;
              return i;
            };
            for(const key of suggest.keys.map(key=>({key,rank:score(key)})).sort((a,b)=>b.rank-a.rank).slice(0,5)){
              const action=new vscode.CodeAction(vscode.l10n.t("Replace with “{0}”",key.key),vscode.CodeActionKind.QuickFix);
              action.edit=new vscode.WorkspaceEdit();action.edit.replace(doc.uri,d.range,key.key);
              action.diagnostics=[d];actions.push(action);
            }
          }
          const plan=numbering.get(d);
          if(plan&&plan.version===doc.version&&d.range.intersection(range)){
            const title=vscode.env.language==="zh-cn"?"同步本文所有图、表、公式编号及文内引用":"Update all captions, equations and local references in this document";
            const action=new vscode.CodeAction(plan.title??title,vscode.CodeActionKind.QuickFix);
            action.edit=plan.edit;action.diagnostics=[d];actions.push(action);
          }
          const fix=fixes.get(d);
          if(!fix || fix.version!==doc.version || !d.range.intersection(range))continue;
          const action=new vscode.CodeAction(fix.text===" "?vscode.l10n.t("Insert a space"):
            vscode.l10n.t("Replace with “{0}”",fix.text),vscode.CodeActionKind.QuickFix);
          action.edit=new vscode.WorkspaceEdit();
          action.edit.replace(doc.uri,fix.range,fix.text);
          action.diagnostics=[d];
          actions.push(action);
        }
        return actions;
      }
    },{providedCodeActionKinds:[vscode.CodeActionKind.QuickFix]}));
}

export async function fixProse(){
  const editor=vscode.window.activeTextEditor;
  if(!editor||editor.document.languageId!=="markdown")return;
  const doc=editor.document,version=doc.version;
  const source=doc.getText();
  const terms=vscode.workspace.getConfiguration("oneMarkdown",doc.uri).get<string[]>("terms",[]);
  const hints=proseHints(source,terms);
  if(!hints.length)return vscode.window.showInformationMessage(vscode.l10n.t("No applicable hints. Limit 256 Ki characters."));
  const apply=vscode.l10n.t("Apply selected fixes");
  const selected=await vscode.window.showQuickPick(hints.map(item=>{
    const point=doc.positionAt(item.start);
    return {item,picked:true,label:(point.line+1)+" · "+doc.lineAt(point).text.trim().slice(0,120),
      description:(point.character+1)+" → "+(item.replacement===" "?"␣":item.replacement)};
  }),{canPickMany:true,title:apply});
  if(!selected?.length)return;
  if(doc.isClosed || doc.version!==version || editor!==vscode.window.activeTextEditor ||
    !await editor.edit(builder=>{
      for(const {item} of selected)builder.replace(new vscode.Range(doc.positionAt(item.start),doc.positionAt(item.end)),item.replacement);
    }))void vscode.window.showWarningMessage(vscode.l10n.t("The editor changed. Run the command again."));
}
