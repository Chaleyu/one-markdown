import {parseRows,escapeCell} from "../document/grid-data";
declare function acquireVsCodeApi():{postMessage(data:unknown):void};
const host=acquireVsCodeApi();
window.addEventListener("message",({data})=>{
  const values:string[][]=data.values, zh=data.zh;
  const table=document.querySelector("table")!, nav=document.querySelector("nav")!;
  const order:number[]=data.order ?? values[0]!.map((_,i)=>i);
  const past:string[]=[],future:string[]=[];
  const snapshot=()=>JSON.stringify({values,order,anchor,end});
  function save(){
    const state=snapshot();
    past.push(state);
    while(past.length>40 || (past.length>1 && past.reduce((n,s)=>n+s.length,0)>4000000)) past.shift();
    future.length=0;
  }
  function draft(){host.postMessage({type:"draft",values,order});}
  function restore(from:string[],to:string[]){
    const state=from.pop();
    if(!state)return;
    to.push(snapshot());
    const item=JSON.parse(state);
    values.splice(0,values.length,...item.values);
    order.splice(0,order.length,...item.order);
    anchor=item.anchor;end=item.end;draw();
  }
  window.addEventListener("keydown",e=>{
    if(nav.contains(e.target as Node)||e.isComposing || !(e.ctrlKey||e.metaKey) || !["z","y"].includes(e.key.toLowerCase()))return;
    e.preventDefault();
    if(e.shiftKey||e.key.toLowerCase()==="y")restore(future,past);else restore(past,future);
  });
  const error=document.createElement("output");
  let anchor=[0,0],end=[0,0], drag:{axis:string;n:number}|undefined;
  const cells:HTMLInputElement[][]=[];
  function button(label:string,fn:()=>void){
    const b=document.createElement("button");b.textContent=label;b.onclick=fn;nav.append(b);
  }
  function selected(fn:(r:number,c:number)=>void){
    for(let r=Math.min(anchor[0]!,end[0]!);r<=Math.max(anchor[0]!,end[0]!);r++)
      for(let c=Math.min(anchor[1]!,end[1]!);c<=Math.max(anchor[1]!,end[1]!);c++)if(visible(r))fn(r,c);
  }
  function highlight(){
    table.querySelectorAll(".selected").forEach(el=>el.classList.remove("selected"));
    selected((r,c)=>cells[r]![c]!.classList.add("selected"));
  }
  button(zh?"应用到源码":"Apply",()=>host.postMessage({type:"apply",values,order}));
  button(zh?"撤销":"Undo",()=>restore(past,future));
  button(zh?"重做":"Redo",()=>restore(future,past));
  button(zh?"放弃草稿":"Discard draft",()=>host.postMessage({type:"discard"}));
  button(zh?"清空选区":"Clear selection",()=>{save();selected((r,c)=>values[r]![c]="");draw();});
  for(const sign of [1,-1])button(sign===1?(zh?"升序":"Sort ↑"):(zh?"降序":"Sort ↓"),()=>{
    const col=anchor[1]!;
    const compare=new Intl.Collator(undefined,{numeric:true});
    save();
    values.splice(1,values.length-1,...values.slice(1).sort((a,b)=>sign*compare.compare(a[col]!,b[col]!)));
    draw();
  });
  button(zh?"填充序号":"Fill series",()=>{
    let n=1;save();
    selected((r,c)=>{if(r>0)values[r]![c]=String(n++);});
    draw();
  });
  button(zh?"转置（重置对齐）":"Transpose (reset alignment)",()=>{
    if(values.length>64||values.length<2){error.textContent=zh?"需要 2–64 行":"Requires 2–64 rows";return;}
    save();
    const result=order.map((_,i)=>values.map(row=>row[i]!));
    values.splice(0,values.length,...result);
    order.splice(0,order.length,...result[0]!.map(()=>-1));
    anchor=end=[0,0];draw();
  });
  const find=document.createElement("input"),replace=document.createElement("input");
  find.placeholder=zh?"查找":"Find";replace.placeholder=zh?"替换为":"Replace with";
  find.maxLength=replace.maxLength=256;
  nav.append(find,replace);
  button(zh?"替换选区":"Replace selection",()=>{
    if(!find.value)return;
    const changes:{r:number;c:number;text:string}[]=[];
    let size=0;
    selected((r,c)=>{
      const cell=values[r]![c]!;
      if(size>1048576 || !cell.includes(find.value))return;
      const text=cell.split(find.value).join(replace.value);
      size+=text.length;
      if(text.length>4096)size=1048577;
      changes.push({r,c,text});
    });
    if(size>1048576){error.textContent=zh?"替换内容过大":"Replacement too large";return;}
    if(changes.length){save();for(const {r,c,text} of changes)values[r]![c]=text;draw();}
  });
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
      save();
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
      save();
      const from=drag.n;
      function move<T>(a:T[]){a.splice(n,0,a.splice(from,1)[0]!);}
      if(axis==="row")move(values);
      else {move(order);values.forEach(move);}
      drag=undefined;draw();
    };
  }
  const filter=document.createElement("input");
  filter.placeholder=zh?"筛选行":"Filter rows";
  nav.append(filter);
  function visible(r:number){return !r || !filter.value || values[r]!.some(v=>v.toLowerCase().includes(filter.value.toLowerCase()));}
  function filterRows(){values.forEach((_,r)=>table.rows[r+1]!.hidden=!visible(r));}
  filter.oninput=filterRows;
  document.oncopy=e=>{
    if(anchor===end || !table.contains(document.activeElement) || !e.clipboardData)return;
    const rows:string[][]=[];
    selected((r,c)=>{(rows[r]??=[]).push(values[r]![c]!);});
    e.preventDefault();
    e.clipboardData.setData("text/plain",rows.filter(Boolean).map(row=>row.map(v=>/[\t"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v).join("\t")).join("\n"));
  };
  let fill:string|undefined;
  let initialized=false;
  function draw(){
    error.textContent="";cells.length=0;table.replaceChildren();
    const head=table.insertRow();
    handle(head,"",-1,"");
    order.forEach((_,i)=>handle(head,"column",i,String(i+1)));
    values.forEach((row,r)=>{
      const tr=table.insertRow();handle(tr,"row",r?r:-1,r?String(r):"H");
      cells[r]=row.map((value,c)=>{
        const el=document.createElement("input");el.value=value;
        el.setAttribute("aria-label",(zh?"行 ":"Row ")+r+(zh?" 列 ":" Column ")+(c+1));
        el.oninput=()=>{save();row[c]=el.value;host.postMessage({type:"cell",r,c,value:el.value});};
        el.onfocus=()=>{anchor=end=[r,c];highlight();};
        el.onmousedown=e=>{if(e.shiftKey){e.preventDefault();end=[r,c];highlight();}};
        el.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();cells[r+(e.shiftKey?-1:1)]?.[c]?.focus();}};
        el.onpaste=e=>{
          const text=e.clipboardData?.getData("text/plain")??"";
          if(!/[\t\r\n]/.test(text))return;
          e.preventDefault();
          try{
            const block=parseRows(text,"\t",1);
            const targets=values.map((_,i)=>i).filter(i=>i>=r&&visible(i));
            if(block.length>targets.length || c+block[0]!.length>order.length)throw Error(zh?"粘贴范围超出表格":"Paste exceeds grid");
            save();
            block.forEach((line,i)=>line.forEach((v,j)=>values[targets[i]!]![c+j]=escapeCell(v)));
            anchor=[r,c];end=[targets[block.length-1]!,c+block[0]!.length-1];error.textContent="";draw();
          }catch(err){error.textContent=String(err);}
        };
        const cell=tr.insertCell(),grip=document.createElement("i");
        grip.draggable=true;grip.title=zh?"拖动填充":"Drag to fill";
        grip.ondragstart=e=>{anchor=end=[r,c];fill=el.value;e.dataTransfer?.setData("text/plain",fill);};
        grip.ondragend=()=>{fill=undefined;};
        cell.ondragover=e=>{if(fill!==undefined){e.preventDefault();end=[r,c];highlight();}};
        cell.ondrop=e=>{
          if(fill===undefined)return;
          e.preventDefault();end=[r,c];save();
          selected((i,j)=>values[i]![j]=fill!);fill=undefined;draw();
        };
        cell.append(el,grip);return el;
      });
    });
    filterRows();highlight();if(initialized)draft();initialized=true;
  }
  draw();
},{once:true});
host.postMessage({type:"ready"});
