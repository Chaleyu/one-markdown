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
  const hits=new Map();
  async function matches(page,term){
    const key=term+"#"+page.pageNumber;
    if(hits.has(key))return hits.get(key);
    const items=(await page.getTextContent()).items.filter(item=>item.str);
    const text=items.map(i=>i.str).join("").toLowerCase();
    const ranges=[];
    let count=0,at=text.indexOf(term),offset=0;
    for(const item of items){
      const end=offset+item.str.length;
      while(at>=0&&at<end){
        ranges.push({item,from:Math.max(0,at-offset),to:Math.min(end,at+term.length)-offset});
        if(at+term.length>end)break;
        count++;at=text.indexOf(term,at+term.length);
      }
      offset=end;
    }
    const result={count,ranges};
    if(hits.size>=32)hits.delete(hits.keys().next().value);
    hits.set(key,result);
    return result;
  }
  async function highlight(page,viewport,c){
    if(!last)return;
    const {ranges}=await matches(page,last);
    const ctx=c.getContext("2d");
    ctx.save();ctx.fillStyle="rgba(255,185,0,0.42)";
    for(const {item,from,to} of ranges){
      const [x,y]=viewport.convertToViewportPoint(item.transform[4],item.transform[5]);
      const w=item.width*viewport.scale/item.str.length,h=item.height*viewport.scale;
      ctx.fillRect(x+from*w,y-h,(to-from)*w,h*1.2);
    }
    ctx.restore();
  }
  async function search(){
    const term=query.value.trim().toLowerCase();
    if(!doc||busy)return;
    if(term!==last)hits.clear();
    if(!term){last="";await draw();return;}
    busy=true;
    try{
      for(let i=0;i<doc.numPages;i++){
        const n=(number-1+i+Number(term===last))%doc.numPages+1;
        const page=await doc.getPage(n);
        if((await matches(page,term)).count){
          last=term;number=n;await draw();return;
        }
      }
      last="";hits.clear();await draw();status.textContent=zh?"未找到":"No match";
    }finally{busy=false;}
  }
  button(zh?"下一处":"Find next",search,false);
  query.oninput=()=>{if(!query.value)void search();};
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
    status.textContent=number+" / "+doc.numPages+(last&&hits.has(last+"#"+number)?" · "+hits.get(last+"#"+number).count+(zh?" 处":" matches"):"");
  }
  function stream(base){
    const id=++generation;
    const ratio=Math.min(scale*1.5,4096/Math.max(base.width,base.height));
    const paint=async box=>{
      const n=Number(box.dataset.page);
      const c=document.createElement("canvas");box.replaceChildren(c);
      const page=await doc.getPage(n);
      if(id!==generation||!c.isConnected)return;
      const size=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(scale*1.5,4096/Math.max(size.width,size.height))});
      box.style.height=Math.ceil(viewport.height)+20+"px";
      c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);
      await page.render({canvas:c,viewport}).promise;
      if(id===generation&&c.isConnected){await highlight(page,viewport,c);if(n===number)update();}
      page.cleanup();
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
      let lo=0,hi=doc.numPages;
      while(lo+1<hi){
        const mid=(lo+hi)>>1;
        if(pages.children[mid].getBoundingClientRect().top<=innerHeight/3)lo=mid;else hi=mid;
      }
      const n=lo+1;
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
      await highlight(page,viewport,canvas);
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
