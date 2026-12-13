import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import path from "node:path";

export class MissingCompilerError extends Error {
  readonly code = "pdf-compiler-missing";
  constructor() {
    super("Install Tinymist Typst or put the Typst CLI on the extension host PATH.");
  }
}

export async function findCompiler(extensionPath?: string, searchPath = process.env.PATH ?? "") {
  const suffix = process.platform === "win32" ? ".exe" : "";
  const candidates: string[] = [];
  if (extensionPath && path.isAbsolute(extensionPath)) {
    candidates.push(path.join(extensionPath, "out", "tinymist" + suffix));
  }
  // Never use a relative PATH entry or the workspace as an implicit cwd.
  for (const dir of searchPath.split(path.delimiter)) {
    if (path.isAbsolute(dir)) candidates.push(path.join(dir, "typst" + suffix));
  }
  for (const file of candidates) {
    try {
      await access(file, constants.X_OK);
      if ((await stat(file)).isFile()) return file;
    } catch {
      // Missing, disabled or inaccessible extension binary. Try the CLI.
    }
  }
  throw new MissingCompilerError();
}

import {execFile} from "node:child_process";
import {promisify} from "node:util";
export type Backend="auto"|"tinymist"|"typst";

export async function compilerInfo(extensionPath?:string,mode:Backend="auto",searchPath=process.env.PATH??""){
  const errors:string[]=[];
  for(const kind of ["tinymist","typst"] as const){
    if(mode!=="auto"&&mode!==kind)continue;
    try {
      const file=await findCompiler(kind==="tinymist"?extensionPath:undefined,kind==="typst"?searchPath:"");
      const {stdout}=await promisify(execFile)(file,["--version"],{timeout:4000,windowsHide:true,maxBuffer:65536});
      const match=/^(tinymist|typst) v?(\d+)\.(\d+)\.(\d+)/i.exec(stdout);
      if(!match||match[1]!.toLowerCase()!==kind||(Number(match[2])===0 && Number(match[3])<14))
        throw Error("Expected "+kind+" 0.14 or later");
      return {kind,file,version:match[0]};
    }catch(error){
      if(!(error instanceof MissingCompilerError))errors.push(String(error));
    }
  }
  if(errors.length)throw Error(errors.join("\n"));
  throw new MissingCompilerError();
}
