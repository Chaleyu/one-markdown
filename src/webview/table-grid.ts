import {parseRows,escapeCell} from "../document/grid-data";
declare function acquireVsCodeApi():{postMessage(data:unknown):void};
const host=acquireVsCodeApi();
window.addEventListener("message",({data})=>{
  const values:string[][]=data.values, zh=data.zh;
  const table=document.querySelector("table")!, nav=document.querySelector("nav")!;
  const order=values[0]!.map((_,i)=>i);
  const error=document.createElement("output");
  let anchor=[0,0],end=[0,0], drag:{axis:string;n:number}|undefined;
  const cells:HTMLInputElement[][]=[];
  function button(label:string,fn:()=>void){
    const b=document.createElement("button");b.textContent=label;b.onclick=fn;nav.append(b);
  }
  function selected(fn:(r:number,c:number)=>void){
    for(let r=Math.min(anchor[0]!,end[0]!);r<=Math.max(anchor[0]!,end[0]!);r++)
      for(let c=Math.min(anchor[1]!,end[1]!);c<=Math.max(anchor[1]!,end[1]!);c++)fn(r,c);
  }
  function highlight(){
    table.querySelectorAll(".selected").forEach(el=>el.classList.remove("selected"));
    selected((r,c)=>cells[r]![c]!.classList.add("selected"));
  }
  button(zh?"应用到源码":"Apply",()=>host.postMessage({type:"apply",values,order}));
  button(zh?"清空选区":"Clear selection",()=>{selected((r,c)=>values[r]![c]="");draw();});
  nav.append(zh?"Shift+点击框选，拖动行列编号排序":"Shift-click to select. Drag headers to reorder.",error);
  function handle(row:HTMLTableRowElement,axis:string,n:number,label:string){
    const th=document.createElement("th");row.append(th);th.textContent=label;
    if(n<0)return;
    th.draggable=true;
    th.tabIndex=0;
    th.title=zh?"Alt 加方向键移动":"Alt + arrow keys to move";
    th.onkeydown=e=>{
      const move=axis==="row"?["ArrowUp","ArrowDown"]:["ArrowLeft","ArrowRight"];
      const direction=move.indexOf(e.key);
      if(!e.altKey || direction<0)return;
      const to=n+(direction===0?-1:1);
      if(to<(axis==="row"?1:0) || to>=(axis==="row"?values.length:order.length))return;
      e.preventDefault();
      function swap<T>(items:T[]){[items[n],items[to]]=[items[to]!,items[n]!];}
      if(axis==="row")swap(values);
      else{swap(order);values.forEach(swap);}
      draw();
      (axis==="row"?table.rows[to+1]?.cells[0]:table.rows[0]?.cells[to+1])?.focus();
    };
    th.ondragstart=e=>{drag={axis,n};e.dataTransfer?.setData("text/plain",label);};
    th.ondragend=()=>{drag=undefined;};
    th.ondragover=e=>{if(drag?.axis===axis)e.preventDefault();};
    th.ondrop=e=>{
      e.preventDefault();
      if(!drag || drag.axis!==axis)return;
      const from=drag.n;
      function move<T>(a:T[]){a.splice(n,0,a.splice(from,1)[0]!);}
      if(axis==="row")move(values);
      else {move(order);values.forEach(move);}
      drag=undefined;draw();
    };
  }
  function draw(){
    table.replaceChildren();
    const head=table.insertRow();
    handle(head,"",-1,"");
    order.forEach((_,i)=>handle(head,"column",i,String(i+1)));
    values.forEach((row,r)=>{
      const tr=table.insertRow();handle(tr,"row",r?r:-1,r?String(r):"H");
      cells[r]=row.map((value,c)=>{
        const el=document.createElement("input");el.value=value;
        el.setAttribute("aria-label",(zh?"行 ":"Row ")+r+(zh?" 列 ":" Column ")+(c+1));
        el.oninput=()=>{row[c]=el.value;};
        el.onfocus=()=>{anchor=end=[r,c];highlight();};
        el.onmousedown=e=>{if(e.shiftKey){e.preventDefault();end=[r,c];highlight();}};
        el.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();cells[r+(e.shiftKey?-1:1)]?.[c]?.focus();}};
        el.onpaste=e=>{
          const text=e.clipboardData?.getData("text/plain")??"";
          if(!/[\t\r\n]/.test(text))return;
          e.preventDefault();
          try{
            const block=parseRows(text,"\t",1);
            if(r+block.length>values.length || c+block[0]!.length>order.length)throw Error(zh?"粘贴范围超出表格":"Paste exceeds grid");
            block.forEach((line,i)=>line.forEach((v,j)=>values[r+i]![c+j]=escapeCell(v)));
            anchor=[r,c];end=[r+block.length-1,c+block[0]!.length-1];error.textContent="";draw();
          }catch(err){error.textContent=String(err);}
        };
        tr.insertCell().append(el);return el;
      });
    });
    highlight();
  }
  draw();
},{once:true});
host.postMessage({type:"ready"});
