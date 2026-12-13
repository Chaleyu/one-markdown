import {DOMParser,type Element} from "@xmldom/xmldom";
import {registerMap,parseWaveForm} from "./wave-form";

const access=new Map([["rw","read-write"],["ro","read-only"],["wo","write-only"]]);
function id(name:string){
  if(!/^[A-Za-z_]\w*$/.test(name))throw Error("Expected an identifier: "+name);
  return name;
}
export function exportSvd(text:string){
  const regs=registerMap(text).map(r=>{
    let low=0;
    const fields=parseWaveForm(r.text).reg.map((field:any)=>{
      const offset=low;low+=field.bits;
      if(/^reserved$/i.test(field.access??"")||/^reserved$/i.test(field.name??""))return "";
      const mode=access.get(field.access?.toLowerCase());
      if(field.access&&!mode)throw Error("Unsupported access: "+field.access);
      const enums=Object.entries(field.enum??{}).map(([name,value])=>
        "<enumeratedValue><name>"+id(name)+"</name><value>"+BigInt(String(value))+"</value></enumeratedValue>").join("");
      return "<field><name>"+id(field.name??"")+"</name><bitOffset>"+offset+"</bitOffset><bitWidth>"+field.bits+"</bitWidth>"+
        (mode?"<access>"+mode+"</access>":"")+(enums?"<enumeratedValues>"+enums+"</enumeratedValues>":"")+"</field>";
    }).join("");
    return "<register><name>"+r.name+"</name><addressOffset>0x"+r.address.toString(16)+"</addressOffset><size>"+r.bits+
      "</size><resetValue>"+r.reset+"</resetValue><resetMask>"+r.known+"</resetMask>"+(fields?"<fields>"+fields+"</fields>":"")+"</register>";
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<device schemaVersion="1.3"><name>Markdown</name><version>1</version><description>Register map</description><addressUnitBits>8</addressUnitBits><width>32</width>\n<peripherals><peripheral><name>REGS</name><baseAddress>0</baseAddress><registers>\n'+regs.join("\n")+"\n</registers></peripheral></peripherals></device>";
}

function children(node:Element,key:string){
  return Array.from(node.childNodes).filter((c):c is Element=>c.nodeType===1&&c.nodeName===key);
}
const get=(node:Element,key:string)=>children(node,key)[0]?.textContent?.trim();
function indexedNames(reg:Element){
  const name=get(reg,"name")??"";
  if(!get(reg,"dim"))return [{name,delta:0n}];
  const count=Number(get(reg,"dim")),increment=BigInt(get(reg,"dimIncrement")??0);
  if(!Number.isInteger(count)||count<1||count>1024||increment<=0n||!name.includes("%s"))throw Error("Invalid register array");
  const range=get(reg,"dimIndex");
  const span=/^(\d+)-(\d+)$/.exec(range??"");
  const labels=span||!range?Array.from({length:count},(_,i)=>String(Number(span?.[1]??0)+i)):range.split(",").map(s=>s.trim());
  if(labels.length!==count||span&&Number(span[2])-Number(span[1])+1!==count||labels.some(l=>!/^\w{1,48}$/.test(l)))
    throw Error("Invalid dimIndex");
  return labels.map((label,i)=>({name:id(name.replace(/\[%s\]|%s/,label)),delta:BigInt(i)*increment}));
}

function fieldSpan(f:Element){
  const range=/^\[(\d+):(\d+)\]$/.exec(get(f,"bitRange")??"");
  const low=Number(range?.[2]??get(f,"lsb")??get(f,"bitOffset"));
  const high=Number(range?.[1]??get(f,"msb"));
  const width=get(f,"bitWidth");
  if(!Number.isInteger(low)||low<0||low>=64)throw Error("Invalid field offset");
  return {f,low,width:width===undefined?high-low+1:Number(width)};
}

export function importSvd(xml:string){
  if(xml.length>2097152||/<!DOCTYPE|<!ENTITY|<(?:cluster|modifiedWriteValues|readAction|alternateRegister)\b/i.test(xml))
    throw Error("Unsupported SVD structure or side effects");
  const doc=new DOMParser({onError:(_,message)=>{throw Error(message);}}).parseFromString(xml,"application/xml");
  const root=doc.documentElement!;
  if(root.nodeName!=="device"||Number(get(root,"addressUnitBits")??8)!==8)throw Error("Expected a byte addressed SVD device");
  const blocks:string[]=[];
  let remaining=2097152;
  for(const element of Array.from(root.getElementsByTagName("*"))){
    if(element.hasAttribute("derivedFrom")&&element.nodeName!=="register"||
      element.nodeName==="dim"&&element.parentNode?.nodeName!=="register")throw Error("Only register arrays and register inheritance are supported");
  }
  for(const p of Array.from(root.getElementsByTagName("peripheral"))){
    const regs=Array.from(p.getElementsByTagName("register"));
    const names=new Map(regs.map(r=>[get(r,"name"),r]));
    if(names.size!==regs.length)throw Error("Duplicate SVD register");
    const base=get(p,"baseAddress");
    if(!base)throw Error("Missing baseAddress");
    for(const r of regs){
      const chain=[r];
      while(chain.at(-1)!.hasAttribute("derivedFrom")){
        const parent=names.get(chain.at(-1)!.getAttribute("derivedFrom")!);
        if(!parent||chain.includes(parent)||chain.length>=32||get(parent,"dim"))throw Error("Invalid register inheritance");
        chain.push(parent);
      }
      const sourceFields=chain.find(item=>children(item,"fields").length);
      const prop=(key:string)=>chain.map(item=>get(item,key)).find(v=>v!==undefined)??get(p,key)??get(root,key);
      const bits=Number(prop("size")??get(root,"width"));
      if(![8,16,32,64].includes(bits)||blocks.length>=1024)throw Error("Unsupported size or register count");
      const reset=BigInt(prop("resetValue")??0),known=BigInt(prop("resetMask")??(prop("resetValue")?(1n<<BigInt(bits))-1n:0n));
      if(reset<0n||known<0n||(reset|known)>=1n<<BigInt(bits))throw Error("Invalid reset mask");
      const reg:Record<string,unknown>[]=[];
      let next=0;
      function add(width:number,attrs:object){
        if(!Number.isInteger(width)||width<=0||next+width>bits)throw Error("Invalid field range");
        const mask=(1n<<BigInt(width))-1n,shift=BigInt(next),valid=(known>>shift)&mask;
        if(valid&&valid!==mask)throw Error("Partial field reset masks are unsupported");
        reg.push({...attrs,bits:width,reset:valid?"0x"+((reset>>shift)&mask).toString(16):undefined});
        next+=width;
      }
      const fields=(sourceFields?Array.from(sourceFields.getElementsByTagName("field")):[]).map(fieldSpan).sort((a,b)=>a.low-b.low);
      for(const {f,low,width} of fields){
        if(low!==next)add(low-next,{name:"reserved"});
        const mode=get(f,"access")??prop("access");
        const key=[...access].find(([,v])=>v===mode)?.[0];
        if(mode&&!key)throw Error("Unsupported access: "+mode);
        const entries=Array.from(f.getElementsByTagName("enumeratedValue")).map(v=>[id(get(v,"name")??""),BigInt(get(v,"value")??"invalid").toString()]);
        add(width,{name:id(get(f,"name")??""),access:key,enum:entries.length?Object.fromEntries(entries):undefined});
      }
      if(next<bits)add(bits-next,{name:"reserved"});
      const offset=get(r,"addressOffset");
      if(!offset)throw Error("Missing addressOffset");
      for(const item of indexedNames(r)){
        const block="~~~wavedrom\n"+JSON.stringify({name:item.name,base,offset:String(BigInt(offset)+item.delta),config:{bits},reg},null,2)+"\n~~~";
        if(blocks.length>=1024||(remaining-=block.length)<0)throw Error("Expanded SVD limit exceeded");
        blocks.push(block);
      }
    }
  }
  const text=blocks.join("\n\n");
  registerMap(text);
  return text;
}
