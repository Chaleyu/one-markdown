// Both PDF.js modules stay in this isolated Webview. No external worker URL.
import "pdfjs-dist/build/pdf.worker.mjs";
import {getDocument} from "pdfjs-dist/build/pdf.mjs";
const host=acquireVsCodeApi();
const nav=document.querySelector("nav"),canvas=document.querySelector("canvas");
const status=document.createElement("output");
window.addEventListener("message",async ({data:{pdf,zh}})=>{
  let number=1,scale=1,doc,busy=false;
  function button(label,fn){
    const b=document.createElement("button");b.textContent=label;
    b.onclick=()=>{if(!busy && doc){fn();void draw();}};
    nav.append(b);return b;
  }
  const prev=button(zh?"上一页":"Previous",()=>number--);
  nav.append(status);
  const next=button(zh?"下一页":"Next",()=>number++);
  button("−",()=>scale=Math.max(.5,scale-.25));
  button("+",()=>scale=Math.min(3,scale+.25));
  async function draw(){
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
      status.textContent=number+" / "+doc.numPages;
      page.cleanup();
    }catch(e){status.textContent=String(e);}finally{busy=false;}
  }
  try{
    doc=await getDocument({data:new Uint8Array(pdf),useWasm:false,isEvalSupported:false,disableFontFace:true,useSystemFonts:false}).promise;
    await draw();
  }catch(e){status.textContent=String(e);}
},{once:true});
host.postMessage({type:"ready"});
