import katex from "katex";
declare function acquireVsCodeApi():{postMessage(message:unknown):void};
const host=acquireVsCodeApi();
window.addEventListener("message",({data:{text,zh,macros={},favorites=[]}})=>{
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
      katex.render(input.value,preview,{output:"mathml",trust:false,macros:{...macros},maxExpand:500,maxSize:30,displayMode:block.checked});
      apply.disabled=false;
    }catch(error){
      preview.textContent=String(error);
      const pos=(error as {position?:number}).position;
      if(typeof pos==="number"){
        const go=document.createElement("button");go.textContent=zh?"定位错误":"Select error";
        go.onclick=()=>{input.focus();input.setSelectionRange(pos,pos+1);};preview.append(go);
      }
    }
  }
  for(const token of ["\\lim_{x\\to 0}","\\int_a^b f(x)\\,dx","\\binom{n}{k}","α","β","π","∞","≤","≥","±","∑","∫","\\frac{a}{b}","\\sqrt{x}","x^{2}","\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}","\\sum_{i=1}^{n}i"]){
    const b=document.createElement("button");
    b.textContent=token.includes("bmatrix")?(zh?"矩阵":"Matrix"):token;
    b.onclick=()=>{input.setRangeText(token,input.selectionStart,input.selectionEnd,"end");render();input.focus();};
    document.querySelector("nav")!.append(b);
  }
  const nav=document.querySelector("nav")!;
  const sizes=["Rows","Columns"].map((key,i)=>{
    const size=document.createElement("input");size.type="number";size.min="1";size.max="12";size.value="2";
    size.title=zh?(i?"列数":"行数"):key;nav.append(size);return size;
  });
  const matrix=document.createElement("button");
  matrix.textContent=zh?"按尺寸插入矩阵":"Insert sized matrix";
  matrix.onclick=()=>{
    if(sizes.some(s=>!s.checkValidity()||!s.value))return;
    const rows=Array.from({length:+sizes[0]!.value},(_,i)=>Array.from({length:+sizes[1]!.value},(_,j)=>"a_{"+(i+1)+","+(j+1)+"}").join("&"));
    input.setRangeText("\\begin{bmatrix}"+rows.join("\\\\")+"\\end{bmatrix}",input.selectionStart,input.selectionEnd,"end");
    render();input.focus();
  };
  const list=document.createElement("select");
  function refresh(items:string[]){
    list.replaceChildren(new Option(zh?"收藏公式":"Favorites",""));
    for(const item of items)list.add(new Option(item.slice(0,50),item));
  }
  refresh(favorites);
  list.onchange=()=>{
    if(!list.value)return;
    input.setRangeText(list.value,input.selectionStart,input.selectionEnd,"end");render();input.focus();
  };
  nav.append(matrix,list);
  const grid=document.createElement("table"),edit=document.createElement("button");
  edit.textContent=zh?"填写矩阵":"Edit matrix";
  edit.onclick=()=>{
    if(sizes.some(s=>!s.checkValidity()||!s.value))return;
    grid.replaceChildren();
    const values=Array.from({length:+sizes[0]!.value},(_,i)=>{
      const row=grid.insertRow();
      return Array.from({length:+sizes[1]!.value},(_,j)=>{
        const cell=document.createElement("input");cell.size=6;cell.maxLength=80;cell.value=i===j?"1":"0";
        cell.setAttribute("aria-label",(i+1)+", "+(j+1));row.insertCell().append(cell);return cell;
      });
    });
    const add=document.createElement("button");add.textContent=zh?"插入矩阵":"Insert matrix";
    add.onclick=()=>{
      const body=values.map(row=>row.map(cell=>cell.value).join("&")).join("\\\\");
      input.setRangeText("\\begin{bmatrix}"+body+"\\end{bmatrix}",input.selectionStart,input.selectionEnd,"end");
      grid.replaceChildren();render();input.focus();
    };
    grid.insertRow().insertCell().append(add);
  };
  nav.append(edit);nav.after(grid);
  for(const type of ["star","remove","svg","copySvg","typst"]){
    const b=document.createElement("button");
    b.textContent=type==="typst"?"LaTeX → Typst":type==="copySvg"?(zh?"复制 SVG 源码":"Copy SVG source"):type==="star"?(zh?"收藏":"Save favorite"):type==="remove"?(zh?"移除收藏":"Remove favorite"):(zh?"导出 SVG":"Export SVG");
    b.onclick=()=>{
      const value=type==="remove"?list.value:input.value.trim();
      if(!value||type!=="remove"&&apply.disabled)return;
      if(type==="star"||type==="remove"){
        const items=Array.from(list.options).map(o=>o.value).filter(v=>v&&v!==value);
        if(type==="star")items.unshift(value);
        refresh(items.slice(0,20));
      }
      host.postMessage({type,value,block:block.checked});
    };
    nav.append(b);
  }
  input.oninput=block.onchange=render;
  apply.onclick=()=>host.postMessage({type:"apply",value:input.value.trim(),block:block.checked});
  render();input.focus();
},{once:true});
host.postMessage({type:"ready"});
