import * as vscode from "vscode";
import {resolvePaperTheme} from "../export/paper";
import {compilerInfo,type Backend} from "../typst/compiler";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import type {ExportPaperTheme} from "../export/types";

export async function checkFonts(layout:Partial<ExportPaperTheme>){
  if(!vscode.workspace.isTrusted)throw Error("Trusted workspace required");
  const paper=resolvePaperTheme(layout);
  const mode=vscode.workspace.getConfiguration("mde.export").get<Backend>("compiler","auto");
  const {file}=await compilerInfo(vscode.extensions.getExtension("myriad-dreamin.tinymist")?.extensionPath,mode);
  const dir=await mkdtemp(path.join(tmpdir(),"om-fonts-"));
  const fonts=[paper.bodyFontFamily,paper.monoFontFamily,paper.mathFontFamily];
  try{
    const code=fonts.map(f=>"#text(font: "+JSON.stringify(f)+")[ABC 012]").join("\n\n");
    await writeFile(path.join(dir,"probe.typ"),code);
    const extension=vscode.extensions.getExtension("chale.one-markdown")!;
    const {stderr}=await promisify(execFile)(file,["compile","--root",".","--font-path",path.join(extension.extensionPath,"assets/fonts"),"probe.typ","probe.pdf"],{cwd:dir,timeout:15000,maxBuffer:65536});
    void vscode.window.showInformationMessage(fonts.join(" · "),{modal:true,detail:stderr.trim()||(vscode.env.language==="zh-cn"?"编译器未报告字体告警":"No compiler font warnings")});
  }finally{await rm(dir,{force:true,recursive:true});}
}
