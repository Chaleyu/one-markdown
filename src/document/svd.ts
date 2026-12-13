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
export function importSvd(xml:string){
  if(xml.length>2097152||/<!DOCTYPE|<!ENTITY|derivedFrom\s*=|<(?:cluster|dim|modifiedWriteValues|readAction|alternateRegister)\b/i.test(xml))
    throw Error("Expected a flat SVD without inheritance, arrays or side effects");
  const doc=new DOMParser({onError:(_,message)=>{throw Error(message);}}).parseFromString(xml,"application/xml");
  const root=doc.documentElement!;
  if(root.nodeName!=="device"||Number(get(root,"addressUnitBits")??8)!==8)throw Error("Expected a byte addressed SVD device");
  const blocks:string[]=[];
  for(const p of Array.from(root.getElementsByTagName("peripheral"))){
    for(const r of Array.from(p.getElementsByTagName("register"))){
      const prop=(key:string)=>get(r,key)??get(p,key)??get(root,key);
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
      const fields=Array.from(r.getElementsByTagName("field")).map(f=>({f,low:Number(get(f,"bitOffset")),width:Number(get(f,"bitWidth"))})).sort((a,b)=>a.low-b.low);
      for(const {f,low,width} of fields){
        if(low!==next)add(low-next,{name:"reserved"});
        const mode=get(f,"access")??prop("access");
        const key=[...access].find(([,v])=>v===mode)?.[0];
        if(mode&&!key)throw Error("Unsupported access: "+mode);
        const entries=Array.from(f.getElementsByTagName("enumeratedValue")).map(v=>[id(get(v,"name")??""),BigInt(get(v,"value")??"invalid").toString()]);
        add(width,{name:id(get(f,"name")??""),access:key,enum:entries.length?Object.fromEntries(entries):undefined});
      }
      if(next<bits)add(bits-next,{name:"reserved"});
      blocks.push("~~~wavedrom\n"+JSON.stringify({name:get(r,"name"),base:get(p,"baseAddress"),offset:get(r,"addressOffset"),config:{bits},reg},null,2)+"\n~~~");
    }
  }
  const text=blocks.join("\n\n");
  registerMap(text);
  return text;
}
