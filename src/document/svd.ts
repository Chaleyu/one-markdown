import {isDeepStrictEqual} from "node:util";
import {DOMParser,XMLSerializer,type Element} from "@xmldom/xmldom";
import {registerMap,parseWaveForm} from "./wave-form";

const access=new Map([["rw","read-write"],["ro","read-only"],["wo","write-only"],["w1","writeOnce"],["rw1","read-writeOnce"]]);
function id(name:string){
  if(!/^[A-Za-z_]\w*$/.test(name))throw Error("Expected an identifier: "+name);
  return name;
}
function fieldEffects(write?:string,read?:string){
  if(write!==undefined&&!["oneToClear","oneToSet","oneToToggle","zeroToClear","zeroToSet","zeroToToggle","clear","set","modify"].includes(write))
    throw Error("Invalid modifiedWriteValues");
  if(read!==undefined&&!["clear","set","modify","modifyExternal"].includes(read))throw Error("Invalid readAction");
  return (write?"<modifiedWriteValues>"+write+"</modifiedWriteValues>":"")+(read?"<readAction>"+read+"</readAction>":"");
}
type Constraint={minimum:string;maximum:string}|{writeAsRead:boolean}|{useEnumeratedValues:boolean};
function constraintXml(c:Constraint|undefined,width:number){
  if(c===undefined)return "";
  const wrap=(key:string,value:boolean)=>{
    if(typeof value!=="boolean")throw Error("Invalid write constraint");
    return "<"+key+">"+value+"</"+key+">";
  };
  let body:string;
  if("writeAsRead" in c)body=wrap("writeAsRead",c.writeAsRead);
  else if("useEnumeratedValues" in c)body=wrap("useEnumeratedValues",c.useEnumeratedValues);
  else{
    const min=BigInt(c.minimum),max=BigInt(c.maximum);
    if(min<0n||max<min||max>=1n<<BigInt(width))throw Error("Invalid write range");
    body="<range><minimum>"+min+"</minimum><maximum>"+max+"</maximum></range>";
  }
  return "<writeConstraint>"+body+"</writeConstraint>";
}
function constraint(chain:Element[],width:number):Constraint|undefined{
  for(const node of chain){
    const c=children(node,"writeConstraint")[0];
    if(!c)continue;
    const range=children(c,"range")[0];
    if(range){
      const value={minimum:get(range,"minimum")??"invalid",maximum:get(range,"maximum")??"invalid"};
      constraintXml(value,width);
      return value;
    }
    for(const key of ["writeAsRead","useEnumeratedValues"] as const){
      const value=get(c,key);
      if(value!==undefined&&/^(true|false|0|1)$/.test(value))return {[key]:value==="true"||value==="1"} as Constraint;
    }
    throw Error("Invalid write constraint");
  }
}

export function exportSvd(text:string,flat=false){
  // Recompute the projection before trusting a saved source. Never silently
  // drop user changes or restore a stale snapshot.
  const header=/^(~{4,})xml cmsis-svd-source\r?\n/gm;
  const match=header.exec(text);
  if(match&&!flat){
    const start=header.lastIndex;
    const end=text.indexOf("\n"+match[1],start);
    if(end<0||!/^\s*$/.test(text.slice(end+1+match[1]!.length).split("\n",1)[0]!)||header.exec(text))throw Error("Expected one complete SVD source block");
    const xml=text.slice(start,end).replace(/\r$/,"");
    const origins=new Map<string,Element>();
    const original=registerMap(projectSvd(xml,origins));
    const edited=registerMap(text);
    const models=(rows:typeof original)=>rows.map(r=>parseWaveForm(r.text));
    const desired=models(edited);
    if(isDeepStrictEqual(models(original),desired))return xml;
    // Patch explicit reset values in the original tree. Arrays and inherited
    // nodes may be shared, so verify the entire projection before returning.
    const failure="Registers changed. Choose Export flat SVD to export edits without the original device metadata.";
    const changed=new Map<Element,bigint>();
    for(const row of edited){
      const node=origins.get(row.name);
      const value=node&&children(node,"resetValue")[0];
      if(!value||BigInt(value.textContent!.trim())===row.reset)continue;
      if(changed.has(value)&&changed.get(value)!==row.reset)throw Error(failure);
      changed.set(value,row.reset);
    }
    if(!changed.size)throw Error(failure);
    for(const [node,reset] of changed)node.textContent="0x"+reset.toString(16);
    const updated=new XMLSerializer().serializeToString(changed.keys().next().value!.ownerDocument!);
    const projected=models(registerMap(projectSvd(updated)));
    for(const model of [...projected,...desired]){
      for(const field of model.reg)if(field.reset!=null)field.reset=BigInt(field.reset).toString();
    }
    if(!isDeepStrictEqual(projected,desired))throw Error(failure);
    return updated;
  }
  const regs=registerMap(text).map(r=>{
    let low=0;
    const model=parseWaveForm(r.text);
    const fields=model.reg.map((field:any)=>{
      const offset=low;low+=field.bits;
      if(/^reserved$/i.test(field.access??"")||/^reserved$/i.test(field.name??""))return "";
      const code=field.access?.toLowerCase();
      const mode=access.get(code)??(code==="rc"?"read-only":code==="w1c"||code==="w1s"?"read-write":undefined);
      const write=field.modifiedWriteValues??(code==="w1c"?"oneToClear":code==="w1s"?"oneToSet":undefined);
      const read=field.readAction??(code==="rc"?"clear":undefined);
      const effects=fieldEffects(write,undefined)+constraintXml(field.writeConstraint,field.bits)+fieldEffects(undefined,read);
      if(field.access&&!mode)throw Error("Unsupported access: "+field.access);
      const patterns=Object.entries(field.enumPatterns??{}).map(([name,v])=>{
        if(v!==null&&(typeof v!=="string"||!/^#[01xX]+$/.test(v)||v.length>field.bits+1))throw Error("Invalid enum pattern");
        const tag=v===null?"<isDefault>true</isDefault>":"<value>"+v+"</value>";
        return "<enumeratedValue><name>"+id(name)+"</name>"+tag+"</enumeratedValue>";
      }).join("");
      const enums=patterns+Object.entries(field.enum??{}).map(([name,value])=>
        "<enumeratedValue><name>"+id(name)+"</name><value>"+BigInt(String(value))+"</value></enumeratedValue>").join("");
      return "<field><name>"+id(field.name??"")+"</name><bitOffset>"+offset+"</bitOffset><bitWidth>"+field.bits+"</bitWidth>"+
        (mode?"<access>"+mode+"</access>":"")+effects+(enums?"<enumeratedValues>"+enums+"</enumeratedValues>":"")+"</field>";
    }).join("");
    const alias=r.alternateRegister?"<alternateRegister>"+id(r.alternateRegister)+"</alternateRegister>":
      r.alternateGroup?"<alternateGroup>"+id(r.alternateGroup)+"</alternateGroup>":"";
    return "<register><name>"+r.name+"</name>"+alias+"<addressOffset>0x"+r.address.toString(16)+"</addressOffset><size>"+r.bits+
      "</size><resetValue>"+r.reset+"</resetValue><resetMask>"+r.known+"</resetMask>"+constraintXml(model.writeConstraint,r.bits)+(fields?"<fields>"+fields+"</fields>":"")+"</register>";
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
  let range=get(reg,"dimIndex");
  const letters=/^([A-Za-z])-([A-Za-z])$/.exec(range??"");
  if(letters){
    const start=letters[1]!.charCodeAt(0);
    if(letters[2]!.charCodeAt(0)-start+1!==count)throw Error("Invalid dimIndex");
    range=Array.from({length:count},(_,i)=>String.fromCharCode(start+i)).join(",");
  }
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
  return {f,low,width:width===undefined?(Number.isNaN(high)?1:high-low+1):Number(width)};
}

export function importSvd(xml:string){
  const body=projectSvd(xml);
  let length=4;
  for(const match of xml.matchAll(/^[ \t]*(~+)/gm))length=Math.max(length,match[1]!.length+1);
  const fence="~".repeat(length);
  return body+"\n\n"+fence+"xml cmsis-svd-source\n"+xml+"\n"+fence;
}
function projectSvd(xml:string,origins?:Map<string,Element>){
  if(Buffer.byteLength(xml)>2097152||/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error("Unsupported SVD structure or side effects");
  const doc=new DOMParser({onError:(_,message)=>{throw Error(message);}}).parseFromString(xml,"application/xml");
  const root=doc.documentElement!;
  if(root.nodeName!=="device"||Number(get(root,"addressUnitBits")??8)!==8)throw Error("Expected a byte addressed SVD device");
  const blocks:string[]=[];
  let remaining=2097152;
  const kinds=new Set(["peripheral","cluster","register","field","enumeratedValues"]);
  const lookup=new Map<string,Element>();
  const scopes=new Map<Element,string>();
  let nodes=0,expanded=0;
  function index(node:Element,scope:string,depth:number){
    if(node.nodeName==="vendorExtensions")return;
    if(++nodes>100000||depth>64)throw Error("SVD structure limit");
    if(node.hasAttribute("derivedFrom")&&!kinds.has(node.nodeName))throw Error("Unsupported inheritance");
    if(node.nodeName==="dim"&&!kinds.has(node.parentNode!.nodeName))throw Error("Unsupported array");
    if(kinds.has(node.nodeName)){
      scopes.set(node,scope);
      const name=get(node,"name");
      if(name){
        const key=node.nodeName+":"+scope+name;
        if(lookup.has(key))throw Error("Duplicate SVD name "+name);
        lookup.set(key,node);
        scope+=name+".";
      }
    }
    for(const child of Array.from(node.childNodes))if(child.nodeType===1)index(child as Element,scope,depth+1);
  }
  index(root,"",0);
  function lineage(node:Element){
    const chain=[node];
    while(node.hasAttribute("derivedFrom")){
      const name=node.getAttribute("derivedFrom")!;
      const prefix=node.nodeName+":";
      const parent=lookup.get(prefix+scopes.get(node)+name)??lookup.get(prefix+name);
      if(!parent||chain.includes(parent)||chain.length>=32)throw Error("Invalid SVD inheritance "+name);
      chain.push(parent);
      node=parent;
    }
    return chain;
  }
  const property=(chain:Element[],key:string)=>{
    for(const entry of chain){
      const value=get(entry,key);
      if(value!==undefined)return value;
    }
    return undefined;
  };
  const peripherals=children(children(root,"peripherals")[0]??root,"peripheral");
  for(const p of peripherals){
    const parents=lineage(p);
    const baseAddress=property(parents,"baseAddress");
    if(!baseAddress)throw Error("Missing baseAddress");
    const container=parents.flatMap(q=>children(q,"registers"))[0];
    if(!container)continue;
    for(const unit of indexedNames(p)){
      const prefix=peripherals.length>1||get(p,"dim")?id(unit.name)+"_":"";
      visit(container,BigInt(baseAddress)+unit.delta,prefix,[...parents,root],0);
    }
  }
  function visit(container:Element,addr:bigint,prefix:string,defaults:Element[],depth:number){
    if(depth>16||++expanded>4096)throw Error("Expanded cluster limit");
    for(const cluster of children(container,"cluster")){
      const ancestry=lineage(cluster);
      const members=ancestry.find(el=>children(el,"register").length||children(el,"cluster").length);
      const offset=property(ancestry,"addressOffset");
      if(!members||!offset)throw Error("Incomplete cluster");
      for(const item of indexedNames(cluster))
        visit(members,addr+BigInt(offset)+item.delta,prefix+id(item.name)+"_",[...ancestry,...defaults],depth+1);
    }
    for(const r of children(container,"register")){
      const base=String(addr);
      const chain=lineage(r);
      const sourceFields=chain.find(item=>children(item,"fields").length);
      const prop=(key:string)=>property(chain,key)??property(defaults,key);
      const bits=Number(prop("size")??get(root,"width"));
      if(![8,16,32,64].includes(bits)||blocks.length>=1024)throw Error("Unsupported size or register count");
      const reset=BigInt(prop("resetValue")??0),known=BigInt(prop("resetMask")??(prop("resetValue")?(1n<<BigInt(bits))-1n:0n));
      if(reset<0n||known<0n||(reset|known)>=1n<<BigInt(bits))throw Error("Invalid reset mask");
      const reg:Record<string,unknown>[]=[];
      let next=0;
      function add(width:number,attrs:object){
        if(!Number.isInteger(width)||width<=0||next+width>bits)throw Error("Invalid field range");
        const mask=(1n<<BigInt(width))-1n,shift=BigInt(next),valid=(known>>shift)&mask;

        reg.push({...attrs,bits:width,resetMask:valid&&valid!==mask?"0x"+valid.toString(16):undefined,reset:valid?"0x"+((reset>>shift)&mask).toString(16):undefined});
        next+=width;
      }
      const fields=[];
      for(const field of sourceFields?children(children(sourceFields,"fields")[0]!,"field"):[]){
        const ancestry=lineage(field);
        const location=ancestry.find(f=>["bitRange","bitOffset","lsb"].some(k=>get(f,k)!==undefined));
        if(!location)throw Error("Missing field offset");
        const span=fieldSpan(location);
        for(const item of indexedNames(field)){
          if(fields.length>=bits)throw Error("Too many fields");
          fields.push({name:id(item.name),ancestry,low:span.low+Number(item.delta),
            width:Number(property(ancestry,"bitWidth")??span.width)});
        }
      }
      fields.sort((a,b)=>a.low-b.low);
      for(const {name,ancestry,low,width} of fields){
        if(low!==next)add(low-next,{name:"reserved"});
        const mode=property(ancestry,"access")??prop("access");
        const key=[...access].find(([,v])=>v===mode)?.[0];
        if(mode&&!key)throw Error("Unsupported access: "+mode);
        const owner=ancestry.find(f=>children(f,"enumeratedValues").length);
        const entries=new Map<string,string>();
        const patterns=new Map<string,string|null>();
        for(const group of owner?children(owner,"enumeratedValues"):[]){
          const source=lineage(group).find(v=>children(v,"enumeratedValue").length);
          if(!source)throw Error("Missing enumerated values");
          for(const value of children(source,"enumeratedValue")){
            const label=id(get(value,"name")??"");
            const raw=get(value,"value");
            if(/^(true|1)$/.test(get(value,"isDefault")??"")){
              patterns.set(label,null);continue;
            }
            if(raw&&/^#[01xX]+$/.test(raw)&&/[xX]/.test(raw)){
              if(raw.length>width+1)throw Error("Invalid enum pattern");
              patterns.set(label,raw);continue;
            }
            const number=BigInt((raw??"invalid").replace(/^#/,"0b")).toString();
            if(entries.has(label)&&entries.get(label)!==number)throw Error("Ambiguous enumerated value");
            entries.set(label,number);
          }
        }
        const modifiedWriteValues=property(ancestry,"modifiedWriteValues")??prop("modifiedWriteValues");
        const readAction=property(ancestry,"readAction")??prop("readAction");
        fieldEffects(modifiedWriteValues,readAction);
        add(width,{name,access:key,enumPatterns:patterns.size?Object.fromEntries(patterns):undefined,writeConstraint:constraint(ancestry,width),modifiedWriteValues,readAction,enum:entries.size?Object.fromEntries(entries):undefined});
      }
      if(!next&&(prop("access")||prop("readAction")||prop("modifiedWriteValues"))){
        const mode=prop("access");
        const key=[...access].find(([,v])=>v===mode)?.[0];
        if(mode&&!key)throw Error("Unsupported access: "+mode);
        fieldEffects(prop("modifiedWriteValues"),prop("readAction"));
        add(bits,{name:"VALUE",access:key,readAction:prop("readAction"),modifiedWriteValues:prop("modifiedWriteValues")});
      }
      if(next<bits)add(bits-next,{name:"reserved"});
      const offset=property(chain,"addressOffset");
      if(!offset)throw Error("Missing addressOffset");
      for(const item of indexedNames(r)){
        const alt=get(r,"alternateRegister");
        const group=get(r,"alternateGroup");
        const alternateRegister=alt?prefix+id(alt):undefined;
        const alternateGroup=group?prefix+id(group):undefined;
        const writeConstraint=constraint(chain,bits);
        origins?.set((prefix+item.name).toUpperCase(),r);
        const block="~~~wavedrom\n"+JSON.stringify({name:prefix+item.name,alternateRegister,alternateGroup,writeConstraint,base,offset:String(BigInt(offset)+item.delta),config:{bits},reg},null,2)+"\n~~~";
        if(blocks.length>=1024||(remaining-=block.length)<0)throw Error("Expanded SVD limit exceeded");
        blocks.push(block);
      }
    }
  }
  const text=blocks.join("\n\n");
  registerMap(text);
  return text;
}
