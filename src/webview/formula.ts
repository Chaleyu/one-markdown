import katex from "katex";
declare function acquireVsCodeApi():{postMessage(message:unknown):void};
const host=acquireVsCodeApi();
window.addEventListener("message",({data:{text,zh}})=>{
  const input=document.querySelector("textarea")!,block=document.querySelector("input")!;
  const apply=document.querySelector<HTMLButtonElement>("#apply")!,preview=document.querySelector("article")!;
  const match=text.trim().match(/^(\${1,2})([\s\S]+?)\1$/);
  input.value=match?match[2].trim():text;
  block.checked=match?match[1]==="$$":text.includes("\n");
  block.after(zh?"独立公式":"Display math");
  apply.textContent=zh?"应用":"Apply";
  function render(){
    apply.disabled=true;
    preview.replaceChildren();
    if(!input.value.trim())return;
    try{
      if(input.value.length>16384||(!block.checked&&input.value.includes("\n"))||/(^|[^\\])\$/.test(input.value))throw Error(zh?"请检查公式分隔符和换行":"Check delimiters and line breaks");
      katex.render(input.value,preview,{output:"mathml",trust:false,maxExpand:500,maxSize:30,displayMode:block.checked});
      apply.disabled=false;
    }catch(error){preview.textContent=String(error);}
  }
  for(const token of ["α","β","π","∞","≤","≥","±","∑","∫","\\frac{a}{b}","\\sqrt{x}","x^{2}","\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}","\\sum_{i=1}^{n}i"]){
    const b=document.createElement("button");
    b.textContent=token.includes("bmatrix")?(zh?"矩阵":"Matrix"):token;
    b.onclick=()=>{input.setRangeText(token,input.selectionStart,input.selectionEnd,"end");render();input.focus();};
    document.querySelector("nav")!.append(b);
  }
  input.oninput=block.onchange=render;
  apply.onclick=()=>host.postMessage({type:"apply",value:input.value.trim(),block:block.checked});
  render();input.focus();
},{once:true});
host.postMessage({type:"ready"});
