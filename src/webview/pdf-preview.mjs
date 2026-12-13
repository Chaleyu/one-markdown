// Both PDF.js modules stay in this isolated Webview. No external worker URL.
import "pdfjs-dist/build/pdf.worker.mjs";
import {getDocument} from "pdfjs-dist/build/pdf.mjs";
const host=acquireVsCodeApi();
const nav=document.querySelector("nav"),canvas=document.querySelector("canvas");
const status=document.createElement("output");
window.addEventListener("message",async ({data:{pdf,zh,headings=[]}})=>{
  const saved=host.getState?.()??{};
  let number=saved.number??1,scale=saved.scale??1,doc,busy=false,continuous=!!saved.continuous;
  const remember=()=>host.setState?.({number,scale,continuous});
  const pages=document.createElement("main");
  canvas.after(pages);
  let observer,generation=0;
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
  button(zh?"刷新":"Refresh",()=>host.postMessage({type:"refresh"}),false);
  const mode=button(zh?"连续滚动":"Continuous",()=>{continuous=!continuous;});
  const query=document.createElement("input");
  query.type="search";query.placeholder=zh?"搜索 PDF":"Search PDF";nav.append(query);
  let last="";
  async function search(){
    const term=query.value.trim().toLowerCase();
    if(!term||!doc||busy)return;
    busy=true;
    try{
      for(let i=0;i<doc.numPages;i++){
        const n=(number-1+i+Number(term===last))%doc.numPages+1;
        const page=await doc.getPage(n);
        const text=(await page.getTextContent()).items.map(item=>item.str??"").join("").toLowerCase();
        if(text.includes(term)){
          last=term;number=n;await draw();return;
        }
      }
      status.textContent=zh?"未找到":"No match";
    }finally{busy=false;}
  }
  button(zh?"下一处":"Find next",search,false);
  query.onkeydown=e=>{if(e.key==="Enter")void search();};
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
  function update(index){
    remember();
    prev.disabled=number<=1;next.disabled=number>=doc.numPages;
    const active=index??entries.findLastIndex(item=>item.page<=number);
    chapters.selectedIndex=active+1;source.disabled=active<0;
    status.textContent=number+" / "+doc.numPages;
  }
  function stream(base){
    const id=++generation;
    const ratio=Math.min(scale*1.5,4096/Math.max(base.width,base.height));
    const paint=async box=>{
      const n=Number(box.dataset.page);
      const c=document.createElement("canvas");box.replaceChildren(c);
      const page=await doc.getPage(n);
      if(id!==generation||!c.isConnected)return;
      const viewport=page.getViewport({scale:ratio});
      c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);
      await page.render({canvas:c,viewport}).promise;page.cleanup();
    };
    observer=new IntersectionObserver(records=>{
      if(id!==generation)return;
      for(const record of records){
        const box=record.target;
        if(record.isIntersecting){
          if(!box.firstChild)void paint(box).catch(e=>status.textContent=String(e));
        }else box.replaceChildren();
      }
    },{rootMargin:"400px"});
    for(let n=1;n<=doc.numPages;n++){
      const box=document.createElement("div");box.dataset.page=n;
      box.style.height=Math.ceil(base.height*ratio)+20+"px";
      pages.append(box);observer.observe(box);
    }
    pages.children[number-1].scrollIntoView();
    window.onscroll=()=>{
      const n=Math.max(1,Math.min(doc.numPages,1+Math.floor((scrollY+innerHeight/3-pages.offsetTop)/pages.firstChild.offsetHeight)));
      if(number!==n){number=n;update();}
    };
  }
  async function draw(index){
    busy=true;
    try {
      observer?.disconnect();generation++;window.onscroll=null;pages.replaceChildren();
      canvas.hidden=continuous;mode.setAttribute("aria-pressed",String(continuous));
      if(continuous){stream((await doc.getPage(1)).getViewport({scale:1}));update(index);return;}
      const page=await doc.getPage(number);
      const base=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(scale*1.5,4096/Math.max(base.width,base.height))});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      canvas.style.maxWidth=scale>1?"none":"100%";
      await page.render({canvas,viewport}).promise;
      update(index);
      page.cleanup();
    }catch(e){status.textContent=String(e);}finally{busy=false;}
  }
  try{
    doc=await getDocument({data:new Uint8Array(pdf),useWasm:false,isEvalSupported:false,disableFontFace:true,useSystemFonts:false}).promise;
    number=Math.min(number,doc.numPages);
    if(headings.length)await indexOutline().catch(()=>{});
    await draw();
  }catch(e){status.textContent=String(e);}
},{once:true});
host.postMessage({type:"ready"});
