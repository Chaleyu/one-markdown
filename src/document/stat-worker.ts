import {parentPort} from "node:worker_threads";
import {lstatSync,realpathSync} from "node:fs";
import path from "node:path";

// Synchronous metadata calls stay off the extension host's event loop.
parentPort!.on("message",({root,files}:{root:string;files:string[]})=>{
  const checked=new Set<string>();
  const result=files.map(file=>{
    const dir=path.dirname(file);
    if(!checked.has(dir)){
      const relative=path.relative(root,dir);
      if(path.isAbsolute(relative)||relative===".."||relative.startsWith(".."+path.sep)||
         path.relative(dir,realpathSync.native(dir)))throw Error("Invalid index directory");
      checked.add(dir);
    }
    const info=lstatSync(file,{bigint:true});
    if(!info.isFile())throw Error("Not a regular file");
    return [info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs].join("/");
  });
  parentPort!.postMessage(result);
});
