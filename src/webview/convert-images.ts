export {};
declare function acquireVsCodeApi():{postMessage(m:unknown):void};
const host=acquireVsCodeApi();
window.onmessage=async ({data:{index,bytes,width,format,name}})=>{
  document.querySelector("output")!.textContent=name;
  try{
    const bitmap=await createImageBitmap(new Blob([bytes]));
    try{
      if(bitmap.width*bitmap.height>32000000)throw Error("32 MP");
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.min(width,bitmap.width));
      canvas.height=Math.max(1,Math.round(canvas.width*bitmap.height/bitmap.width));
      const ctx=canvas.getContext("2d")!;
      if(format==="jpeg"){ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);}
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/"+format,.85));
      if(!blob||blob.type!=="image/"+format||blob.size>16777216)throw Error("Conversion failed");
      host.postMessage({index,bytes:await blob.arrayBuffer()});
    }finally{bitmap.close();}
  }catch{host.postMessage({index});}
};
host.postMessage({index:-1});
