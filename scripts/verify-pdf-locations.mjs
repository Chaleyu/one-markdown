// POSIX acceptance test. Use the compiled host and worker from an extracted VSIX.
import assert from "node:assert/strict";
import {access,mkdtemp,rm,writeFile} from "node:fs/promises";
import {constants} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {MockTextDocument,MockUri,createVscodeMock,loadCjs} from "./measure-utils.mjs";

const extension=path.resolve(process.argv[2]??".");
const original=process.env.PATH??"";
let compiler;
for(const dir of original.split(path.delimiter).filter(path.isAbsolute)){
  const candidate=path.join(dir,"typst");
  if(await access(candidate,constants.X_OK).then(()=>true,()=>false)){compiler=candidate;break;}
}
assert.ok(compiler&&process.platform!=="win32","POSIX Typst CLI required");
const root=await mkdtemp(path.join(tmpdir(),"om-column-"));
const doc=(name,source)=>new MockTextDocument(MockUri.file(path.join(root,name)),source);
const first=doc("first.md","# First\n\nPlain");
const harness=createVscodeMock({workspaceRoot:root,documents:[first]});
const {ExportHost}=loadCjs(path.join(extension,"out/export-host.cjs"));
const host=new ExportHost({extensionUri:MockUri.file(extension)},()=>{});
try{
  // Only inject an invalid name into the temporary compiler input. No workspace files.
  const shim=[
    "#!/usr/bin/env node",
    'const fs=require("node:fs");',
    'if(process.argv[2]==="compile"){',
    ' const file="document.typ";',
    ' fs.writeFileSync(file,fs.readFileSync(file,"utf8").replace("BROKENNAME","#BROKENNAME()"));',
    '}',
    'const r=require("node:child_process").spawnSync('+JSON.stringify(compiler)+',process.argv.slice(2),{stdio:"inherit"});',
    'process.exit(r.status??1);'
  ];
  await writeFile(path.join(root,"typst"),shim.join("\n"),{mode:0o700});
  process.env.PATH=root+path.delimiter+original;
  for(const text of ["中文😀 **ABC BROKENNAME**","First &amp; \\* BROKENNAME",
    "[URL](https://example.com/URL) URL BROKENNAME","> - 列表 BROKENNAME","# 标题 BROKENNAME"]){
    const second=doc("second.md","# Second\r\n\r\n"+text);
    harness.state.documents=[first,second];
    await assert.rejects(host.exportPdf(first,{},{chapters:[second]}),err=>{
      assert.match(err.message,/Chapter 2 .*second\.md.*Typst/);
      assert.match(err.message,/unknown variable: BROKENNAME/);
      assert.deepEqual([err.line,err.column],[2,text.indexOf("BROKENNAME")],err.message);
      return true;
    });
  }
  const good=await host.exportPdf(first);
  assert.equal(Buffer.from(good.pdf.subarray(0,5)).toString(),"%PDF-");
  console.log("Five native compiler errors reached the exact chapter, line and UTF-16 column. Retry passed.");
}finally{
  process.env.PATH=original;
  await host.dispose();
  await rm(root,{recursive:true,force:true});
}
