// Both PDF.js modules stay in this isolated Webview. No external worker URL.
import "pdfjs-dist/build/pdf.worker.mjs";
import {getDocument} from "pdfjs-dist/build/pdf.mjs";
const host=acquireVsCodeApi();
const nav=document.querySelector("nav"),canvas=document.querySelector("canvas");
const status=document.createElement("output");
window.addEventListener("message",async ({data:{pdf,zh,headings=[]}})=>{
  let number=1,scale=1,doc,busy=false;
  function button(label,fn,redraw=true){
    const b=document.createElement("button");b.textContent=label;
    b.onclick=()=>{if(!busy && doc){fn();if(redraw)void draw();}};
    nav.append(b);return b;
  }
  const prev=button(zh?"上一页":"Previous",()=>number--);
  nav.append(status);
  const next=button(zh?"下一页":"Next",()=>number++);
  button("−",()=>scale=Math.max(.5,scale-.25));
  button("+",()=>scale=Math.min(3,scale+.25));
  const chapters=document.createElement("select");
  chapters.setAttribute("aria-label",zh?"章节":"Chapter");
  const entries=[];
  const source=button(zh?"定位源码":"Show source",()=>{
    const item=entries[chapters.selectedIndex-1];
    if(item)host.postMessage({type:"source",line:item.line});
  },false);
  const locate=button(zh?"跟随源码光标":"Go to cursor",()=>host.postMessage({type:"cursor"}),false);
  chapters.hidden=source.hidden=locate.hidden=true;
  nav.append(chapters);
  function jump(index){
    if(busy || !entries[index])return;
    number=entries[index].page;
    void draw(index);
  }
  chapters.onchange=()=>jump(chapters.selectedIndex-1);
  window.addEventListener("message",({data})=>{
    if(data.type==="cursor")jump(entries.findLastIndex(item=>item.line<=data.line));
  });
  async function indexOutline(){
    const normalize=s=>s.replace(/\s+/g," ").trim();
    const lines=new Map();
    for(const h of headings){
      const key=normalize(h.text);
      lines.set(key,lines.has(key)?undefined:h.line);
    }
    const stack=[...await doc.getOutline()??[]].reverse();
    while(stack.length&&entries.length<500){
      const item=stack.pop();
      stack.push(...[...item.items].reverse());
      const key=normalize(item.title);
      const line=lines.get(key)??lines.get(key.replace(/^\d+(?:\.\d+)*\.?\s+/,""));
      if(line===undefined)continue;
      const dest=typeof item.dest==="string"?await doc.getDestination(item.dest):item.dest;
      if(!dest?.length)continue;
      const page=(typeof dest[0]==="number"?dest[0]:await doc.getPageIndex(dest[0]))+1;
      entries.push({page,line,title:item.title});
    }
    if(!entries.length)return;
    chapters.add(new Option(zh?"章节":"Chapter",""));
    for(const item of entries)chapters.add(new Option(item.page+" · "+item.title));
    chapters.hidden=source.hidden=locate.hidden=false;
  }
  async function draw(index){
    busy=true;
    try {
      prev.disabled=number<=1;
      next.disabled=number>=doc.numPages;
      const page=await doc.getPage(number);
      const base=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(scale*1.5,4096/Math.max(base.width,base.height))});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      canvas.style.maxWidth=scale>1?"none":"100%";
      await page.render({canvas,viewport}).promise;
      const active=index??entries.findLastIndex(item=>item.page<=number);
      chapters.selectedIndex=active+1;
      source.disabled=active<0;
      status.textContent=number+" / "+doc.numPages;
      page.cleanup();
    }catch(e){status.textContent=String(e);}finally{busy=false;}
  }
  try{
    doc=await getDocument({data:new Uint8Array(pdf),useWasm:false,isEvalSupported:false,disableFontFace:true,useSystemFonts:false}).promise;
    if(headings.length)await indexOutline().catch(()=>{});
    await draw();
  }catch(e){status.textContent=String(e);}
},{once:true});
host.postMessage({type:"ready"});
