import { proseTokens } from "./writing-tools";
import { collectHeadings } from "./toc";
import { documentAnchors } from "./anchors";
import { destinationRanges, localLinks } from "./local-links";
import { preferredLineEnding, splitTextLines, type ReplacementEdit } from "./text-lines";

export function chapters(source: string) {
  const counts: number[] = [];
  return collectHeadings(source).map(h => {
    counts.length = Math.min(counts.length,h.level);
    while (counts.length < h.level - 1) counts.push(1);
    counts[h.level - 1] = (counts[h.level - 1] ?? 0) + 1;
    return {line:h.line, label:counts.join(".") + " " + h.text, slug:h.slug};
  });
}

export function terminology(source: string, rules: string[]) {
  const pairs = rules.slice(0,100).flatMap(rule => {
    const [from,to] = rule.split("=").map(v => v.trim());
    return from && to && from !== to ? [{from,to}] : [];
  });
  const results = [];
  for (const token of proseTokens(source)) {
    if (token.type !== "inline" || !token.map) continue;
    let line = token.map[0];
    for (const child of token.children ?? []) {
      if (child.type === "text") {
        for (const {from,to} of pairs) {
          if (child.content.includes(from)) results.push({line,label:from + " → " + to,slug:""});
          if (results.length === 500) return results;
        }
      }
      if (child.type === "hardbreak" || child.type === "softbreak") line++;
    }
  }
  return results;
}

const caption = /^<a id="(om-(fig|tab)-\d+)"><\/a> \*\*(Figure|Table|图|表) (\d+)\*\*$/;
export function figurePlan(source: string, chinese: boolean,offset={fig:0,tab:0}) {
  const lines = splitTextLines(source), eol = preferredLineEnding(source);
  const anchors = documentAnchors(source);
  const reserved = new Set(anchors.targets.map(h => h.slug));
  const links=localLinks(source);
  for(const link of links)if(!link.file && /^om-(fig|tab)-\d+$/.test(link.fragment))reserved.add(link.fragment);
  const labels = new Map<string,string>();
  const existing = [];
  const edits: ReplacementEdit[] = [];
  const counts = {...offset};
  let next = 1;
  const tokens = proseTokens(source);
  for (const [i,t] of tokens.entries()) {
    if (t.level || !t.map) continue;
    const content = tokens[i+1];
    if (t.type === "fence") {
      const close = lines[t.map[1]-1]?.content ?? "";
      if (t.map[1] <= t.map[0]+1 || !/^ {0,3}(?:~+|\x60+)[ \t]*$/.test(close) ||
          !close.trim().startsWith(t.markup)) continue;
    }
    const figure = (t.type === "fence" && /^(mermaid|wavedrom)(\s|$)/i.test(t.info.trim())) ||
      (t.type === "paragraph_open" && content?.children?.length === 1 && content.children[0]!.type === "image");
    if (!figure && t.type !== "table_open") continue;
    const kind = figure ? "fig" : "tab";
    const line = t.map[0];
    let previous = line - 1;
    while (previous >= 0 && !lines[previous]!.content.trim()) previous--;
    const prev = lines[previous];
    const match = prev && caption.exec(prev.content);
    const prefix = "om-" + kind + "-";
    const old = match && match[2] === kind ? match : undefined;
    while (reserved.has(prefix + next)) next++;
    const id = old?.[1] ?? prefix + next++;
    if (anchors.duplicates.some(h => h.slug === id)) throw new Error("Duplicate anchor: " + id);
    const label = (old?.[3] ?? (figure ? chinese ? "图" : "Figure" : chinese ? "表" : "Table")) + " " + ++counts[kind];
    const marker = '<a id="' + id + '"></a> **' + label + '**';
    if (old && prev) {
      existing.push({slug:id,label,line:previous});
      labels.set(id,label);
      if (marker !== prev.content) edits.push({start:prev.start,end:prev.contentEnd,newText:marker});
    } else {
      const start = lines[line]!.start;
      const gap = lines[line-1]?.content.trim() ? eol : "";
      edits.push({start,end:start,newText:gap + marker + eol + eol});
    }
  }
  const paired = new Set(existing.map(item => item.line));
  for (const target of [...anchors.targets,...anchors.duplicates]) {
    if (!target.level && !paired.has(target.line) && caption.test(lines[target.line]?.content ?? "")) {
      throw new Error("Orphan caption on line " + (target.line + 1) + ". Move it above its figure or table before renumbering.");
    }
  }
  const ranges = destinationRanges(source,links,new Set([...labels.keys()].map(id => "#" + id)));
  for (const [i,link] of links.entries()) {
    const range = ranges.get(i), label = labels.get(link.fragment);
    if (link.image || !range || !label) continue;
    const match = /\[((?:Figure|Table|图|表) \d+)\]\($/.exec(source.slice(Math.max(0,range.start-40),range.start));
    if (match && match[1] !== label) {
      edits.push({start:range.start-match[0].length+1,end:range.start-2,newText:label});
    }
  }
  return {edits,existing};
}

import { numberEquations, equationReview, numberedEquations } from "./equations";
import { reviewBeforeExport } from "./writing-tools";
import { applyReplacementEdits } from "./table-formatter";

export function technicalEdits(source:string,chinese:boolean,offset={fig:0,tab:0,eq:0}){
  const edits=[...figurePlan(source,chinese,offset).edits,...numberEquations(source,offset.eq)].sort((a,b)=>a.start-b.start);
  if(edits.some((e,i)=>i && (e.start<edits[i-1]!.end || e.start===edits[i-1]!.start)))
    throw new Error("Overlapping reference changes.");
  const after=applyReplacementEdits(source,edits);
  if(figurePlan(after,chinese,offset).edits.length || numberEquations(after,offset.eq).length)
    throw new Error("Ambiguous numbering. Review the captions and references first.");
  return edits;
}

export function technicalReport(source:string,chinese:boolean){
  const items=reviewBeforeExport(source).map(item=>({line:item.line,label:item.kind+" · "+item.detail}));
  for(const eq of equationReview(source))if(eq.kind!=="formula")
    items.push({line:eq.line,label:"Equation · "+eq.kind+" · "+eq.text});
  try {
    const lines=splitTextLines(source);
    for(const edit of figurePlan(source,chinese).edits){
      let lo=0,hi=lines.length;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(lines[mid]!.start<=edit.start)lo=mid+1;else hi=mid;
      }
      items.push({line:Math.max(0,lo-1),label:(chinese?"题注或引用":"Caption or reference")+" → "+edit.newText.trim()});
    }
  }catch(error){
    const message=String(error);
    items.push({line:Math.max(0,Number(/line (\d+)/.exec(message)?.[1]??1)-1),label:message});
  }
  return items.sort((a,b)=>a.line-b.line);
}

export function equationTargets(source:string){
  return numberedEquations(source).map(eq=>({slug:eq.id,label:"("+eq.number+")",line:eq.line}));
}

export function bookNumbering(sources:string[],zh:boolean){
  const offset={fig:0,tab:0,eq:0};
  return sources.map(source=>{
    const edits=technicalEdits(source,zh,offset);
    const after=applyReplacementEdits(source,edits);
    for(const item of figurePlan(after,zh,offset).existing){
      if(item.slug.startsWith("om-fig-"))offset.fig++;
      else offset.tab++;
    }
    offset.eq+=numberedEquations(after).length;
    return edits;
  });
}
