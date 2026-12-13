import { renderWaveDrom } from "../renderers/wavedrom";
import { parseWaveForm } from "../document/wave-form";
declare function acquireVsCodeApi(): {postMessage(data: unknown): void};
const host = acquireVsCodeApi();
const apply = document.querySelector<HTMLButtonElement>("#apply")!;
const add = document.querySelector<HTMLButtonElement>("#add")!;
const root = document.querySelector("main")!;
window.addEventListener("message", ({data: {initial, zh}}) => {
  const signal = !!initial.signal;
  const rows: Record<string, string | number>[] = initial.signal ?? initial.reg;
  const columns = signal ? ["name", "wave", "period", "phase"] : ["name", "bits"];
  document.getElementById("note")!.textContent = zh ? "应用后将重排为 JSON，移除 JSON5 注释。关闭面板可放弃更改。" :
    "Apply writes formatted JSON and removes JSON5 comments. Close to discard.";
  apply.textContent = zh ? "应用到源码" : "Apply to source";
  add.textContent = zh ? "添加一行" : "Add row";
  function preview() {
    const image = document.querySelector("img")!;
    const status = document.querySelector("output")!;
    apply.disabled = true;
    try {
      const text = JSON.stringify(initial, null, 2);
      document.querySelector("pre")!.textContent = text;
      parseWaveForm(text);
      const result = renderWaveDrom(text, {idPrefix: "form", theme: "light"});
      if (!result.ok) throw new Error(result.message);
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(result.svg);
      status.textContent = "";
      apply.disabled = false;
    } catch (e) { image.removeAttribute("src"); status.textContent = String(e); }
  }
  function draw() {
    root.replaceChildren();
    rows.forEach((row, i) => {
      const section = document.createElement("section");
      for (const key of columns) {
        const label = document.createElement("label");
        label.textContent = key;
        const input = document.createElement("input");
        const numeric = !["name","wave"].includes(key);
        input.type = numeric ? "number" : "text";
        input.step = key === "bits" ? "1" : "any";
        input.value = String(row[key] ?? "");
        input.oninput = () => {
          if (numeric && !input.value) delete row[key];
          else row[key] = numeric ? input.valueAsNumber : input.value;
          preview();
        };
        label.append(input);
        section.append(label);
      }
      for (const delta of [-1, 1, 0]) {
        const button = document.createElement("button");
        button.textContent = delta === -1 ? "↑" : delta ? "↓" : zh ? "删除" : "Remove";
        button.disabled = i + delta < 0 || i + delta >= rows.length || rows.length === 1;
        button.onclick = () => {
          rows.splice(i, 1);
          if (delta) rows.splice(i + delta, 0, row);
          draw();
        };
        section.append(button);
      }
      root.append(section);
    });
    add.disabled = rows.length >= 128;
    preview();
  }
  apply.onclick = () => host.postMessage({ type: "apply", text: JSON.stringify(initial) });
  add.onclick = () => { rows.push(signal ? {name:"sig", wave:"0.1."} : {name:"FIELD", bits:1}); draw(); };
  draw();
}, { once: true });
host.postMessage({type:"ready"});
