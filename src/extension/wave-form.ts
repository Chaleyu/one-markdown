import * as vscode from "vscode";
import path from "node:path";
import {writeFile} from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { parseWaveForm, waveBody, patchWave } from "../document/wave-form";
import { activeSourceEditor } from "./table-editing-service";

export function editWaveForm(context: vscode.ExtensionContext) {
  const editor = activeSourceEditor();
  if (!editor) return;
  const { document } = editor;
  const version = document.version;
  const body = waveBody(document.getText(), editor.selection.active.line);
  if (!body) {
    void vscode.window.showInformationMessage(vscode.l10n.t("Place the cursor inside a closed top-level WaveDrom fence."));
    return;
  }
  let initial;
  try { initial = parseWaveForm(body.text); }
  catch (error) {
    const position = error as {lineNumber?: number; columnNumber?: number};
    if (position.lineNumber) {
      const line = Math.min(document.lineCount - 1, body.line + position.lineNumber - 1);
      const point = document.validatePosition(new vscode.Position(line, Math.max(0, (position.columnNumber ?? 1) - 1)));
      editor.selection = new vscode.Selection(point, point);
      editor.revealRange(editor.selection);
    }
    const message = error instanceof Error ? error.message : String(error);
    void vscode.window.showWarningMessage(message.startsWith("Use a signal or register array") ?
      vscode.l10n.t("Use up to 200 signals or 128 register fields.") : message === "Invalid period or phase." ?
      vscode.l10n.t("Use a positive period up to 100 and a phase between -100 and 100.") : message);
    return;
  }
  const root = vscode.Uri.joinPath(context.extensionUri, "out");
  const panel = vscode.window.createWebviewPanel("oneMarkdown.waveForm", "WaveDrom", vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [root] });
  const nonce = randomBytes(16).toString("hex");
  const script = panel.webview.asWebviewUri(vscode.Uri.joinPath(root, "wave-form.js"));
  let applying = false;
  panel.webview.onDidReceiveMessage(async event => {
    if (event?.type === "ready") {
      await panel.webview.postMessage({ initial, zh: vscode.env.language === "zh-cn" });
      return;
    }
    if(!applying&&event?.type==="region"&&typeof event.text==="string"&&event.text.length<=65536){
      applying=true;
      try{
        const {signal}=parseWaveForm(event.text);
        if(!Array.isArray(signal)||signal.length>24||signal.some(r=>typeof r.wave!=="string"||r.wave.length>64))throw Error("Invalid region");
        const runtime=require(path.join(__dirname,"diagram-runtime.cjs")) as typeof import("./lazy-diagram-runtime");
        const result=runtime.renderDiagram("wavedrom",event.text,{theme:"light",ordinal:1,idPrefix:"wave-region"});
        if(!result.ok)throw Error(result.message);
        const dest=await vscode.window.showSaveDialog({filters:{SVG:["svg"]},saveLabel:vscode.env.language==="zh-cn"?"导出逻辑选区（不含相位与连线）":"Export logic without phases or edges"});
        if(!dest)return;
        if(dest.scheme!=="file"||!dest.fsPath.toLowerCase().endsWith(".svg"))throw Error("Choose a new local SVG");
        await writeFile(dest.fsPath,result.svg,{flag:"wx"});
      }catch(error){void vscode.window.showWarningMessage(String(error));}
      finally{applying=false;}
      return;
    }
    if (applying || event?.type !== "apply" || typeof event.text !== "string") return;
    if (document.isClosed || document.version !== version || !vscode.window.visibleTextEditors.includes(editor)) {
      void vscode.window.showWarningMessage(vscode.l10n.t("The editor changed. Run the command again."));
      return;
    }
    applying = true;
    try {
      const eol = document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";
      const next = parseWaveForm(event.text);
      let text = patchWave(document.getText().slice(body.start, body.end), next, event.order);
      if (text === undefined) {
        const accept = vscode.l10n.t("Reformat as JSON");
        const answer = await vscode.window.showWarningMessage(
          vscode.l10n.t("This change requires rewriting the block as JSON and removing comments. Continue?"),
          { modal: true }, accept);
        if (answer !== accept) { applying = false; return; }
        if (document.isClosed || document.version !== version || !vscode.window.visibleTextEditors.includes(editor)) {
          throw new Error(vscode.l10n.t("The editor changed. Run the command again."));
        }
        text = JSON.stringify(next, null, 2).replaceAll("\n", eol) + eol;
      }
      const replacement = text;
      if (!await editor.edit(b => b.replace(new vscode.Range(document.positionAt(body.start),
        document.positionAt(body.end)), replacement))) throw new Error(vscode.l10n.t("The editor rejected the change."));
      panel.dispose();
    } catch (error) {
      applying = false;
      void vscode.window.showWarningMessage(String(error));
    }
  });
  panel.webview.html = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">
body{padding:18px;max-width:1100px;margin:auto}h2{font-weight:500}
section{display:flex;flex-wrap:wrap;gap:6px;align-items:end;border-bottom:1px solid var(--vscode-panel-border);padding:12px 0}
label{display:grid;gap:5px;flex:1 1 85px;min-width:0}
textarea{width:98%;min-height:4em}button,input,textarea{font:inherit;padding:7px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-panel-border);min-width:0}
button{cursor:pointer;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
button:focus,input:focus{outline:1px solid var(--vscode-focusBorder)}
button:disabled{opacity:.45}#apply{background:var(--vscode-button-background);color:var(--vscode-button-foreground);float:right}
aside{max-height:30vh;overflow:auto;margin-block:10px}aside div{white-space:nowrap;padding:3px}
aside strong{display:inline-block;width:8em;overflow:hidden;text-overflow:ellipsis;vertical-align:middle}
nav input{width:9em}nav [role=status]{align-self:center}nav{display:flex;flex-wrap:wrap;gap:4px}aside span{display:inline-block;width:3em;text-align:center;font-family:monospace}
aside button{width:3em;touch-action:none;user-select:none;padding:4px 0;border-radius:0;font-family:monospace}
aside .chosen,nav [aria-pressed=true]{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}
aside [data-level="1"]{border-top:3px solid var(--vscode-charts-green)}
aside [data-level="0"]{border-bottom:3px solid var(--vscode-charts-blue)}
img{width:100%;background:white}output{display:block;color:var(--vscode-errorForeground);margin:12px 0}pre{white-space:pre-wrap}
button,input,textarea,select,summary{outline-offset:2px}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--vscode-focusBorder,Highlight)}body[class*="high-contrast"] :is(button,input,textarea,select){border:1px solid var(--vscode-contrastBorder,currentColor)}body[class*="high-contrast"] :is(.chosen,.marked,.selected,[aria-pressed=true]){outline:2px dashed var(--vscode-contrastActiveBorder,Highlight);outline-offset:-3px}@media(forced-colors:active){.marked,.selected,.chosen,[aria-pressed=true]{outline:2px dashed Highlight;outline-offset:-3px}}summary{cursor:pointer;padding:6px}</style><h2>WaveDrom</h2><img alt="WaveDrom"><output role="status"></output><main></main><p id="note"></p>
<button id="add"></button><button id="apply"></button><pre></pre><script nonce="${nonce}" src="${script}"></script>`;
}
