import { renderWaveDrom } from "../renderers/wavedrom";
import { clockStats, waveWindow,validateField, timedClock, protocolLanes, moveEdge, busLane, laneTime, editPeriods, parseWaveForm, nextLogic, fieldRanges } from "../document/wave-form";
declare function acquireVsCodeApi(): {postMessage(data: unknown): void};
const host = acquireVsCodeApi();
const apply = document.querySelector<HTMLButtonElement>("#apply")!;
const add = document.querySelector<HTMLButtonElement>("#add")!;
const root = document.querySelector("main")!;
window.addEventListener("message", ({data: {initial, zh}}) => {
  const signal = !!initial.signal;
  let rows: any[] = initial.signal ?? initial.reg;
  const collapsed=new WeakSet<object>();
  const identity = new WeakMap<object,number>();
  const leaves = () => rows.flat(Infinity).filter(row => typeof row === "object");
  leaves().forEach((row,i) => identity.set(row,i));
  const columns = signal ? ["name", "wave", "data", "node", "period", "phase"] : ["name", "bits", "access","reset","enum"];
  document.getElementById("note")!.textContent = zh ? "结构修改需确认重排。数组形式的 data 使用 JSON 数组。" :
    "Structural changes require confirmation. Enter array data as a JSON array.";
  apply.textContent = zh ? "应用到源码" : "Apply to source";
  add.textContent = zh ? "添加一行" : "Add row";
  let timer: ReturnType<typeof setTimeout>;
  function queuePreview() {
    apply.disabled = true;
    clearTimeout(timer);
    if (!brush&&!edgeDrag) timer = setTimeout(preview, 160);
  }
  const controls = document.createElement("aside");
  const toolbar = document.createElement("nav");
  root.before(toolbar);
  function tool(id:string,label:string,handler:()=>void) {
    const b=document.createElement("button");
    b.id=id;
    b.textContent=label;
    b.onclick=handler;
    toolbar.append(b);
    return b;
  }
  const history:string[]=[];
  let position=-1;
  function record() {
    const entry=JSON.stringify({initial,order:leaves().map(row=>identity.get(row)??-1)});
    if(history[position]!==entry) {
      history.splice(position+1);
      history.push(entry);
      while(history.length>40||history.length>1&&history.reduce((n,v)=>n+v.length,0)>12000000)history.shift();
      position=history.length-1;
    }
    undo.disabled=position<=0;
    redo.disabled=position>=history.length-1;
  }
  function restore(delta:number) {
    const entry=history[position+delta];
    if(!entry) return;
    position+=delta;
    const saved=JSON.parse(entry);
    for(const key of Object.keys(initial)) delete initial[key];
    Object.assign(initial,saved.initial);
    rows=initial.signal??initial.reg;
    leaves().forEach((row,i)=>identity.set(row,saved.order[i]));
    draw();
  }
  const undo=tool("undo",zh?"撤销":"Undo",()=>restore(-1));
  const redo=tool("redo",zh?"重做":"Redo",()=>restore(1));
  let start=0, zoom=100;
  let brush:{input:HTMLInputElement;state:string;last:number}|undefined;
  let edgeDrag:{input:HTMLInputElement;from:number;wave:string}|undefined;
  const finish=()=>{if(edgeDrag){edgeDrag=undefined;preview();} if(brush){ brush=undefined; queuePreview(); } };
  window.addEventListener("pointerup",finish);
  window.addEventListener("pointercancel",finish);
  window.addEventListener("blur",finish);
  const measurement=document.createElement("span");
  measurement.setAttribute("role","status");
  const offset=document.createElement("input");
  offset.type="number";offset.value="0";offset.min="-99999";offset.max="99999";
  offset.setAttribute("aria-label",zh?"起始周期":"Cycle origin");
  offset.onchange=()=>{if(!offset.checkValidity()||!offset.value)offset.value="0";grid();};
  let firstRow=0;
  let selecting=false, clip:string[]=[];
  let origin:[number,number]|undefined, cursor:[number,number]|undefined;
  function bounds(){
    if(!origin||!cursor)return;
    return {top:Math.min(origin[0],cursor[0]),bottom:Math.max(origin[0],cursor[0]),
      left:Math.min(origin[1],cursor[1]),right:Math.max(origin[1],cursor[1])};
  }
  if(!signal){
    const width=document.createElement("select");
    for(const n of [8,16,32,64])width.add(new Option(n+" bit",String(n)));
    width.value=String(initial.config?.bits??32);
    toolbar.append(width);
    tool("reserved",zh?"补齐保留位":"Pad reserved bits",()=>{
      const bits=Number(width.value);
      if(!bits||rows.some(row=>!Number.isInteger(row.bits)||row.bits<1))return;
      const remaining=bits-fieldRanges(rows).total;
      if(remaining<0||remaining>0&&rows.length>=128){
        document.querySelector("output")!.textContent=zh?"字段超出容量":"Fields exceed capacity";return;
      }
      if(remaining)rows.push({name:"Reserved",access:"reserved",bits:remaining});
      initial.config={...initial.config,bits};draw();
    });
  }
  const unit=document.createElement("select");
  if(signal){
    for(const u of [zh?"周期":"cycles","fs","ps","ns","µs","ms","s"])unit.add(new Option(u,u));
    unit.onchange=()=>grid();
    unit.title=zh?"每基础周期的单位":"Unit per base cycle";
    const cycles=document.createElement("input"),period=document.createElement("input"),bus=document.createElement("input");
    cycles.type=period.type="number";cycles.min=period.min="1";cycles.max="2048";period.max="100";
    cycles.value="8";period.value="1";period.step="0.5";
    cycles.title=zh?"周期数":"Clock cycles";period.title=zh?"周期长度":"Period";
    bus.placeholder=zh?"逗号分隔总线值":"Comma-separated bus values";
    function appendLane(make:()=>object){
      if(add.disabled)return;
      try{rows.push(make());draw();}
      catch{document.querySelector("output")!.textContent=zh?"检查周期数、周期长度或总线值":"Check clock cycles, period or bus values";}
    }
    const high=document.createElement("input"),phase=document.createElement("input");
    high.type=phase.type="number";high.value=phase.value="0";high.min="0";phase.step="any";
    high.title=zh?"高电平长度，0 为标准时钟":"High ticks, 0 for standard clock";
    phase.title=zh?"相位":"Phase";
    for(const field of [cycles,period,high,phase]){
      const caption=document.createElement("label");caption.append(field.title+" ",field);toolbar.append(caption);
    }
    toolbar.append(unit);
    const protocol=document.createElement("select");
    for(const p of ["SPI","I2C","UART","AXI","APB","AXI4-Lite","FIFO","Reset","Valid/Ready"])protocol.add(new Option(p,p));
    toolbar.append(protocol);
    tool("protocol",zh?"追加协议示例":"Append protocol example",()=>{
      const lanes=protocolLanes(protocol.value);
      if(leaves().length+lanes.length>200)return;
      rows.push([protocol.value,...lanes]);draw();
    });
    tool("clock",zh?"添加时钟":"Add clock",()=>appendLane(()=>timedClock(cycles.valueAsNumber,period.valueAsNumber,high.valueAsNumber,phase.valueAsNumber)));
    toolbar.append(bus);
    tool("bus",zh?"添加总线":"Add bus",()=>appendLane(()=>busLane(bus.value)));
    const search=document.createElement("input");
    search.type="search";search.placeholder=zh?"搜索信号":"Find signal";
    search.setAttribute("aria-label",search.placeholder);
    toolbar.append(search);
    let found=-1;
    const find=tool("find",zh?"查找下一个":"Find next",()=>{
      const items=Array.from(root.querySelectorAll<HTMLInputElement>("section input:first-of-type")).filter(el=>el.closest("label")===el.closest("section")?.firstElementChild);
      for(let n=1;n<=items.length;n++){
        const i=(found+n)%items.length;
        if(items[i]!.value.toLowerCase().includes(search.value.trim().toLowerCase())){
          found=i;firstRow=24*Math.floor(i/24);preview();
          for(let parent=items[i]!.closest("details");parent;parent=parent.parentElement?.closest("details")??null)parent.open=true;
          items[i]!.focus();items[i]!.select();measurement.textContent=items[i]!.value;return;
        }
      }
      measurement.textContent=zh?"未找到信号":"No matching signal";
    });
    search.oninput=()=>{found=-1;};
    search.onkeydown=e=>{if(e.key==="Enter")find.click();};
    const label=document.createElement("label");
    label.append(zh?"起点 ":"Origin ",offset);
    toolbar.append(label,measurement);
    const select=tool("select",zh?"框选":"Select",()=>{
      selecting=!selecting;origin=cursor=undefined;
      select.setAttribute("aria-pressed",String(selecting));grid();
    });
    const warn=()=>document.querySelector("output")!.textContent=zh?
      "请检查选区、波形长度和 data/node 标注。":"Check selection, wave length and data/node labels.";
    for(const delta of [-1,1])tool("shift"+delta,delta<0?"← −1":"→ +1",()=>{
      const box=bounds();if(!box)return warn();
      const group=leaves().slice(box.top,box.bottom+1);
      if(group.some(r=>r.node||r.data||!/^[01xz][01xz.]+$/.test(r.wave)))return warn();
      record();
      for(const lane of group){
        const w=lane.wave;
        lane.wave=delta>0?"x"+w.slice(0,-1):(w[1]==="."?w[0]:w[1])+w.slice(2)+".";
      }
      draw();
    });
    tool("copy",zh?"复制波形":"Copy wave",()=>{
      const box=bounds();
      if(!box)return warn();
      const block=leaves().slice(box.top,box.bottom+1).map(row=>row.wave.slice(box.left,box.right+1));
      if(block.some(s=>s.length!==box.right-box.left+1))return warn();
      clip=block;
    });
    for(const action of ["paste","insert","delete"] as const)tool(action,
      action==="paste"?(zh?"粘贴波形":"Paste wave"):action==="insert"?(zh?"插入周期":"Insert cycles"):(zh?"删除周期":"Delete cycles"),()=>{
      const box=bounds();
      if(!box||root.querySelector(":invalid"))return warn();
      const paste=action==="paste";
      const lanes=leaves().slice(box.top,paste?box.top+clip.length:box.bottom+1);
      if(paste && (!clip.length||lanes.length!==clip.length))return warn();
      const edits=editPeriods(lanes,box.left,paste?clip[0]!.length:box.right-box.left+1,action,clip);
      if(!edits)return warn();
      record();
      edits.forEach((edit,i)=>Object.assign(lanes[i],edit));
      origin=cursor=undefined;
      draw();
    });
    const jump=document.createElement("input");
    jump.type="number";jump.min="1";jump.max="5000";jump.value="1";jump.title=zh?"周期序号":"Cycle number";
    toolbar.append(jump);
    tool("jump",zh?"跳转到周期":"Go to cycle",()=>{
      if(jump.value&&jump.checkValidity()){start=Math.floor((jump.valueAsNumber-1)/64)*64;preview(true);}
    });
    tool("svgRegion",zh?"选区逻辑 SVG":"Selection logic SVG",()=>{
      const box=bounds();
      if(!box||box.bottom-box.top>=24||box.right-box.left>=64||leaves().slice(box.top,box.bottom+1).some(r=>r.wave.length<=box.right)){
        measurement.textContent=zh?"请选择最多 24 行、64 周期的有效区域":"Select up to 24 lanes and 64 cycles";return;
      }
      const region=waveWindow(leaves().slice(box.top,box.bottom+1),box.left,box.right-box.left+1);
      host.postMessage({type:"region",text:JSON.stringify({signal:region})});
    });
    tool("upRows",zh?"上 24 行":"↑ 24 rows",()=>{firstRow=Math.max(0,firstRow-24);preview(true);});
    tool("downRows",zh?"下 24 行":"↓ 24 rows",()=>{firstRow+=24;preview(true);});
    tool("prev","◀ 64",()=>{start=Math.max(0,start-64);preview(true);});
    tool("next","64 ▶",()=>{start+=64;preview(true);});
    controls.addEventListener("wheel",event=>{
      if(!event.ctrlKey&&!event.metaKey)return;
      event.preventDefault();zoom=Math.max(60,Math.min(180,zoom+(event.deltaY<0?10:-10)));
      controls.style.fontSize=zoom+"%";
    },{passive:false});
    for(const step of [-20,20]) tool(step>0?"in":"out",step>0?"+":"−",()=>{
      zoom=Math.min(180,Math.max(60,zoom+step));
      controls.style.fontSize=zoom+"%";
    });
  }
  root.before(controls);
  function grid() {
    const focused = document.activeElement;
    const focusIndex = Array.from(controls.querySelectorAll("button,input")).findIndex(el => el === focused);
    const scroll = controls.scrollTop;
    buildGrid();
    if (focusIndex >= 0) controls.querySelectorAll<HTMLElement>("button,input")[focusIndex]?.focus({preventScroll:true});
    controls.scrollTop = scroll;
  }
  function buildGrid() {
    controls.replaceChildren();
    if (signal) {
      const inputs = root.querySelectorAll<HTMLInputElement>("input[data-wave]");
      const limit=Math.max(0,...Array.from(inputs,input=>Array.from(input.value).length));
      start=Math.min(start,Math.max(0,Math.floor((limit-1)/64)*64));
      document.querySelector<HTMLButtonElement>("#prev")!.disabled=!start;
      document.querySelector<HTMLButtonElement>("#next")!.disabled=start+64>=limit;
      const box=bounds(),base=Number(offset.value)||0;
      const lanes=leaves();
      const time=([i,j]:[number,number])=>base+laneTime(lanes[i]??{},j);
      const fmt=(n:number)=>Number(n.toFixed(8));
      measurement.textContent=box ? "A "+fmt(time(origin!))+" · B "+fmt(time(cursor!))+" · Δ "+fmt(Math.abs(time(cursor!)-time(origin!)))+" "+unit.value : "";
      if(box&&box.top===box.bottom&&unit.selectedIndex>0){
        const row=lanes[box.top];
        const stats=clockStats(row.wave.slice(box.left,box.right+1),(row.period??1)*10**((unit.selectedIndex-6)*3));
        if(stats)measurement.textContent+=" · "+stats.hz.toPrecision(5)+" Hz · "+fmt(stats.duty)+"%";
      }
      const axis=document.createElement("div");
      axis.append(document.createElement("strong"));
      for(let t=start;t<Math.min(start+64,limit);t++) {
        const tick=document.createElement("span");
        tick.textContent=String(t+base);
        axis.append(tick);
      }
      controls.append(axis);
      firstRow=Math.min(firstRow,24*Math.max(0,Math.floor((inputs.length-1)/24)));
      document.querySelector<HTMLButtonElement>("#upRows")!.disabled=firstRow===0;
      document.querySelector<HTMLButtonElement>("#downRows")!.disabled=firstRow+24>=inputs.length;
      inputs.forEach((input, i) => {
        if(i<firstRow||i>=firstRow+24)return;
        const line = document.createElement("div");
        const name = input.closest("section")!.querySelector("input")!.value || String(i + 1);
        const caption = document.createElement("strong");
        caption.textContent = name;
        line.append(caption);
        // Keep the DOM bounded on large diagrams. The text input covers the full row.
        Array.from(input.value).slice(start,start+64).forEach((state, k) => {
          const j=start+k;
          const cell = document.createElement("button");
          cell.textContent = state;
          cell.dataset.level = state;
          cell.setAttribute("aria-label", name + " [" + (j+base) + "] " + state);
          function paint(state:string,from=j) {
            const wave = Array.from(input.value);
            if(j>=wave.length) return;
            for(let n=Math.min(from,j);n<=Math.max(from,j);n++) {
              const el=line.children[n-start+1] as HTMLButtonElement;
              wave[n]=state;
              el.textContent=el.dataset.level=state;
            }
            input.value=wave.join("");
            input.dispatchEvent(new Event("input"));
          }
          const box=bounds();
          if(box && i>=box.top && i<=box.bottom && j>=box.left && j<=box.right)cell.classList.add("chosen");
          cell.onpointerdown=e=>{
            if(selecting)return;
            if(e.button!==0) return;
            if(e.shiftKey){
              if(moveEdge(input.value,j,j))edgeDrag={input,from:j,wave:input.value};
              return;
            }
            brush={input,state:nextLogic(Array.from(input.value)[j]!),last:j};
            paint(brush.state);
          };
          cell.title=zh?"Shift 拖动二值跳变边沿":"Shift-drag a binary transition";
          cell.onpointerenter=e=>{
            if(edgeDrag?.input===input&&e.buttons===1){
              const next=moveEdge(edgeDrag.wave,edgeDrag.from,j);
              if(next){
                input.value=next;input.dispatchEvent(new Event("input"));
                Array.from(line.querySelectorAll("button")).forEach((b,k)=>b.textContent=b.dataset.level=next[start+k]!);
              }
              return;
            }
            if(brush?.input===input && e.buttons===1){
              paint(brush.state,brush.last);
              brush.last=j;
            }
          };
          cell.onclick=e=>{
            if(selecting){
              if(!e.shiftKey || !origin)origin=[i,j];
              cursor=[i,j];grid();return;
            }
            if(!e.detail) paint(nextLogic(Array.from(input.value)[j]!)); };
          line.append(cell);
        });
        if (input.value.length > start+64) line.append(" …");
        controls.append(line);
      });
      return;
    }
    const {fields, total, overflow} = fieldRanges(rows as {bits:number}[], initial.config?.bits);
    controls.append((zh ? "总位宽 " : "Bits ") + total);
    const inputs = root.querySelectorAll<HTMLInputElement>("input[data-bits]");
    fields.forEach(({high, low}, i) => {
      const line = document.createElement("div");
      const left = rows[i], right = rows[i + 1];
      line.append((left.name ?? "") + " [" + high + ":" + low + "] ");
      if (right) {
        const slider = document.createElement("input");
        const sum = left.bits + right.bits;
        slider.type = "range";
        slider.min = String(Math.max(1, sum - 1024));
        slider.max = String(Math.min(1024, sum - 1));
        slider.value = String(left.bits);
        slider.setAttribute("aria-label", (zh ? "调整边界 " : "Resize boundary ") + i);
        slider.oninput = () => {
          left.bits = slider.valueAsNumber;
          right.bits = sum - left.bits;
          inputs[i]!.value = String(left.bits);
          inputs[i + 1]!.value = String(right.bits);
          clearTimeout(timer);
          apply.disabled = true;
        };
        slider.onchange = queuePreview;
        line.append(slider, String(right.name ?? ""));
      }
      controls.append(line);
    });
    if (overflow) throw new Error(zh ? "字段总宽度超过配置位宽" : "Fields exceed configured register width");
  }
  function renderWindow(image:HTMLImageElement){
    const windowed=waveWindow(leaves().slice(firstRow,firstRow+24),start);
    const local=renderWaveDrom(JSON.stringify({signal:windowed}),{idPrefix:"local",theme:"light"});
    if(local.ok)image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(local.svg);
    else image.removeAttribute("src");
  }
  let large=false;
  function preview(navigate=false) {
    if(navigate&&!apply.disabled){
      grid();
      if(large){
        const image=document.querySelector("img")!;
        renderWindow(image);
      }
      return;
    }
    large=false;
    clearTimeout(timer);
    record();
    if (root.querySelector(":invalid")) { apply.disabled = true; return; }
    const image = document.querySelector("img")!;
    const status = document.querySelector("output")!;
    apply.disabled = true;
    try {
      const text = JSON.stringify(initial, null, 2);
      document.querySelector("pre")!.textContent = text;
      grid();
      parseWaveForm(text);
      if(signal && (text.length>100000 || leaves().reduce((n,r)=>n+r.wave.length*(r.period??1),0)>16384)){
        renderWindow(image);
        large=true;status.textContent=zh?"局部逻辑预览，省略时序缩放、相位和连线":"Local logic preview without scaling, phase or edges";
        apply.disabled=false;
        return;
      }
      const result = renderWaveDrom(text, {idPrefix: "form", theme: "light"});
      if (!result.ok) throw new Error(result.message);
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(result.svg);
      status.textContent = "";
      apply.disabled = false;
    } catch (e) { image.removeAttribute("src"); status.textContent = String(e); }
  }
  function draw() {
    origin=cursor=undefined;
    root.replaceChildren();
    if (signal && (!initial.edge || Array.isArray(initial.edge) && initial.edge.every((s:unknown)=>typeof s==="string"))) {
      const edge = document.createElement("textarea");
      edge.setAttribute("aria-label",zh?"边沿":"Edges");
      edge.placeholder=zh?"每行一个边沿，例如 a~>b":"One edge per line, e.g. a~>b";
      edge.value=(initial.edge??[]).join("\n");
      edge.oninput=()=>{
        const lines=edge.value.split("\n").map(s=>s.trim()).filter(Boolean);
        if(lines.length) initial.edge=lines;
        else delete initial.edge;
        queuePreview();
      };
      root.append(edge);
    }
    function group(rows: any[], depth: number,container:HTMLElement=root) {
      rows.forEach((row, i) => {
        if (depth && !i) return;
        if (Array.isArray(row)) {
          const title = document.createElement("input");
          title.value = row[0];
          title.setAttribute("aria-label", zh ? "分组" : "Group");
          title.oninput = () => { row[0] = title.value; queuePreview(); };
          const ungroup=document.createElement("button");
          ungroup.textContent=zh?"解除分组":"Ungroup";
          ungroup.onclick=()=>{rows.splice(i,1,...row.slice(1));draw();};
          const details=document.createElement("details"),summary=document.createElement("summary");
          const updateLabel=()=>{summary.textContent=(title.value||(zh?"信号组":"Signal group"))+" ("+(row.length-1)+")";};
          updateLabel();title.addEventListener("input",updateLabel);
          details.open=!collapsed.has(row);
          details.ontoggle=()=>{if(details.open)collapsed.delete(row);else collapsed.add(row);};
          details.append(summary,title,ungroup);container.append(details);
          group(row,depth+1,details);
          return;
        }
        const section = document.createElement("section");
        section.style.paddingLeft = depth * 14 + "px";
        for (const key of columns) {
          const label = document.createElement("label");
          label.textContent = key;
          const input = document.createElement("input");
          const numeric = ["period","phase","bits"].includes(key);
          if (key === "wave" || key === "bits") input.dataset[key] = "";
          input.type = numeric ? "number" : "text";
          input.step = key === "bits" ? "1" : "any";
          input.value = (key==="enum"&&row[key]!=null)||Array.isArray(row[key]) ? JSON.stringify(row[key]) : String(row[key] ?? "");
          input.oninput = () => {
            input.setCustomValidity("");
            if(key==="enum"){
              if(!input.value.trim())delete row.enum;
              else try{
                const parsed=JSON.parse(input.value);
                if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw Error();
                for(const v of Object.values(parsed)){
                  if(typeof v!=="number"&&typeof v!=="string"||!Number.isInteger(row.bits)||row.bits<1||row.bits>1024)throw Error();
                  validateField({bits:row.bits,reset:v});
                }
                row.enum=parsed;
              }catch{input.setCustomValidity(zh?"请输入位宽内的 JSON 枚举对象":"Enter a JSON enum within field width");input.reportValidity();apply.disabled=true;return;}
            }else if (key === "data" && input.value.trimStart().startsWith("[")) {
              try {
                const data = JSON.parse(input.value);
                if (!Array.isArray(data) || !data.every(x => typeof x === "string")) throw new Error();
                row[key] = data;
              } catch {
                input.setCustomValidity(zh ? "请输入字符串数组" : "Use an array of strings");
                input.reportValidity();
                apply.disabled = true;
                return;
              }
            } else if ((numeric || key==="access" || key==="reset" || key === "node" || key === "data") && !input.value) delete row[key];
            else row[key] = numeric ? input.valueAsNumber : input.value;
            queuePreview();
          };
          label.append(input);
          section.append(label);
        }
        if(signal && i+1<rows.length && depth<8 && !Array.isArray(rows[i+1])) {
          const pair=document.createElement("button");
          pair.textContent=zh?"与下一行分组":"Group with next";
          pair.onclick=()=>{rows.splice(i,2,[zh?"分组":"Group",row,rows[i+1]]);draw();};
          section.append(pair);
        }
        if(signal && Array.isArray(row.data) && row.data.every((s:unknown)=>typeof s==="string")) {
          const data = section.querySelectorAll("input")[2]!;
          row.data.slice(0,32).forEach((value:string,n:number)=>{
            const input=document.createElement("input");
            input.setAttribute("aria-label","data["+n+"]");
            input.value=value;
            input.oninput=()=>{row.data[n]=input.value;data.value=JSON.stringify(row.data);queuePreview();};
            section.append(input);
          });
          data.onchange=()=>{if(data.validity.valid)draw();};
        }
        for (const delta of [-1, 1, 0]) {
          const button = document.createElement("button");
          button.textContent = delta === -1 ? "↑" : delta ? "↓" : zh ? "删除" : "Remove";
          button.setAttribute("aria-label",(delta===-1 ? zh?"上移":"Move up" : delta ? zh?"下移":"Move down" : zh?"删除":"Remove")+" "+(row.name||i+1));
          button.disabled = i + delta < Number(depth > 0) || i + delta >= rows.length || rows.length === 1 + Number(depth > 0);
          button.onclick = () => {
            rows.splice(i, 1);
            if (delta) rows.splice(i + delta, 0, row);
            draw();
          };
          section.append(button);
        }
        container.append(section);
      });
    }
    group(rows, 0);
    add.disabled = root.querySelectorAll("section").length >= (signal?200:128);
    preview();
  }
  apply.onclick = () => host.postMessage({ type: "apply", order: leaves().map(row => identity.get(row) ?? -1), text: JSON.stringify(initial) });
  add.onclick = () => { rows.push(signal ? {name:"sig", wave:"0.1."} : {name:"FIELD", bits:1}); draw(); };
  draw();
}, { once: true });
host.postMessage({type:"ready"});
