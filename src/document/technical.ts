import { proseTokens } from "./writing-tools";
import { collectHeadings } from "./toc";
import { documentAnchors } from "./anchors";
import { destinationRanges, localLinks } from "./local-links";
import { applyReplacementEdits, preferredLineEnding, splitTextLines, type ReplacementEdit } from "./text-lines";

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
  const pairs = terminologyPairs(rules);
  if (!pairs.size) return [];
  const results = [];
  for (const token of proseTokens(source)) {
    if (token.type !== "inline" || !token.map) continue;
    let line = token.map[0];
    for (const child of token.children ?? []) {
      if (child.type === "text") {
        for (const [from,to] of pairs) {
          if (child.content.includes(from)) results.push({line,label:from + " → " + to,slug:""});
          if (results.length === 500) return results;
        }
      }
      if (child.type === "hardbreak" || child.type === "softbreak") {
        line = child.meta?.sourceLine === undefined ? line + 1 : token.map[0] + child.meta.sourceLine + 1;
      }
    }
  }
  return results;
}

const caption = /^<a id="(om-(fig|tab)-\d+)"><\/a> \*\*(Figure|Table|图|表) (\d+)\*\*$/;
export function figurePlan(source: string, chinese: boolean,offset={fig:0,tab:0}) {
  const lines = splitTextLines(source), eol = preferredLineEnding(source);
  const anchors = documentAnchors(source);
  const reserved = new Set(anchors.targets.map(h => h.slug));
  const duplicates = new Set(anchors.duplicates.map(h => h.slug));
  const links=localLinks(source);
  for(const link of links)if(!link.file && /^om-(fig|tab)-\d+$/.test(link.fragment))reserved.add(link.fragment);
  const labels = new Map<string,string>();
  const existing = [];
  const paired = new Set<number>();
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
    if (duplicates.has(id)) throw new Error("Duplicate anchor: " + id);
    const label = (old?.[3] ?? (figure ? chinese ? "图" : "Figure" : chinese ? "表" : "Table")) + " " + ++counts[kind];
    const marker = '<a id="' + id + '"></a> **' + label + '**';
    if (old && prev) {
      existing.push({slug:id,label,line:previous});
      paired.add(previous);
      labels.set(id,label);
      if (marker !== prev.content) edits.push({start:prev.start,end:prev.contentEnd,newText:marker});
    } else {
      const start = lines[line]!.start;
      const gap = lines[line-1]?.content.trim() ? eol : "";
      edits.push({start,end:start,newText:gap + marker + eol + eol});
    }
  }
  for (const target of [...anchors.targets,...anchors.duplicates]) {
    if (!target.level && !paired.has(target.line) && caption.test(lines[target.line]?.content ?? "")) {
      throw new Error("Orphan caption on line " + (target.line + 1) + ". Move it above its figure or table before renumbering.");
    }
  }
  const wanted = new Set<string>();
  for (const link of links) {
    if (!link.image && link.href.startsWith("#") && labels.has(link.fragment)) wanted.add(link.href);
  }
  const ranges = destinationRanges(source, links, wanted);
  for (const [i,link] of links.entries()) {
    const range = ranges.get(i), label = labels.get(link.fragment);
    if (link.image || !range || !label) continue;
    const match = /\[((?:Figure|Table|图|表) \d+)\]\($/.exec(source.slice(Math.max(0,range.start-40),range.start));
    if (match && match[1] !== label) {
      edits.push({start:range.start-match[0].length+1,end:range.start-2,newText:label});
    }
  }
  return {edits,existing,counts};
}

import { numberEquations, equationReview, numberedEquations } from "./equations";
import { reviewBeforeExport } from "./writing-tools";
import { parseTableRow } from "./table-formatter";

export function technicalEdits(source:string,chinese:boolean,offset={fig:0,tab:0,eq:0}){
  const edits=[...figurePlan(source,chinese,offset).edits,...numberEquations(source,offset.eq)].sort((a,b)=>a.start-b.start);
  if(edits.some((e,i)=>i && (e.start<edits[i-1]!.end || e.start===edits[i-1]!.start)))
    throw new Error("Overlapping reference changes.");
  if (!edits.length) return edits;
  const after=applyReplacementEdits(source,edits);
  if(figurePlan(after,chinese,offset).edits.length || numberEquations(after,offset.eq).length)
    throw new Error("Ambiguous numbering. Review the captions and references first.");
  return edits;
}

export function technicalReport(source:string,chinese:boolean,rules:string[]=[],offset={fig:0,tab:0,eq:0}){
  const items:{line:number;label:string;column?:number}[]=reviewBeforeExport(source).map(item=>({line:item.line,label:item.kind+" · "+item.detail}));
  for(const eq of equationReview(source,offset.eq))if(eq.kind!=="formula")
    items.push({line:eq.line,label:"Equation · "+eq.kind+" · "+eq.text});
  try {
    const lines=splitTextLines(source);
    if(source.length>256*1024)items.push({line:0,label:chinese?"已跳过长文档的术语和单位检查":"Term and unit checks skipped for long document"});
    let line=0;
    for(const hint of proseHints(source,rules)){
      if(hint.kind!=="unit"&&hint.kind!=="term")continue;
      while(line+1<lines.length&&lines[line]!.end<=hint.start)line++;
      const label=hint.kind==="unit"?(chinese?"数值和单位之间需空格":"Separate number and unit"):
        source.slice(hint.start,hint.end)+" → "+hint.replacement;
      const column=hint.start-lines[line]!.start;
      items.push({line,column,label:label+" · "+(chinese?"列 ":"Col ")+(column+1)+" · "+lines[line]!.content.slice(Math.max(0,column-14),column+15)});
    }
    for(const edit of figurePlan(source,chinese,offset).edits){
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

export function chapterOffsets(sources:string[],zh:boolean){
  const offsets=[{fig:0,tab:0,eq:0}];
  for(const text of sources){
    const previous=offsets.at(-1)!;
    const counts=figurePlan(text,zh,previous).counts;
    offsets.push({...counts,eq:previous.eq+numberedEquations(text).length});
  }
  return offsets;
}

export function bookNumbering(sources:string[],zh:boolean,files?:string[]){
  const offset={fig:0,tab:0,eq:0};
  if (files && files.length !== sources.length) throw new Error("Chapter file count mismatch.");
  const paths = files?.map(file => path.resolve(file));
  if (paths && new Set(paths).size !== paths.length) throw new Error("Duplicate chapter path.");
  const targets=new Map<string,Map<string,string>>();
  const plans=sources.map((source,index)=>{
    const edits=technicalEdits(source,zh,offset);
    const after=applyReplacementEdits(source,edits);
    const { existing: captions, counts } = figurePlan(after, zh, offset);
    const equations = equationTargets(after);
    if(paths)targets.set(paths[index]!,new Map([...captions,...equations].map(item=>[item.slug,(index+1)+"."+item.label])));
    offset.fig = counts.fig;
    offset.tab = counts.tab;
    offset.eq += equations.length;
    return edits;
  });
  if(paths)sources.forEach((source,i)=>{
    const filePath = paths[i]!;
    const directory = path.dirname(filePath);
    const links=localLinks(source);
    const wanted = new Set<string>();
    for (const link of links) {
      if (!link.image && /^(?:om-(?:fig|tab)|eq)-\d+$/.test(link.fragment)) wanted.add(link.href);
    }
    if (!wanted.size) return;
    const ranges = destinationRanges(source, links, wanted);
    for(const [index,link] of links.entries()){
      const range=ranges.get(index);
      if(!range||link.image||path.isAbsolute(link.file))continue;
      const file=link.file?path.resolve(directory,link.file):filePath;
      const label=targets.get(file)?.get(link.fragment);
      if(!label)continue;
      const match=/\[(\d+\.(?:(?:Figure|Table|图|表) \d+|\(\d+\)))\]\($/.exec(source.slice(Math.max(0,range.start-80),range.start));
      if(match&&match[1]!==label)plans[i]!.push({start:range.start-match[0].length+1,end:range.start-2,newText:label});
    }
    plans[i]!.sort((a,b)=>a.start-b.start);
  });
  return plans;
}

import { proseHints, terminologyPairs } from "./chinese-hints";
import path from "node:path";
export function bookReport(files:{file:string;text:string;rules:string[]}[],zh:boolean){
  const index=new Map(files.map(f=>[path.resolve(f.file),documentAnchors(f.text)]));
  const offset={fig:0,tab:0,eq:0};
  return files.map(({file,text,rules})=>{
    const report=technicalReport(text,zh,rules,offset);
    offset.eq+=numberedEquations(text).length;
    const anchors=index.get(path.resolve(file))!;
    for(const anchor of anchors.duplicates)report.push({line:anchor.line,label:(zh?"重复锚点 ":"Duplicate anchor ")+anchor.slug});
    for(const link of localLinks(text)){
      if(link.image||!link.fragment||link.file.startsWith("/"))continue;
      const target=index.get(link.file?path.resolve(path.dirname(file),link.file):path.resolve(file));
      if(target&&!target.has(link.fragment)&&!report.some(r=>r.line===link.line&&r.label.includes(link.href)))
        report.push({line:link.line,label:(zh?"找不到引用目标 ":"Missing reference ")+link.href});
    }
    try{
      const next=figurePlan(text,zh,offset).counts;
      Object.assign(offset,next);
    }catch{/* A caption error is already listed for this chapter. */}
    return report.sort((a,b)=>a.line-b.line);
  });
}

import {parseWaveForm} from "./wave-form";
export function publicationIssues(text:string,zh:boolean,prior:string[]=[]){
  const offset=chapterOffsets(prior,zh).at(-1)!;
  const issues:{line:number;label:string;code:string;changes?:ReplacementEdit[];action?:string}[]=technicalReport(text,zh,[],offset)
    .filter(r=>r.column===undefined).map(r=>({...r,code:"publishing"}));
  const first = issues.find(i => /^(Caption or reference|题注或引用|Equation · (stale|unnumbered))/.test(i.label));
  if (first) {
    try{
      const changes=technicalEdits(text,zh,offset);
      if(changes.length)issues.unshift({line:first.line,
        label:zh?"可同步当前文档的编号及引用":"Document numbering and references can be synchronized",code:"publishing",changes});
    }catch{/* Ambiguous source must be resolved manually. */}
  }
  if (!text.includes("|") && !/wavedrom/i.test(text)) return issues.slice(0, 300);
  const lines=splitTextLines(text);
  for(const token of proseTokens(text)){
    if(token.type==="table_open"&&!token.level&&token.map){
      const width=parseTableRow(lines[token.map[0]]!.content)?.cells.length;
      if(!width||width>64)continue;
      for(let line=token.map[0]+2;line<token.map[1]&&issues.length<300;line++){
        const row=lines[line]!,parsed=parseTableRow(row.content);
        if(!parsed||!parsed.leadingPipe||!parsed.trailingPipe||parsed.cells.length===width)continue;
        const count=width-parsed.cells.length;
        issues.push({line,code:"publishing",label:zh?"表格列数不一致":"Mismatched table column count",
          action:count>0?(zh?"补齐行末空单元格":"Append missing empty cells"):undefined,
          changes:count>0?[{start:row.contentEnd,end:row.contentEnd,newText:"  |".repeat(count)}]:undefined});
      }
    }
    if(token.type!=="fence"||!token.map||!/^wavedrom(?:\s|$)/i.test(token.info.trim()))continue;
    try{
      // Validate only the models supported by the form.
      parseWaveForm(token.content);
    }catch(error){
      const line=Math.min(token.map[1]-1,token.map[0]+Number((error as {lineNumber?:number}).lineNumber??1));
      issues.push({line,label:"WaveDrom · "+String(error).slice(0,240),code:"wave"});
    }
  }
  return issues.sort((a,b)=>a.line-b.line).slice(0,300);
}
