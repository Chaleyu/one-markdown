export {};
declare function acquireVsCodeApi():{postMessage(m:unknown):void};
const host=acquireVsCodeApi();
window.onmessage=async ({data:{index,bytes,width,format,name,crop}})=>{
  document.querySelector("output")!.textContent=name;
  try{
    const bitmap=await createImageBitmap(new Blob([bytes]));
    try{
      if(bitmap.width*bitmap.height>32000000)throw Error("32 MP");
      const canvas=document.createElement("canvas");
      const ratio=({"1:1":1,"4:3":4/3,"16:9":16/9} as Record<string,number>)[crop]??bitmap.width/bitmap.height;
      const w=Math.min(bitmap.width,bitmap.height*ratio),h=w/ratio;
      canvas.width=Math.max(1,Math.min(width,Math.round(w)));
      canvas.height=Math.max(1,Math.round(canvas.width/ratio));
      const ctx=canvas.getContext("2d")!;
      if(format==="jpeg"){ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);}
      ctx.drawImage(bitmap,(bitmap.width-w)/2,(bitmap.height-h)/2,w,h,0,0,canvas.width,canvas.height);
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/"+format,.85));
      if(!blob||blob.type!=="image/"+format||blob.size>16777216)throw Error("Conversion failed");
      host.postMessage({index,bytes:await blob.arrayBuffer()});
    }finally{bitmap.close();}
  }catch{host.postMessage({index});}
};
host.postMessage({index:-1});
