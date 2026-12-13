import JSON5 from "json5";
import MarkdownIt from "markdown-it";
import { blankFrontMatterLines } from "./frontmatter";
import { splitTextLines } from "./text-lines";
import { installMathBlockRule } from "./markdown-math-block";

const parser = new MarkdownIt({ html: true });
installMathBlockRule(parser);

export function waveBody(source: string, line: number) {
  const lines = splitTextLines(source);
  const token = parser.parse(blankFrontMatterLines(source), {}).find(t => t.type === "fence" &&
    !t.level && /^wavedrom(?:\s|$)/i.test(t.info.trim()) && t.map && t.map[0] <= line && t.map[1] > line);
  if (!token?.map) return;
  const [start, end] = token.map;
  const close = lines[end - 1]!;
  if (close.content.trim().length < token.markup.length ||
      ![...close.content.trim()].every(c => c === token.markup[0])) return;
  return { start: lines[start]!.end, end: close.start, line: start + 1, text: token.content };
}

export function parseWaveForm(text: string) {
  if (text.length > 1200000) throw new Error("WaveDrom input exceeds 1,200,000 characters.");
  const obj = JSON5.parse(text);
  const kind = obj?.signal ? "signal" : "reg";
  const rows = kind === "signal" && Array.isArray(obj.signal) ? signalRows(obj.signal) : obj?.[kind];
  if (!Array.isArray(rows) || !rows.length || rows.length > (kind==="signal"?200:128) || (obj.signal && obj.reg) ||
      rows.some(row => !row || typeof row !== "object" || Array.isArray(row) ||
        (row.name !== undefined && typeof row.name !== "string") ||
        (kind === "reg" ? !Number.isInteger(row.bits) || row.bits < 1 || row.bits > 1024 :
          typeof row.wave !== "string" || !row.wave || row.wave.length > 5000))) {
    throw new Error("Use a signal or register array (200 signals or 128 fields maximum).");
  }
  for (const row of rows) {
    if(kind==="reg"){
      validateField(row);
      if(row.resetMask!=null){
        if(row.reset==null)throw Error("Missing masked reset");
        validateField({bits:row.bits,reset:row.resetMask});
      }
      if(row.enum!=null){
        if(typeof row.enum!=="object"||Array.isArray(row.enum))throw Error("Invalid enum");
        for(const v of Object.values(row.enum)){
          if(typeof v!=="string"&&typeof v!=="number")throw Error("Invalid enum");
          try{validateField({bits:row.bits,reset:v});}catch{throw Error("Enum exceeds field width or is invalid.");}
        }
      }
    }
    if (kind === "signal" && ((row.period != null && !(Number.isFinite(row.period) && row.period > 0 && row.period <= 100)) ||
      (row.phase != null && !(Number.isFinite(row.phase) && Math.abs(row.phase) <= 100)))) {
      throw new Error("Invalid period or phase.");
    }
  }
  JSON.stringify(obj, (_, value) => {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Use finite numbers.");
    return value;
  });
  if (kind === "reg" && fieldRanges(rows, obj.config?.bits).overflow) {
    throw new Error("Fields exceed configured register width.");
  }
  return obj;
}

function signalRows(rows: unknown[], depth = 0): unknown[] {
  if (depth > 8) throw new Error("Signal groups exceed eight levels.");
  return rows.flatMap(row => {
    if (!Array.isArray(row)) return [row];
    if (typeof row[0] !== "string" || row.length < 2) throw new Error("Invalid signal group.");
    return signalRows(row.slice(1), depth + 1);
  });
}

// Only replace scalar tokens when the complete parse round-trips to the requested model.
export function patchWave(source: string, next: unknown, order?: number[]) {
  const tokens = (s: string) => [...s.matchAll(/\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[{}[\],:]|[^\s{}[\],:/"']+/g)]
    .filter(t => !t[0].startsWith("/"));
  try {
    const rows = (value: ReturnType<typeof parseWaveForm>) =>
      (value.signal ?? value.reg).flat(Infinity).filter((row: unknown) => typeof row === "object") as object[];
    const before = rows(parseWaveForm(source));
    const after = rows(next);
    if (before.length !== after.length) return;
    if (!order) {
      const keys = before.map(row => JSON.stringify(row));
      const inferred = after.map(row => keys.indexOf(JSON.stringify(row)));
      order = inferred.every(i => i >= 0) && new Set(inferred).size === before.length
        ? inferred : before.map((_,i) => i);
    }
    if (!Array.isArray(order) || order.length !== before.length || new Set(order).size !== before.length ||
        order.some(i => !Number.isInteger(i) || i < 0 || i >= before.length)) return;
    if (order.some((n,i) => n !== i)) {
      // Locate row objects in the signal/reg array, including nested groups.
      const spans: {start:number;end:number}[] = [];
      const lex = tokens(source);
      let braces = 0, depth = 0, start = 0;
      for (const [i,t] of lex.entries()) {
        const s = t[0];
        if (s === "[" && braces === 1 && (depth || /^(signal|reg)$/.test(lex[i-2]?.[0].replace(/['"]/g,"") ?? ""))) depth++;
        if (s === "]" && braces === 1 && depth) depth--;
        if (s === "{" && ++braces === 2 && depth) start = lex[i-1]!.index! + 1;
        if (s === "}" && --braces === 1 && depth) {
          const end = lex[i+1]!.index!;
          const chunk = source.slice(start,end);
          if (JSON.stringify(JSON5.parse(chunk)) !== JSON.stringify(before[spans.length])) return;
          if (source[start-1] === "," && /^[ \t]*\/\//.test(chunk)) return;
          spans.push({start,end});
        }
      }
      if (spans.length !== before.length) return;
      // A block comment after the comma on the previous row belongs to that row.
      const chunks = spans.map(span => source.slice(span.start,span.end));
      for (let i=1;i<spans.length;i++) {
        if (spans[i-1]!.end + 1 !== spans[i]!.start) continue;
        const tail = /^(?:[ \t]*\/\*[^\r\n]*?\*\/)+[ \t]*(?=\r?\n)/.exec(chunks[i]!);
        if (!tail) continue;
        chunks[i-1] += tail[0];
        chunks[i] = chunks[i]!.slice(tail[0].length);
      }
      for (let i = spans.length-1; i >= 0; i--) {
        const dest = spans[i]!;
        source = source.slice(0,dest.start) + chunks[order[i]!]! + source.slice(dest.end);
      }
    }
    const from = tokens(source);
    const to = tokens(JSON.stringify(next));
    const structural = (s: string) => /^[{}\[\],:]$/.test(s);
    const a = from.filter((t,i) => t[0] !== "," || !["}","]"].includes(from[i+1]?.[0] ?? ""));
    if (a.length !== to.length) return;
    let output = "", cursor = 0;
    for (const [i,t] of a.entries()) {
      const value = to[i]![0];
      if (structural(t[0])) {
        if (value !== t[0]) return;
      } else if (a[i+1]?.[0] !== ":" && JSON.stringify(JSON5.parse(t[0])) !== value) {
        output += source.slice(cursor, t.index) + value;
        cursor = t.index! + t[0].length;
      }
    }
    output += source.slice(cursor);
    if (JSON.stringify(parseWaveForm(output)) === JSON.stringify(next)) return output;
  } catch { return; }
}

export function nextLogic(state: string) {
  const cycle = ["0", "1", ".", "x", "z"];
  return cycle[(cycle.indexOf(state) + 1) % cycle.length]!;
}

export function fieldRanges(rows: {bits: number}[], width?: number) {
  let offset = 0;
  const fields = rows.map(({bits}) => {
    if (!Number.isInteger(bits) || bits < 1 || bits > 1024) throw new Error("Invalid field width.");
    const low = offset;
    offset += bits;
    return { low, high: offset - 1 };
  });
  return { fields, total: offset, overflow: width != null && offset > width };
}

export type WaveRow = {wave:string;node?:string;data?:unknown};
// Return replacements as a group so a short or annotated lane cannot cause a partial edit.
export function editPeriods(rows:WaveRow[],start:number,width:number,action:"insert"|"delete"|"paste",clip:string[]=[]) {
  if (!Number.isInteger(start)||start<0||!Number.isInteger(width)||width<1||!rows.length) return;
  const changes:WaveRow[]=[];
  for(const [i,row] of rows.entries()){
    const end=action==="insert"?start:start+width;
    if(end>row.wave.length || (action==="paste" && clip[i]?.length!==width))return;
    const removed=row.wave.slice(start,end);
    const inserted=action==="insert"?(start?".":"x").repeat(width):action==="delete"?"":clip[i]!;
    if(row.data!=null && (removed.match(/[=2-9]/g)?.length??0)!==(inserted.match(/[=2-9]/g)?.length??0))return;
    let wave=row.wave.slice(0,start)+inserted+row.wave.slice(end);
    if(!start && wave.startsWith(".")){
      const inherited=removed.replace(/\.+$/,"").slice(-1);
      if(action!=="delete" || !/^[01xzhHlLpPnN]$/.test(inherited))return;
      wave=inherited+wave.slice(1);
    }
    if(!wave || wave.length>5000)return;
    const change:WaveRow={wave};
    if(row.node!=null && action!=="paste"){
      if(typeof row.node!=="string" || /[^.]/.test(row.node.slice(start,end)))return;
      change.node=row.node.slice(0,start)+(start<row.node.length?".".repeat(inserted.length):"")+row.node.slice(end);
    }
    changes.push(change);
  }
  return changes;
}

export function laneTime(row:{period?:number;phase?:number}, index:number) {
  return index*(row.period??1)-(row.phase??0);
}
export function clockLane(cycles:number,period:number){
  if(!Number.isInteger(cycles)||cycles<1||cycles>2048||!(period>=1&&period<=100))throw RangeError("Invalid clock");
  return {name:"clk",wave:"p"+".".repeat(cycles-1),period};
}
export function busLane(input:string){
  const data=input.split(",").map(v=>v.trim());
  if(data.some(v=>!v)||data.length>2048)throw RangeError("Invalid bus");
  return {name:"bus",wave:"=".repeat(data.length),data};
}

export function validateField(row:{bits:number;access?:string;reset?:string|number}){
  if(row.access!=null&&!/^(rw|ro|wo|w1|rw1|w1c|w1s|rc|reserved)$/i.test(row.access))throw Error("Use RW, RO, WO, W1, RW1, W1C, W1S, RC or reserved.");
  if(row.reset!=null){
    const value=String(row.reset);
    if(value.length>1026||! /^(?:0x[\da-f]+|0b[01]+|\d+)$/i.test(value)||
       typeof row.reset==="number"&&!Number.isSafeInteger(row.reset)||BigInt(value)>=1n<<BigInt(row.bits))throw Error("Reset value exceeds field width or is invalid.");
  }
}
const header=["Name","Bits","Access","Reset","MSB","LSB"];
export function registerTable(text:string){
  const {reg,config,...extra}=parseWaveForm(text);
  if(!reg)throw Error("Expected a register");
  const {fields}=fieldRanges(reg);
  const rows=fields.map(({low,high},i)=>{
    const {name="",bits,access="",reset=""}=reg[i];
    if(/[|\r\n\\]/.test(name)||name.trim()!==name)throw Error("Unsupported field name");
    return [name,bits,access,reset,high,low];
  });
  const columns=config?.bits!=null?[...header,"Width"]:header;
  if(config?.bits!=null)for(const row of rows)row.push(config.bits);
  // URI-encoded JSON stays in one Markdown cell, including pipes and backslashes.
  const {bits:unused,...layout}=config??{};
  const metadataFields=reg.map(({name,bits,access,reset,...rest}:Record<string,unknown>)=>rest);
  if(Object.keys(extra).length||Object.keys(layout).length||metadataFields.some((x:object)=>Object.keys(x).length)){
    columns.push("WaveDrom");
    rows.forEach((row,i)=>row.push(encodeURIComponent(JSON.stringify({extra,layout,field:metadataFields[i]}))));
  }
  return [columns,columns.map(()=>"---"),...rows].map(cols=>"| "+cols.join(" | ")+" |").join("\n");
}
export function tableRegister(rows:string[][]){
  const extended=rows[0]?.at(-1)==="WaveDrom";
  const metadata=extended?rows.slice(1).map(row=>JSON.parse(decodeURIComponent(row.at(-1)!))):[];
  if(extended){
    if(metadata.some(m=>!m?.field||!m.extra||!m.layout||JSON.stringify([m.extra,m.layout])!==JSON.stringify([metadata[0].extra,metadata[0].layout])))throw Error("Inconsistent register metadata");
    rows=rows.map(row=>row.slice(0,-1));
  }
  const wide=rows[0]?.join(",")===[...header,"Width"].join(",");
  if(!wide && rows[0]?.join(",")!==header.join(","))throw Error("Expected "+header.join(", "));
  let next=0;
  const reg=rows.slice(1).map(([name,bits,access,reset,high,low],index)=>{
    if(low!==String(next)||high!==String(next+Number(bits)-1))throw Error("Inconsistent bit ranges");
    next+=Number(bits);
    return {...metadata[index]?.field,name,bits:Number(bits),access:access||undefined,reset:reset||undefined};
  });
  const width=wide?Number(rows[1]?.[6]):next;
  if(!Number.isSafeInteger(width)||width<next||wide&&rows.slice(1).some(row=>row[6]!==String(width)))throw Error("Invalid register width");
  const text=JSON.stringify({...metadata[0]?.extra,reg,config:{...metadata[0]?.layout,bits:width}},null,2);
  parseWaveForm(text);
  return "~~~wavedrom\n"+text+"\n~~~";
}

// Move a binary transition within the two adjacent runs.
export function moveEdge(wave:string,from:number,to:number){
  if(!/^[01][01.]*$/.test(wave)||from<1||to<1||from>=wave.length||to>=wave.length)return;
  const state=(at:number)=>wave.slice(0,at+1).replace(/[.]+$/,"").slice(-1);
  if(wave[from]==="."||state(from-1)===wave[from])return;
  const a=Math.min(from,to),b=Math.max(from,to);
  for(let i=a;i<=b;i++)if(i!==from&&wave[i]!==".")return;
  return wave.slice(0,a)+(from<to?".".repeat(b-a)+wave[from]:wave[from]+".".repeat(b-a))+wave.slice(b+1);
}

export function timedClock(cycles:number,period:number,high:number,phase:number){
  const clock=clockLane(cycles,period);
  if(!Number.isFinite(phase)||Math.abs(phase)>100)throw Error("Invalid phase");
  if(high===0)return {...clock,phase};
  if(!Number.isInteger(period)||!Number.isInteger(high)||high<1||high>=period||cycles*period>2048)throw Error("Invalid duty cycle");
  const pulse="1"+".".repeat(high-1)+"0"+".".repeat(period-high-1);
  return {name:"clk",wave:pulse.repeat(cycles),period:1,phase};
}

export function protocolLanes(name:string){
  switch(name){
    case "SPI":return [{name:"CS_n",wave:"10.......1"},{name:"SCLK",wave:"0p.......0"},{name:"MOSI",wave:"x========x",data:"D7 D6 D5 D4 D3 D2 D1 D0"}];
    case "I2C":return [{name:"SCL",wave:"1p........1"},{name:"SDA",wave:"0========01",data:"A6 A5 A4 A3 A2 A1 A0 W"}];
    case "UART":return [{name:"TX",wave:"10========1",data:"D0 D1 D2 D3 D4 D5 D6 D7"}];
    case "AXI":return [{name:"ACLK",wave:"p...."},{name:"WVALID",wave:"01..0"},{name:"WREADY",wave:"0..10"},{name:"WDATA",wave:"x=..x",data:"D0"}];
    case "FIFO":return [{name:"clk",wave:"p...."},{name:"wr_en",wave:"01.0."},{name:"rd_en",wave:"0..10"},{name:"empty",wave:"1.0.."}];
    case "Reset":return [{name:"clk",wave:"p...."},{name:"rst_n",wave:"0.1.."}];
    case "Valid/Ready":return [{name:"valid",wave:"01..0"},{name:"ready",wave:"0..1."},{name:"data",wave:"x=..x",data:"D0"}];
    case "AXI4-Lite":return [{name:"ACLK",wave:"p......"},{name:"AWVALID",wave:"010...."},{name:"AWREADY",wave:"01.0..."},{name:"WVALID",wave:"0.10..."},{name:"WREADY",wave:"0.1.0.."},{name:"BVALID",wave:"0...10."},{name:"BREADY",wave:"1......"}];
    case "APB":return [{name:"PCLK",wave:"p..."},{name:"PSEL",wave:"01.0"},{name:"PENABLE",wave:"0.10"},{name:"PADDR",wave:"x=.x",data:"ADDR"}];
    default:throw Error("Unknown protocol");
  }
}

export function registerCode(source:string,language:"c"|"sv"){
  const {reg,config}=parseWaveForm(source);
  if(!reg)throw Error("Expected register");
  const {total,fields}=fieldRanges(reg);
  const width=config?.bits??total;
  if(!Number.isInteger(width)||width>64||width<total)throw Error("Code export requires a register of 1–64 bits");
  const ids=new Set<string>();
  const out=language==="c"?["#pragma once","#include <stdint.h>"]:[];
  function declare(name:string,value:bigint){
    if(ids.has(name))throw Error("Duplicate field or enum: "+name);
    ids.add(name);
    const hex=value.toString(16).toUpperCase();
    out.push(language==="c"?"#define "+name+" UINT64_C(0x"+hex+")":
      "localparam logic ["+(width-1)+":0] "+name+" = "+width+"'h"+hex+";");
  }
  fields.forEach(({low},i)=>{
    const field=reg[i];
    if(/^reserved$/i.test(field.access)||/^reserved$/i.test(field.name))return;
    if(typeof field.name!=="string"||!/^[a-zA-Z]\w*$/.test(field.name))throw Error("Use ASCII field identifiers");
    const key="REG_"+field.name.toUpperCase();
    declare(key+"_SHIFT",BigInt(low));
    declare(key+"_MASK",((1n<<BigInt(field.bits))-1n)<<BigInt(low));
    if(field.reset!=null)declare(key+"_RESET",BigInt(field.reset)<<BigInt(low));
    if(field.resetMask!=null)declare(key+"_KNOWN",BigInt(field.resetMask)<<BigInt(low));
    if(field.enum!=null){
      if(typeof field.enum!=="object"||Array.isArray(field.enum))throw Error("Expected enum object");
      for(const [label,value] of Object.entries(field.enum)){
        if(!/^[A-Za-z]\w*$/.test(label)||typeof value!=="number"&&typeof value!=="string")throw Error("Invalid enum");
        validateField({bits:field.bits,reset:value});
        declare(key+"_"+label.toUpperCase(),BigInt(value)<<BigInt(low));
      }
    }
  });
  return out.join("\n")+"\n";
}

export function clockStats(wave:string,seconds:number){
  if(!/^[01.]+$/.test(wave)||wave.startsWith(".")||seconds<=0)return;
  let value="",high=0,first=-1,last=-1,cycles=0,used=0;
  for(const [i,ch] of [...wave].entries()){
    if(ch==="1"&&value==="0"){
      if(first<0)first=i;
      else{cycles++;last=i;used=high;}
    }
    if(ch!==".")value=ch;
    if(first>=0&&value==="1")high++;
  }
  if(cycles)return {hz:cycles/((last-first)*seconds),duty:100*used/(last-first)};
}

export function vcdSignals(text:string){
  const scope:string[]=[],signals=new Map<string,{name:string;width:number}>();
  for(const [,cmd,args] of text.split(/\$enddefinitions\s+\$end/,1)[0]!.replace(/\$comment\b[\s\S]*?\$end/g,"").matchAll(/\$(scope|upscope|var)\s+([\s\S]*?)\$end/g)){
    const [type,bits,id,name]=args!.trim().split(/\s+/);
    if(cmd==="scope"){if(scope.length>64)throw Error("VCD nesting limit");scope.push(bits??"");}
    else if(cmd==="upscope")scope.pop();
    else if(id&&name&&type!=="real"&&Number.isInteger(Number(bits))&&Number(bits)>0&&Number(bits)<=256&&!signals.has(id)){
      if(signals.size>=4096)throw Error("VCD signal limit");
      signals.set(id,{name:[...scope,name].join("."),width:Number(bits)});
    }
  }
  return signals;
}

export function importVcd(text:string,first:number,step:number,count:number,selected?:string[],radix=16){
  if(text.length>4194304||![first,step,count,first+step*count].every(Number.isSafeInteger)||first<0||step<1||count<1||count>1024)throw Error("Invalid VCD window");
  const split=text.split(/\$enddefinitions\s+\$end/);
  if(split.length!==2)throw Error("Missing VCD definitions");
  const vars=new Map<string,{name:string;width:number;wave:string;value:string;prev:string;data:string[]}>();
  for(const [id,info] of vcdSignals(text)){
    if(selected?!selected.includes(id):info.width!==1)continue;
    if(vars.size>=64)throw Error("Select at most 64 signals");
    vars.set(id,{...info,wave:"",value:"x",prev:"",data:[]});
  }
  if(!vars.size)throw Error("No selected VCD signals");
  let index=0,time=0;
  function emit(until:number){
    while(index<count&&first+index*step<until){
      for(const v of vars.values()){
        if(v.prev===v.value)v.wave+=".";
        else if(v.width===1)v.wave+=v.value;
        else{
          v.wave+="=";
          const bits=v.value.padStart(v.width,/^[xz]/.test(v.value)?v.value[0]:"0");
          v.data.push(/[xz]/.test(bits)||radix===2?bits:(radix===16?"0x":"")+BigInt("0b"+bits).toString(radix).toUpperCase());
        }
        v.prev=v.value;
      }
      index++;
    }
  }
  let vector:string|undefined;
  for(const word of split[1]!.replace(/\$comment\b[\s\S]*?\$end/g,"").split(/\s+/)){
    if(!word)continue;
    if(vector!==undefined){
      const v=vars.get(word);
      if(v&&vector){
        if(!/^[01xz]+$/.test(vector)||vector.length>v.width)throw Error("Invalid VCD bus");
        v.value=vector;
      }
      vector=undefined;continue;
    }
    if(/^[br]/i.test(word)){vector=/^b/i.test(word)?word.slice(1).toLowerCase():"";continue;}
    if(word.startsWith("#")){
      const next=Number(word.slice(1));
      if(!Number.isSafeInteger(next)||next<time)throw Error("Invalid VCD timestamp");
      emit(next);time=next;if(index===count)break;
    }else if(/^[01xz]/i.test(word)){
      const v=vars.get(word.slice(1));if(v)v.value=word[0]!.toLowerCase();
    }
  }
  emit(Infinity);
  const scale=split[0]!.match(/\$timescale\s+(\d+\s*[fpnum]?s)/)?.[1]??"tick";
  const model={head:{text:"VCD "+scale+" · start "+first+" · step "+step},signal:Array.from(vars.values(),({name,wave,data})=>({name,wave,...data.length?{data}:{}}))};
  parseWaveForm(JSON.stringify(model));
  return model;
}

export function waveWindow(rows:{wave:string;name?:string;data?:string|string[]}[],start:number,length=64){
  return rows.map(row=>{
    const previous=row.wave.slice(0,start);
    const state=previous.replace(/[.|]+$/,"").slice(-1)||"x";
    const wave=row.wave.slice(start,start+length)||"x";
    const labels=typeof row.data==="string"?row.data.split(/\s+/):row.data;
    const inherited=wave.startsWith(".")?state:"";
    const skip=(previous.match(/[=2-9]/g)?.length??0)-Number(/[=2-9]/.test(inherited));
    return {name:row.name,wave:inherited?state+wave.slice(1):wave,data:labels?.slice(Math.max(0,skip),Math.max(0,skip)+(wave.match(/[=2-9]/g)?.length??0)+Number(/[=2-9]/.test(inherited)))};
  });
}

function addressPart(value:unknown){
  if(typeof value!=="string"&&typeof value!=="number"||typeof value==="number"&&!Number.isSafeInteger(value)||
    !/^(?:0x[\da-f]{1,16}|\d{1,20})$/i.test(String(value)))throw Error("Invalid register address");
  return BigInt(value);
}
export function registerMap(source:string){
  const entries=[];
  const names=new Set<string>();
  for(const token of parser.parse(blankFrontMatterLines(source),{})){
    if(token.type!=="fence"||token.level||!/^wavedrom(?:\s|$)/i.test(token.info))continue;
    const {reg,config,name,base=0,offset,alternateRegister,alternateGroup}=parseWaveForm(token.content);
    if(!reg)continue;
    if(typeof name!=="string"||!/^[a-zA-Z]\w*$/.test(name)||names.has(name.toUpperCase()))throw Error("Expected distinct register name at line "+(token.map![0]+1));
    names.add(name.toUpperCase());
    const {fields,total}=fieldRanges(reg);
    const bits=config?.bits??total;
    if(![8,16,32,64].includes(bits))throw Error("Expected 8/16/32/64 bits");
    const address=addressPart(base)+addressPart(offset),end=address+BigInt(bits/8);
    if(end>1n<<64n)throw Error("Address overflow");
    let reset=0n,known=0n;
    fields.forEach(({low},i)=>{
      const field=reg[i];
      if(field.reset!=null){
        reset|=BigInt(field.reset)<<BigInt(low);
        known|=BigInt(field.resetMask??((1n<<BigInt(field.bits))-1n))<<BigInt(low);
      }
    });
    for(const alias of [alternateRegister,alternateGroup])if(alias!=null&&(typeof alias!=="string"||!/^[A-Za-z_]\w*$/.test(alias)))throw Error("Invalid register alias");
    entries.push({address,end,alternateRegister:alternateRegister?.toUpperCase(),alternateGroup,name:name.toUpperCase(),bits,reset,known,free:bits-total,text:token.content});
  }
  entries.sort((a,b)=>a.address<b.address?-1:a.address>b.address?1:0);
  const byName=new Map(entries.map(r=>[r.name,r]));
  const groups=new Map<string,bigint>();
  for(const r of entries){
    if(r.alternateRegister){
      const original=byName.get(r.alternateRegister);
      if(!original||original===r||original.address!==r.address||original.bits!==r.bits||original.alternateRegister)throw Error("Invalid alternateRegister");
    }
    if(r.alternateGroup){
      const address=groups.get(r.alternateGroup);
      if(address!==undefined&&address!==r.address)throw Error("Invalid alternateGroup");
      groups.set(r.alternateGroup,r.address);
    }
  }
  for(let i=1;i<entries.length;i++){
    const a=entries[i-1]!,b=entries[i]!;
    if(b.address>=a.end)continue;
    const same=(a.alternateRegister??a.name)===(b.alternateRegister??b.name);
    if(a.address!==b.address||a.bits!==b.bits||!(same||a.alternateGroup&&a.alternateGroup===b.alternateGroup))
      throw Error("Address overlap: "+a.name+", "+b.name);
  }
  if(!entries.length)throw Error("Expected WaveDrom registers with name, base and offset");
  return entries;
}

export function mapOutput(source:string,format:"markdown"|"c"|"sv"|"rust"|"gaps"){
  const rows=registerMap(source),hex=(n:bigint)=>"0x"+n.toString(16).toUpperCase();
  if(format==="gaps")return ["| Start | End (inclusive) | Region | Bytes |","|---|---|---|---|",
    ...rows.flatMap((r,i)=>{
      const prior=rows[i-1]?.end??r.address;
      const line=(start:bigint,end:bigint,label:string)=>"| "+hex(start)+" | "+hex(end-1n)+" | "+label+" | "+(end-start)+" |";
      return [...prior<r.address?[line(prior,r.address,"—")]:[],line(r.address,r.end,r.name)];
    })].join("\n");
  if(format==="markdown")return ["| Register | Address | Bits | Reset | Known mask | Unused bits |","|---|---|---|---|---|---|",
    ...rows.map(r=>"| "+[r.name,hex(r.address),r.bits,hex(r.reset),hex(r.known),r.free].join(" | ")+" |")].join("\n");
  const lines=format==="c"?["#pragma once","#include <stdint.h>"]:format==="sv"?["package register_map;"]:[];
  const symbols=new Set<string>();
  for(const row of rows){
    const constants=registerCode(row.text,"c");
    const items:[string,bigint][]=[["ADDR",row.address],["RESET",row.reset],["KNOWN",row.known]];
    for(const match of constants.matchAll(/^#define REG_(\w+) UINT64_C\((0x[\dA-F]+)\)$/gm))items.push([match[1]!,BigInt(match[2]!)]);
    for(const [key,value] of items){
      const name="REG_"+row.name+"_"+key;
      if(symbols.has(name))throw Error("Duplicate symbol: "+name);
      symbols.add(name);
      lines.push(format==="c"?"#define "+name+" UINT64_C("+hex(value)+")":format==="rust"?"pub const "+name+": u64 = "+hex(value)+";":
        "  localparam logic [63:0] "+name+" = 64'h"+hex(value).slice(2)+";");
    }
  }
  if(format==="sv")lines.push("endpackage");
  return lines.join("\n")+"\n";
}
