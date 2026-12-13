import {parseRows,escapeCell} from "../document/grid-data";
declare function acquireVsCodeApi():{postMessage(data:unknown):void};
const host=acquireVsCodeApi();
window.addEventListener("message",({data})=>{
  const values:string[][]=data.values, zh=data.zh;
  const table=document.querySelector("table")!, nav=document.querySelector("nav")!;
  const order:number[]=data.order ?? values[0]!.map((_,i)=>i);
  const past:string[]=[],future:string[]=[];
  const choices=new Map<number,string[]>();
  const snapshot=()=>JSON.stringify({values,order,anchor,end,choices:[...choices],widths:[...widths]});
  function cellState(r:number,c:number){return JSON.stringify({r,c,value:values[r]![c]});}
  function save(state=snapshot()){
    past.push(state);
    while(past.length>40 || (past.length>1 && past.reduce((n,s)=>n+s.length,0)>4000000)) past.shift();
    future.length=0;
  }
  function draft(){host.postMessage({type:"draft",values,order});}
  function restore(from:string[],to:string[]){
    const state=from.pop();
    if(!state)return;
    const item=JSON.parse(state);
    if("r" in item){
      const {r,c,value}=item;
      to.push(cellState(r,c));values[r]![c]=value;
      filterRows();hydrate(r);mount(r,c);cells[r]![c]!.value=value;highlight();cells[r]![c]!.focus();
      host.postMessage({type:"cell",r,c,value});return;
    }
    to.push(snapshot());
    values.splice(0,values.length,...item.values);
    order.splice(0,order.length,...item.order);
    choices.clear();widths.clear();
    for(const [c,options] of item.choices)choices.set(c,options);
    for(const [c,width] of item.widths)widths.set(c,width);
    remember();
    anchor=item.anchor;end=item.end;filters.clear();draw();
  }
  window.addEventListener("keydown",e=>{
    if(nav.contains(e.target as Node)||(e.target as HTMLElement).closest?.("th")||e.isComposing || !(e.ctrlKey||e.metaKey) || !["z","y"].includes(e.key.toLowerCase()))return;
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
  function reorderColumns(move:(list:(string[]|undefined)[])=>void){
    const lists=order.map((_,i)=>choices.get(i));
    move(lists);choices.clear();
    lists.forEach((list,i)=>{if(list)choices.set(i,list);});
  }
  const widths=new Map<number,number>(data.layout?.widths??[]);
  table.classList.toggle("freeze",!!data.layout?.freeze);
  const remember=()=>host.postMessage({type:"layout",freeze:table.classList.contains("freeze"),widths:[...widths]});
  const summary=document.createElement("span");
  function highlight(){
    table.querySelectorAll(".selected").forEach(el=>el.classList.remove("selected"));
    let count=0,sum=0,min=Infinity,max=-Infinity;
    selected((r,c)=>{
      cells[r]?.[c]?.classList.add("selected");
      const s=values[r]![c]!.trim(),n=Number(s);
      if(s&&Number.isFinite(n)){count++;sum+=n;min=Math.min(min,n);max=Math.max(max,n);}
    });
    summary.textContent=count?" n="+count+" Σ="+sum+" μ="+(sum/count)+" min="+min+" max="+max:"";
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
    const ids=values.map((_,i)=>i).filter(i=>i&&visible(i));
    const numeric=ids.every(i=>values[i]![col]!.trim()&&Number.isFinite(Number(values[i]![col])));
    const sorted=ids.map(i=>values[i]!).sort((a,b)=>sign*(numeric?Number(a[col])-Number(b[col]):compare.compare(a[col]!,b[col]!)));
    ids.forEach((id,i)=>values[id]=sorted[i]!);
    draw();
  });
  button(zh?"填充序号":"Fill series",()=>{
    let n=1;save();
    selected((r,c)=>{if(r>0)values[r]![c]=String(n++);});
    draw();
  });
  const sortKeys=document.createElement("input");
  sortKeys.placeholder=zh?"排序列，如 1,-3":"Sort keys, e.g. 1,-3";
  sortKeys.maxLength=256;nav.append(sortKeys);
  button(zh?"多列排序":"Sort columns",()=>{
    const keys=sortKeys.value.split(",").map(Number);
    if(keys.some(n=>!Number.isInteger(n)||!n||Math.abs(n)>order.length)){
      error.textContent=zh?"输入列号，负号表示降序":"Enter column numbers, negative for descending";return;
    }
    const compare=new Intl.Collator(undefined,{numeric:true});
    const ids=values.map((_,i)=>i).filter(i=>i&&visible(i));
    const sorted=ids.map(i=>values[i]!).sort((a,b)=>{
      for(const key of keys){
        const col=Math.abs(key)-1;
        const diff=compare.compare(a[col]!,b[col]!);
        if(diff)return Math.sign(key)*diff;
      }
      return 0;
    });
    save();ids.forEach((id,i)=>values[id]=sorted[i]!);draw();
  });
  button(zh?"转置（重置对齐）":"Transpose (reset alignment)",()=>{
    if(values.length>64||values.length<2){error.textContent=zh?"需要 2–64 行":"Requires 2–64 rows";return;}
    save();
    filters.clear();
    choices.clear();widths.clear();remember();
    const result=order.map((_,i)=>values.map(row=>row[i]!));
    values.splice(0,values.length,...result);
    order.splice(0,order.length,...result[0]!.map(()=>-1));
    anchor=end=[0,0];draw();
  });
  const size=document.createElement("input");
  size.type="number";size.min="4";size.max="80";size.value="16";size.title=zh?"列宽（字符）":"Width in characters";
  nav.append(size,summary);
  for(const auto of [false,true])button(auto?(zh?"自适应列宽":"Auto width"):(zh?"设置列宽":"Set width"),()=>{
    for(let i=Math.min(anchor[1]!,end[1]!);i<=Math.max(anchor[1]!,end[1]!);i++){
      const width=auto?Math.max(...values.map(row=>Array.from(row[i]!).reduce((n,ch)=>n+(ch.charCodeAt(0)>255?2:1),0))):Number(size.value);
      widths.set(i,Math.max(4,Math.min(80,width)));
    }
    remember();draw();
  });
  for(const column of [false,true])for(const remove of [false,true]){
    const label=column?(remove?(zh?"删除所选列":"Delete columns"):(zh?"插入等量列":"Insert columns")):
      (remove?(zh?"删除所选行":"Delete rows"):(zh?"插入等量行":"Insert rows"));
    button(label,()=>{
      const index=column?1:0;
      const start=Math.min(anchor[index]!,end[index]!),last=Math.max(anchor[index]!,end[index]!);
      const ids=Array.from({length:last-start+1},(_,j)=>j+start).filter(i=>column||i>0&&visible(i));
      const n=ids.length,delta=remove?-n:n;
      const height=values.length+(column?0:delta),width=order.length+(column?delta:0);
      if(!n||height>3999||width>64||width<2||height*width>200000){
        error.textContent=zh?"请检查选区及表格大小":"Check selection and grid limits";return;
      }
      save();
      if(column){
        filters.clear();widths.clear();remember();
        reorderColumns(lists=>lists.splice(start,remove?n:0,...Array(remove?0:n).fill(undefined)));
        order.splice(start,remove?n:0,...Array(remove?0:n).fill(-1));
        values.forEach(row=>row.splice(start,remove?n:0,...Array(remove?0:n).fill("")));
      }else if(remove)for(const i of ids.reverse())values.splice(i,1);
      else values.splice(ids[0]!,0,...ids.map(()=>order.map(()=>"")));
      anchor=end=[0,0];draw();
    });
  }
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
      else{filters.clear();reorderColumns(swap);swap(order);values.forEach(swap);}
      draw();
      if(axis==="row")hydrate(to);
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
      else {filters.clear();reorderColumns(move);move(order);values.forEach(move);}
      drag=undefined;draw();
    };
  }
  let marks=new Set<string>();
  function mark(){
    table.querySelectorAll("td input").forEach(el=>el.classList.toggle("marked",marks.has((el as HTMLElement).dataset.pos!)));
    error.textContent=String(marks.size)+(zh?" 个匹配":" matches");
  }
  button(zh?"查找":"Find",()=>{
    marks.clear();
    values.forEach((row,r)=>{if(visible(r)&&find.value)row.forEach((s,c)=>{if(s.includes(find.value))marks.add(r+":"+c);});});mark();
  });
  button(zh?"替换可见行":"Replace visible",()=>{
    if(!find.value)return;
    const changes:[number,number,string][]=[];
    let budget=1048576;
    for(const [r,row] of values.entries())if(visible(r))for(const [c,s] of row.entries()){
      if(!s.includes(find.value))continue;
      const parts=s.split(find.value);
      if((budget-=s.length+(parts.length-1)*replace.value.length)<0){error.textContent="Replacement too large";return;}
      const next=parts.join(replace.value);if(next.length>4096){error.textContent="Cell too large";return;}changes.push([r,c,next]);
    }
    if(changes.length){save();for(const [r,c,v] of changes)values[r]![c]=v;draw();}
  });
  summary.setAttribute("role","status");
  const rule=document.createElement("select");
  for(const label of zh?["重复值","数值","日期 YYYY-MM-DD","允许值（查找框，逗号分隔）"]:["Duplicates","Number","Date YYYY-MM-DD","Allowed values (comma-separated in Find)"])rule.add(new Option(label));
  rule.setAttribute("aria-label",zh?"校验规则":"Validation rule");
  nav.append(rule);
  const options=document.createElement("input");
  options.placeholder=zh?"下拉值，逗号分隔":"Dropdown values, comma separated";
  options.setAttribute("aria-label",options.placeholder);options.maxLength=1024;
  nav.append(options);
  button(zh?"设置列选项":"Set column list",()=>{
    const list=[...new Set(options.value.split(/[,，]/).map(s=>s.trim()).filter(Boolean))];
    if(list.length>64){error.textContent=zh?"最多 64 项":"Up to 64 choices";return;}
    save();
    for(let c=Math.min(anchor[1]!,end[1]!);c<=Math.max(anchor[1]!,end[1]!);c++){
      if(list.length)choices.set(c,list);else choices.delete(c);
    }
    draw();
  });
  const lists=document.createElement("div");lists.hidden=true;table.after(lists);
  button(zh?"检查当前列":"Check column",()=>{
    marks.clear();const c=anchor[1]!,seen=new Map<string,number>(),allowed=new Set(choices.get(c)??find.value.split(",").map(s=>s.trim()));
    values.forEach((row,r)=>{
      const s=row[c]!.trim();if(!r||!visible(r)||!s)return;
      if(rule.selectedIndex===0){
        const first=seen.get(s);if(first===undefined){seen.set(s,r);return;}marks.add(first+":"+c);
      }else if(rule.selectedIndex===1?Number.isFinite(Number(s)):rule.selectedIndex===2?
        /^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s:allowed.has(s))return;
      marks.add(r+":"+c);
    });mark();
  });
  const filter=document.createElement("input");
  filter.placeholder=zh?"筛选行":"Filter rows";
  nav.append(filter);
  const filters=new Map<number,string>();
  function visible(r:number){return table.rows[r+1]?.hidden===false;}
  function matches(r:number){
    if(!r)return true;
    for(const [c,term] of filters)if(!values[r]![c]?.toLowerCase().includes(term))return false;
    return !filter.value||values[r]!.some(v=>v.toLowerCase().includes(filter.value.toLowerCase()));
  }
  button(zh?"清除筛选":"Reset filters",()=>{filters.clear();filter.value="";draw();});
  button(zh?"冻结首列":"Freeze first column",()=>{table.classList.toggle("freeze");remember();});
  new ResizeObserver(()=>table.style.setProperty("--top",nav.offsetHeight+"px")).observe(nav);
  function filterRows(){values.forEach((_,r)=>table.rows[r+1]!.hidden=!matches(r));}
  filter.oninput=()=>{filterRows();highlight();};
  document.oncopy=e=>{
    if(anchor===end || !table.contains(document.activeElement) || !e.clipboardData)return;
    const rows:string[][]=[];
    selected((r,c)=>{(rows[r]??=[]).push(values[r]![c]!);});
    e.preventDefault();
    e.clipboardData.setData("text/plain",rows.filter(Boolean).map(row=>row.map(v=>/[\t"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v).join("\t")).join("\n"));
  };
  let fill:string|undefined;
  let initialized=false;
  let hydrate:(r:number)=>void=()=>{};
  let observer:IntersectionObserver|undefined,columnObserver:IntersectionObserver|undefined;
  let mount:(r:number,c:number)=>void=()=>{};
  function draw(){
    for(const input of nav.querySelectorAll("input")){
      if(!input.hasAttribute("aria-label"))input.setAttribute("aria-label",input.placeholder||input.title);
    }
    marks.clear();observer?.disconnect();columnObserver?.disconnect();
    lists.replaceChildren();
    for(const [col,items] of choices){
      const list=document.createElement("datalist");list.id="om-list-"+col;
      for(const item of items)list.append(new Option(item,item));
      lists.append(list);
    }
    const virtual=values.length*order.length>2500;
    const rows:HTMLTableRowElement[]=[];
    const mounted=new Set<number>(),columns=new Set<number>();
    const wide=virtual&&order.length>16;
    if(wide){
      for(let c=0;c<5;c++)columns.add(c);
      columnObserver=new IntersectionObserver(entries=>{
        for(const {target,isIntersecting} of entries){
          if(!target.isConnected)continue;
          const c=Number((target as HTMLElement).dataset.column);
          if(isIntersecting)columns.add(c);else columns.delete(c);
          for(const r of mounted){
            if(!r)continue;
            if(isIntersecting)mount(r,c);
            else if(!drag&&fill===undefined&&cells[r]?.[c]&&cells[r]![c]!==document.activeElement){
              rows[r]!.cells[c+1]!.replaceChildren();delete cells[r]![c];
            }
          }
        }
      },{rootMargin:"0px 360px"});
    }
    if(virtual)observer=new IntersectionObserver(entries=>{
      for(const item of entries){
        const tr=item.target as HTMLTableRowElement,r=Number(tr.dataset.row);
        if(rows[r]!==tr||!tr.isConnected)continue;
        if(item.isIntersecting)hydrate(r);
        else if(cells[r]&&!tr.contains(document.activeElement)&&!drag&&fill===undefined){
          tr.replaceChildren();delete cells[r];mounted.delete(r);
        }
      }
    },{rootMargin:"500px 0px"});
    error.textContent="";cells.length=0;table.replaceChildren();
    const head=table.insertRow();
    handle(head,"",-1,"");
    order.forEach((_,i)=>{
      handle(head,"column",i,String(i+1));
      const search=document.createElement("input");search.type="search";
      search.placeholder=(zh?"筛选 ":"Filter ")+values[0]![i];search.value=filters.get(i)??"";
      search.setAttribute("aria-label",search.placeholder);
      search.oninput=()=>{if(search.value)filters.set(i,search.value.toLowerCase());else filters.delete(i);filterRows();highlight();};
      head.lastElementChild!.append(search);
    });
    hydrate=(r:number)=>{
      if(cells[r])return;
      const tr=rows[r]!;
      handle(tr,"row",r?r:-1,r?String(r):"H");
      mounted.add(r);cells[r]=[];
      for(let c=0;c<order.length;c++){
        const cell=tr.insertCell();
        if(!r&&wide){cell.dataset.column=String(c);columnObserver!.observe(cell);}
        if(!wide||!r||columns.has(c))mount(r,c);
      }
    };
    mount=(r,c)=>{
        if(c<0||c>=order.length||cells[r]?.[c])return;
        const tr=rows[r]!,row=values[r]!,value=row[c]!;
        const el=document.createElement("input");el.dataset.pos=r+":"+c;el.classList.toggle("marked",marks.has(r+":"+c));el.value=value;el.size=widths.get(c)??20;
        if(r&&choices.has(c))el.setAttribute("list","om-list-"+c);
        el.setAttribute("aria-label",(zh?"行 ":"Row ")+r+(zh?" 列 ":" Column ")+(c+1));
        el.oninput=()=>{save(cellState(r,c));row[c]=el.value;highlight();host.postMessage({type:"cell",r,c,value:el.value});};
        el.onblur=e=>{
          if(e.relatedTarget instanceof Node&&tr.contains(e.relatedTarget))return;
          if(!matches(r))tr.hidden=true;
        };
        el.onfocus=()=>{anchor=end=[r,c];highlight();};
        el.onmousedown=e=>{if(e.shiftKey){e.preventDefault();end=[r,c];highlight();}};
        el.onkeydown=e=>{
          if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
          let next=r,col=c;
          const direction=e.shiftKey?-1:1;
          if(e.key==="Enter")next+=direction;
          else if(e.key==="ArrowUp")next--;
          else if(e.key==="ArrowDown")next++;
          else if(e.key==="Tab"){
            col+=direction;
            if(col<0||col>=order.length){next+=direction;col=col<0?order.length-1:0;}
          }else if(!e.shiftKey&&el.selectionStart===el.selectionEnd){
            if(e.key==="ArrowLeft"&&el.selectionStart===0)col--;
            else if(e.key==="ArrowRight"&&el.selectionEnd===el.value.length)col++;
            else return;
          }else return;
          while(next!==r&&values[next]&&table.rows[next+1]!.hidden)next+=Math.sign(next-r);
          if(values[next]){hydrate(next);mount(next,col);}
          const target=cells[next]?.[col];
          if(target){e.preventDefault();target.focus();target.select();}
        };
        el.onpaste=e=>{
          const text=e.clipboardData?.getData("text/plain")??"";
          if(!/[\t\r\n]/.test(text))return;
          e.preventDefault();
          try{
            const block=parseRows(text,"\t",1);
            const targets=values.map((_,i)=>i).filter(i=>i>=r&&visible(i));
            if(targets[0]!==r||block.length>targets.length || c+block[0]!.length>order.length)throw Error(zh?"粘贴范围超出表格":"Paste exceeds grid");
            save();
            block.forEach((line,i)=>line.forEach((v,j)=>values[targets[i]!]![c+j]=escapeCell(v)));
            anchor=[r,c];end=[targets[block.length-1]!,c+block[0]!.length-1];error.textContent="";draw();
          }catch(err){error.textContent=String(err);}
        };
        const cell=tr.cells[c+1]!,grip=document.createElement("i");
        grip.draggable=true;grip.title=zh?"拖动填充":"Drag to fill";
        grip.ondragstart=e=>{anchor=end=[r,c];fill=el.value;e.dataTransfer?.setData("text/plain",fill);};
        grip.ondragend=()=>{fill=undefined;};
        cell.ondragover=e=>{if(fill!==undefined){e.preventDefault();end=[r,c];highlight();}};
        cell.ondrop=e=>{
          if(fill===undefined)return;
          e.preventDefault();end=[r,c];save();
          selected((i,j)=>values[i]![j]=fill!);fill=undefined;draw();
        };
        if(r>=Math.min(anchor[0]!,end[0]!)&&r<=Math.max(anchor[0]!,end[0]!)&&
          c>=Math.min(anchor[1]!,end[1]!)&&c<=Math.max(anchor[1]!,end[1]!))el.classList.add("selected");
        cell.append(el,grip);cells[r]![c]=el;
    };
    values.forEach((_,r)=>{
      const tr=rows[r]=table.insertRow();
      if(virtual&&r){
        tr.dataset.row=String(r);tr.style.height="38px";observer!.observe(tr);
      }
      if(!virtual||r<12)hydrate(r);
    });
    table.style.setProperty("--head",head.offsetHeight+"px");filterRows();highlight();if(initialized)draft();initialized=true;
  }
  draw();
},{once:true});
host.postMessage({type:"ready"});
