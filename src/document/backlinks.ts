import path from "node:path";
import { anchorDestination, destinationRanges, localLinks, localTarget } from "./local-links";
import type { ReplacementEdit } from "./text-lines";
import { applyReplacementEdits } from "./table-formatter";

export function incoming(root: string, file: string, target: string, text: string, links = localLinks(text)) {
  const matches = links.flatMap((link, index) => {
    const dest = localTarget(file, root, link);
    return !link.image && link.file && dest && !path.relative(dest, target) ? [{index, link}] : [];
  });
  return {links, matches};
}

export function updateIncoming(text: string, refs: ReturnType<typeof incoming>,
  slugs: Map<string,string>, explicit: Set<string>) {
  const {links, matches} = refs;
  const changes = new Map<number,string>();
  for (const {index,link} of matches) {
    const slug = link.fragment.toLowerCase();
    const next = slugs.get(slug);
    if (slug && next && next !== slug && !explicit.has(link.fragment)) {
      changes.set(index, anchorDestination(link.href, next));
    }
  }
  return verifiedDestinations(text,links,changes);
}

export function verifiedDestinations(text:string,links:ReturnType<typeof localLinks>,changes:Map<number,string>) {
  if (!changes.size) return [];
  const locations = destinationRanges(text, links, new Set(Array.from(changes.keys(), i => links[i]!.href)), true);
  const edits = new Map<number,ReplacementEdit>();
  for (const [index,newText] of changes) {
    const range = locations.get(index);
    if (!range) return;
    edits.set(range.start,{start:range.start,end:range.end,newText});
  }
  const plan = [...edits.values()].sort((a,b) => a.start - b.start);
  if (plan.some((e,i) => i && plan[i-1]!.end > e.start)) return;
  const after = localLinks(applyReplacementEdits(text,plan));
  if (after.length === links.length && after.every((l,i) => l.image === links[i]!.image &&
    l.href === (changes.get(i) ?? links[i]!.href))) return plan;
}

import { linkPath } from "./local-links";
export function imageChanges(root:string,file:string,text:string,from:string,to:string) {
  const links = localLinks(text);
  const changes = new Map<number,string>();
  for (const [i,link] of links.entries()) {
    if (localTarget(file,root,link) === from) changes.set(i,linkPath(file,to)+link.suffix);
  }
  return verifiedDestinations(text,links,changes);
}

export function movedLinks(root:string,file:string,text:string,from:string,to:string){
  const links=localLinks(text),changes=new Map<number,string>();
  for(const [index,link] of links.entries()){
    if(!link.file)continue;
    const target=localTarget(file===to?from:file,root,link);
    if(!target||target!==from&&(file!==to||link.file.startsWith("/")||path.dirname(from)===path.dirname(to)))continue;
    const next=linkPath(file,target===from?to:target)+link.suffix;
    if(next!==link.href)changes.set(index,next);
  }
  return verifiedDestinations(text,links,changes);
}
