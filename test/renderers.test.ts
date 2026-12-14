import {renderWaveDrom} from "../src/renderers/wavedrom";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import MarkdownIt from "markdown-it";

import { WaveCompletionCache, waveContext, waveFence, type WaveTemplate } from "../src/document/wave-input";
import { renderDiagram } from "../src/renderers/diagram-renderer";
import { installDiagramPreviewPlugin } from "../src/renderers/markdown-it-plugin";

const mermaidSource = `flowchart LR
  request[Markdown source] --> editor[VS Code Editor]
  editor --> preview[Preview]
  preview --> request`;

const timingSource = `{
  signal: [
    { name: 'clk', wave: 'p......' },
    { name: 'data', wave: 'x.3x=x.', data: ['A', 'B', 'C'] },
    {},
    { name: 'req', wave: '0.1..0.' },
    { name: 'ack', wave: '0..1.0.' }
  ],
  edge: ['a~>b'],
  head: { text: 'Editor loop', tick: 0 }
}`;

const registerSource = `{
  reg: [
    { bits: 8, name: 'status', type: 4 },
    { bits: 8, name: 'control', type: 3 },
    { bits: 8, name: 'payload', type: 2 }
  ],
  config: { hscale: 2 }
}`;

test("renders a Pele Mermaid flowchart to isolated SVG", () => {
  const first = renderDiagram("mermaid", mermaidSource, {
    idPrefix: "test-mermaid-1",
    ordinal: 1
  });
  const second = renderDiagram("mermaid", mermaidSource, {
    idPrefix: "test-mermaid-2",
    ordinal: 2
  });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!first.ok || !second.ok) {
    return;
  }

  assert.match(first.svg, /^<svg\b/);
  assert.match(first.svg, /request|Markdown source/i);
  assert.doesNotMatch(first.svg, /<script\b/i);
  assert.notEqual(first.svg, second.svg);
});

test("renders WaveDrom timing and register diagrams without executing source", () => {
  const timing = renderDiagram("wavedrom", timingSource, {
    idPrefix: "test-timing",
    ordinal: 1
  });
  const register = renderDiagram("wavedrom", registerSource, {
    idPrefix: "test-register",
    ordinal: 2
  });

  assert.equal(timing.ok, true);
  assert.equal(register.ok, true);
  if (!timing.ok || !register.ok) {
    return;
  }

  assert.match(timing.svg, /^<svg\b/);
  assert.match(timing.svg, /clk/);
  assert.match(timing.svg, /Editor loop/);
  assert.match(register.svg, /status/);
  assert.match(register.svg, /control/);
  assert.doesNotMatch(timing.svg, /<script\b/i);
});

test("keeps invalid source visible and escapes the error", () => {
  const markdown = new MarkdownIt();
  installDiagramPreviewPlugin(markdown);

  const html = markdown.render(
    "```wavedrom\n{ signal: [ <script>alert(1)</script> }\n```"
  );

  assert.match(html, /could not be rendered/i);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
});

test("renders multiple diagrams with distinct preview IDs and preserves normal fences", () => {
  const markdown = new MarkdownIt();
  installDiagramPreviewPlugin(markdown);

  const html = markdown.render([
    "```mermaid",
    mermaidSource,
    "```",
    "",
    "```wavedrom",
    timingSource,
    "```",
    "",
    "```ts",
    "const value = 1;",
    "```"
  ].join("\n"));

  assert.match(html, /id="preview-mermaid-1-pele-/);
  assert.match(html, /id="preview-wavedrom-2-wavedrom-/);
  assert.match(html, /class="language-ts"/);
  assert.equal((html.match(/class="mde-diagram /g) ?? []).length, 2);
});

test("leaves native Mermaid to VS Code and ships the WaveDrom editor", async () => {
  const packageJson = JSON.parse(await readFile("package.json", "utf8")) as {
    contributes: {
      "markdown.codeBlockEditorProviders": Array<{
        selector: { language?: string };
        id: string;
        source: {
          kind?: string;
          entrypoint?: string;
          apiVersion?: number;
        };
      }>;
    };
  };
  const providers = packageJson.contributes["markdown.codeBlockEditorProviders"];

  assert.deepEqual(
    providers.map(provider => provider.selector.language),
    ["wavedrom"]
  );
  assert.equal(providers[0]?.source.kind, "static");

  for (const provider of providers) {
    assert.equal(typeof provider.source.entrypoint, "string");
    const entrypoint = await readFile(
      path.resolve(provider.source.entrypoint as string),
      "utf8"
    );
    assert.match(entrypoint, /block-editor\.js/);
  }
});

test("WaveDrom insert action supplies editable content for one native fence", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8"));
  const provider = manifest.contributes["markdown.codeBlockEditorProviders"]
    .find((entry: { selector: { language?: string } }) =>
      entry.selector.language === "wavedrom");
  const action = provider.insertActions.find((item: { label: string }) =>
    item.label === "WaveDrom");
  assert.ok(action);
  const body = Array.isArray(action.content) ? action.content.join("\n") : action.content;
  const markdown = new MarkdownIt();
  const tokens = markdown.parse("```wavedrom\n" + body + "\n```\n", {});
  assert.equal(tokens.length, 1);
  const token = tokens[0]!;
  assert.equal(token.type, "fence");
  assert.equal(token.content, body + "\n");
  const edited = token.content.replace("clk", "user_clock");
  for (const [source, label] of [[token.content, "clk"], [edited, "user_clock"]] as const) {
    const result = renderDiagram("wavedrom", source, { idPrefix: "insert-action" });
    assert.ok(result.ok);
    assert.ok(result.svg.includes(label));
  }
});

test("renders the mixed acceptance document without touching unsupported fences", async () => {
  const markdown = new MarkdownIt();
  installDiagramPreviewPlugin(markdown);
  const fixture = await readFile(
    "docs/acceptance/mixed-diagrams.md",
    "utf8"
  );
  const html = markdown.render(fixture);

  assert.equal((html.match(/class="mde-diagram /g) ?? []).length, 5);
  assert.equal(
    (html.match(/class="mde-diagram--error /g) ?? []).length,
    0
  );
  assert.match(html, /读取 Markdown/);
  assert.match(html, /sequenceDiagram|Human|File/);
  assert.match(html, /RESERVED/);
  assert.match(html, /class="language-javascript"/);
  assert.match(html, /class="language-typst"/);
  assert.match(html, /not executable/);
});

test("keeps every error local and leaves the rest of the acceptance document readable", async () => {
  const markdown = new MarkdownIt({ html: false });
  installDiagramPreviewPlugin(markdown);
  const fixture = await readFile(
    "docs/acceptance/error-cases.md",
    "utf8"
  );
  const html = markdown.render(fixture);

  assert.equal(
    (html.match(/class="mde-diagram mde-diagram--error /g) ?? []).length,
    3
  );
  assert.equal((html.match(/class="mde-diagram /g) ?? []).length, 5);
  assert.match(html, /class="language-unknown-diagram"/);
  assert.match(html, /This block must remain a code block/);
  assert.match(html, /所有错误之后的正文必须正常显示/);
  assert.match(html, /&lt;script&gt; &amp; &quot;quoted&quot;/);
  assert.doesNotMatch(html, /<img src=x onerror=/);
  assert.doesNotMatch(html, /alert\('must-not-execute'\)/);
});

test("maps the WaveDrom canvas, text, lines, and grid to host theme variables", () => {
  const result = renderDiagram("wavedrom", timingSource, {
    idPrefix: "theme-mapping",
    ordinal: 1
  });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }

  assert.match(
    result.svg,
    /fill\s*:\s*var\(--mde-wavedrom-background\)/
  );
  assert.match(
    result.svg,
    /fill\s*:\s*var\(--mde-wavedrom-foreground\)/
  );
  assert.match(
    result.svg,
    /stroke\s*:\s*var\(--mde-wavedrom-line\)/
  );
  assert.match(
    result.svg,
    /stroke\s*:\s*var\(--mde-wavedrom-grid\)/
  );
  assert.doesNotMatch(result.svg, /fill:white/);
});

test("keeps WaveDrom semantic bus colors while replacing only theme chrome", () => {
  const result = renderDiagram("wavedrom", timingSource, {
    idPrefix: "theme-semantics",
    ordinal: 1
  });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }

  assert.match(result.svg, /#theme-semantics-wavedrom-svgcontent_1\s+\.s8\{[^}]*fill:#ffffb4/i);
  assert.match(result.svg, /#theme-semantics-wavedrom-svgcontent_1\s+\.s10\{[^}]*fill:#b9e0ff/i);
  assert.match(result.svg, /#theme-semantics-wavedrom-svgcontent_1\s+\.s14\{[^}]*fill:#f5c2c0/i);
  assert.match(result.svg, /marker[^>]+style="fill:#0041c4"/i);
  assert.match(
    result.svg,
    /class="s1"\s+style="[^"]*stroke:var\(--mde-wavedrom-line\)/i
  );
  assert.match(
    result.svg,
    /class="s10"\s+style="[^"]*fill:#b9e0ff/i
  );
});

test("Preview and Editor styles use explicit WaveDrom variables without whole-SVG invert", async () => {
  const previewCss = await readFile("media/preview.css", "utf8");
  const editorCss = await readFile(
    "media/block-editor/block-editor.css",
    "utf8"
  );
  const sharedCss = await readFile("media/wavedrom-theme.css", "utf8");

  for (const css of [previewCss, editorCss]) {
    assert.doesNotMatch(css, /filter:\s*invert/i);
  }
  assert.match(sharedCss, /--mde-wavedrom-background:/);
  assert.match(sharedCss, /--mde-wavedrom-foreground:/);
  assert.match(sharedCss, /--mde-wavedrom-line:/);
  assert.match(sharedCss, /--mde-wavedrom-grid:/);
});

test("scopes every WaveDrom skin rule to its own SVG root", () => {
  const first = renderDiagram("wavedrom", timingSource, {
    idPrefix: "scope-first",
    ordinal: 1
  });
  const second = renderDiagram("wavedrom", timingSource, {
    idPrefix: "scope-second",
    ordinal: 2
  });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!first.ok || !second.ok) {
    return;
  }

  assert.match(first.svg, /#scope-first-wavedrom-svgcontent_1\s+text\{/);
  assert.match(first.svg, /#scope-first-wavedrom-svgcontent_1\s+\.s1\{/);
  assert.doesNotMatch(first.svg, /#scope-second-wavedrom-svgcontent_2/);
  assert.match(second.svg, /#scope-second-wavedrom-svgcontent_2\s+text\{/);
  assert.match(second.svg, /#scope-second-wavedrom-svgcontent_2\s+\.s1\{/);
  assert.doesNotMatch(second.svg, /#scope-first-wavedrom-svgcontent_1/);
});

test("materializes standalone light SVG for export consumers", () => {
  const mermaid = renderDiagram("mermaid", mermaidSource, {
    idPrefix: "export-mermaid",
    theme: "light"
  });
  const wavedrom = renderDiagram("wavedrom", timingSource, {
    idPrefix: "export-wavedrom",
    theme: "light"
  });

  assert.equal(mermaid.ok, true);
  assert.equal(wavedrom.ok, true);
  if (!mermaid.ok || !wavedrom.ok) {
    return;
  }
  assert.doesNotMatch(mermaid.svg, /var\(--pele-/);
  assert.doesNotMatch(mermaid.svg, /var\(--_/);
  assert.match(mermaid.svg, /--_bg:#fff/);
  assert.doesNotMatch(wavedrom.svg, /var\(--mde-wavedrom-/);
  assert.match(wavedrom.svg, /fill:#ffffff/);
  assert.match(wavedrom.svg, /fill\s*:\s*#111827/);
  assert.match(wavedrom.svg, /fill:#ffffb4/);
});

test("assigns a root id and themes id-less WaveDrom register diagrams", () => {
  const source = `{
    reg: [
      { bits: 8, name: "DATA" },
      { bits: 4, name: "CTRL" },
      { bits: 4, name: 0 }
    ],
    config: { bits: 16 }
  }`;
  const result = renderDiagram("wavedrom", source, {
    idPrefix: "reg-review",
    ordinal: 1
  });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.match(result.svg, /^<svg\b[^>]*\bid="reg-review-wavedrom-root"/);
  assert.match(result.svg, /<style\b/);
  assert.match(result.svg, /data-mde-background/);
  assert.match(
    result.svg,
    /#reg-review-wavedrom-root\s+\[stroke="black"\]/i
  );
  assert.match(
    result.svg,
    /stroke:\s*var\(--mde-wavedrom-line\)\s*!important/i
  );
  assert.match(
    result.svg,
    /#reg-review-wavedrom-root\s+text\{[^}]*fill:\s*var\(--mde-wavedrom-foreground\)/i
  );
});

test("every WaveDrom menu template renders in a CRLF source fence", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8"));
  const templates: WaveTemplate[] = manifest.contributes["markdown.codeBlockEditorProviders"][0].insertActions;
  assert.equal(new Set(templates.map(item => item.label)).size, templates.length);
  for (const template of templates) {
    const text = waveFence(template, "hello\r\n");
    assert.doesNotMatch(text, /(?<!\r)\n/);
    const [token] = new MarkdownIt().parse(text, {});
    assert.equal(token?.info, "wavedrom");
    const diagram = renderDiagram("wavedrom", token!.content, { idPrefix: "template" });
    assert.ok(diagram.ok, template.label);
    assert.match(diagram.svg, /<svg/);
  }
});

test("limits wave completions to fence interiors and protects literals on insertion", () => {
  const source = "---\n\n---\n\n~~~~wavedrom\n{\n\n}\n~~~~\n\n```js\n\n```\n";
  assert.equal(waveContext(source, 1), undefined);
  assert.equal(waveContext(source, 3), "blank");
  assert.equal(waveContext(source, 4), undefined);
  assert.equal(waveContext(source, 6), "wave");
  assert.equal(waveContext(source, 8), undefined);
  assert.equal(waveContext(source, 9), "blank");
  assert.equal(waveContext(source, 11), undefined);
  assert.equal(waveContext("```wavedrom\n", 1), "wave");
  assert.equal(waveContext("```\n", 1), undefined);
});

test("reuses WaveDrom membership across cursor lines and invalidates on edits and reopen", () => {
  const cache = new WaveCompletionCache();
  let reads = 0;
  let text = "```wavedrom\n{\n  signal: []\n}\n```\n\n```js\n{}\n```";
  const doc = { version: 1, getText() { reads++; return text; } };
  assert.equal(cache.contains(doc, 1), true);
  assert.equal(cache.contains(doc, 2), true);
  assert.equal(cache.contains(doc, 4), false);
  assert.equal(cache.contains(doc, 7), false);
  assert.equal(reads, 1);
  text = text.replace("wavedrom", "json");
  assert.equal(cache.contains({ ...doc }, 2), false);
  doc.version++;
  assert.equal(cache.contains(doc, 2), false);
  assert.equal(cache.contains(doc, 3), false);
  assert.equal(reads, 3);
});

import { parseWaveForm, waveBody } from "../src/document/wave-form";
test("wave form isolates the closed body and validates editable fields", () => {
  const source = "note\r\n~~~wavedrom\r\n{signal:[{name:'clk',wave:'p...',period:2}]}\r\n~~~";
  const body = waveBody(source, 2)!;
  assert.equal(parseWaveForm(body.text).signal[0].period, 2);
  assert.equal(source.slice(body.end), "~~~");
  assert.equal(waveBody(source.slice(0,-3), 2), undefined);
  assert.throws(() => parseWaveForm("{reg:[{bits:-1}]}"));
  assert.throws(() => parseWaveForm("{reg:[{bits:5},{bits:4}],config:{bits:8}}"), /width/);
  assert.throws(() => parseWaveForm("{signal:[['group']]}"));
});

import { patchWave } from "../src/document/wave-form";
test("nested signals preserve comments, commas, quoted bus values and CRLF", () => {
  const src = "{signal:[['group', /* left */ {wave:'x3', data:['//foo'],},],], // tail\r\n}\r\n";
  const model = parseWaveForm(src);
  model.signal[0][1].wave = "x4";
  assert.equal(patchWave(src, model), src.replace("'x3'", '"x4"'));
  model.signal.push({wave:"10"});
  assert.equal(patchWave(src, model), undefined);
});

import { nextLogic, fieldRanges } from "../src/document/wave-form";
test("wave grid logic and register bit ranges handle boundaries", () => {
  assert.equal(Array.from("01.xz", nextLogic).join(""), "1.xz0");
  const layout = fieldRanges([{bits:3}, {bits:5}], 8);
  assert.deepEqual(layout.fields, [{low:0,high:2},{low:3,high:7}]);
  assert.equal(layout.overflow, false);
  assert.equal(fieldRanges([{bits:9}], 8).overflow, true);
  assert.throws(() => fieldRanges([{bits:0}]));
});

test("row reordering carries JSON5 comments with signal identity even after value edits", () => {
  const src = "{signal:[/* CLK */{name:'CLK',wave:'p...'},/* DATA */{name:'DATA',wave:'x3..'}]}";
  const model = parseWaveForm(src);
  model.signal.reverse();
  assert.equal(patchWave(src,model),"{signal:[/* DATA */{name:'DATA',wave:'x3..'},/* CLK */{name:'CLK',wave:'p...'}]}");
  model.signal[0].wave = "x4..";
  assert.match(patchWave(src,model,[1,0])!,/DATA \*\/\{name:'DATA',wave:"x4../);
  assert.equal(patchWave(src,model,[0,0]),undefined);
});

test("saved waveform templates cannot close their own Markdown fence",()=>{
  const content=["{/*","```","*/signal:[{wave:'01'}]}"];
  const block=waveFence({label:"user",content},"a\r\n");
  assert.ok(block.startsWith("````wavedrom\r\n"));
  assert.equal(waveBody(block,1)!.text,content.join("\n")+"\n");
});

test("inline trailing block comments stay with reordered signals",()=>{
  const text="{signal:[{name:'CLK',wave:'p...'}, /* CLK */\r\n{name:'DATA',wave:'x3..'} /* DATA */]}";
  const next=parseWaveForm(text);
  next.signal.reverse();
  const out=patchWave(text,next,[1,0])!;
  assert.match(out,/DATA'[^}]*\} \/\* DATA \*\/[\s\S]*CLK'[^}]*\} \/\* CLK \*\//);
  assert.deepEqual(parseWaveForm(out),next);
});

import {editPeriods} from "../src/document/wave-form";
test("period edits retain nodes and reject partial or destructive writes",()=>{
  const lanes=[{wave:"01..",node:"..a."},{wave:"x3..",data:["word"]}];
  assert.equal(editPeriods(lanes,1,2,"delete"),undefined);
  assert.equal(editPeriods(lanes,1,1,"delete"),undefined);
  assert.equal(editPeriods(lanes,3,2,"paste",["10","10"]),undefined);
  assert.deepEqual(editPeriods(lanes,1,2,"insert"),[{wave:"0..1..",node:"....a."},{wave:"x..3.."}]);
  assert.deepEqual(editPeriods(lanes,2,2,"paste",["10","01"]),[{wave:"0110"},{wave:"x301"}]);
  assert.equal(lanes[0]!.wave,"01..");
});

for(const start of [0,1,3,7,63,64,127,128])for(const width of [1,2,3,8,32,64]){
  test("wave cycle round trip at "+start+" width "+width,()=>{
    const lanes=[{wave:"01..".repeat(32),node:".".repeat(127)+"a"},{wave:"x3..".repeat(32),data:["one"]}];
    const inserted=editPeriods(lanes,start,width,"insert")!;
    assert.equal(inserted[0]!.wave.length,128+width);
    const restored=editPeriods(inserted,start,width,"delete")!;
    assert.equal(restored[0]!.node,lanes[0]!.node);
    assert.deepEqual(restored.map(row=>row.wave),lanes.map(row=>row.wave));
  });
}

test("wave deletion and paste cannot leave a leading continuation",()=>{
 assert.equal(editPeriods([{wave:"1...0"}],0,1,"delete")![0]!.wave,"1..0");
 assert.equal(editPeriods([{wave:"0.1."}],0,1,"paste",["."]),undefined);
});

import {clockLane,busLane,laneTime} from "../src/document/wave-form";
for(const period of [1,1.5,2,10,100])for(const phase of [-100,-.5,0,.5,100])for(const cycles of [1,2,64,65,2048]){
  test('clock '+[period,phase,cycles],()=>{
    const row={...clockLane(cycles,period),phase};
    assert.equal(row.wave.length,cycles);
    assert.equal(laneTime(row,0),-phase||0);
    assert.equal(laneTime(row,cycles)-laneTime(row,0),cycles*period);
  });
}
test("bus labels preserve spaces and reject missing entries",()=>{
  assert.deepEqual(busLane(" 1, hi there "),{name:"bus",wave:"==",data:["1","hi there"]});
  assert.throws(()=>busLane("1,,3"));
  assert.throws(()=>clockLane(2049,2));
});

import {validateField,registerTable,tableRegister} from "../src/document/wave-form";
import {applyReplacementEdits} from "../src/document/table-formatter";
import {planTableEdit,gridSnapshot} from "../src/document/table-editing";
for(const bits of [1,2,3,4,7,8,9,15,16,17,24,31,32,33,48,63,64,65,96,127,128,255,256,512,1024]){
  for(const radix of [2,10,16])for(const delta of [-1n,0n,1n,2n]){
    const reset=(radix===2?"0b":radix===16?"0x":"")+((1n<<BigInt(bits))+delta).toString(radix);
    test("register reset "+[bits,radix,delta],()=>{
      const check=()=>validateField({bits,reset});
      if(delta>=0n)assert.throws(check);else assert.doesNotThrow(check);
    });
  }
}
test("register field table round trip",()=>{
  const reg=[{name:"ENA",bits:1,access:"rw",reset:"1"},{name:"STATUS",bits:7,access:"ro"}];
  const rows=gridSnapshot(registerTable(JSON.stringify({reg})),3)!.values;
  assert.deepEqual(parseWaveForm(waveBody(tableRegister(rows),1)!.text).reg,reg);
  rows[1]![5]="5";assert.throws(()=>tableRegister(rows));
});

test("register width survives sparse field table conversion",()=>{
  const rows=gridSnapshot(registerTable("{reg:[{bits:1}],config:{bits:32}}"),3)!.values;
  assert.equal(parseWaveForm(waveBody(tableRegister(rows),1)!.text).config.bits,32);
  rows[1]![6]="0";assert.throws(()=>tableRegister(rows));
});

import {moveEdge,timedClock,protocolLanes} from "../src/document/wave-form";
test("shift binary edges without crossing another edge",()=>{
  assert.equal(moveEdge("0.1..0",2,4),"0...10");
  assert.equal(moveEdge("0.1..0",2,1),"01...0");
  assert.equal(moveEdge("0.1..0",2,5),undefined);
  assert.equal(moveEdge("0=1..0",2,3),undefined);
});
test("clock duty and phase",()=>{
  assert.equal(timedClock(2,4,1,-1).wave,"10..10..");
  assert.throws(()=>timedClock(2,4,4,0));
});
for(const p of ["SPI","I2C","UART","AXI","APB"])test(p+" timing example",()=>{
  const text=JSON.stringify({signal:[[p,...protocolLanes(p)]]});
  parseWaveForm(text);
  assert.ok(renderWaveDrom(text,{idPrefix:"bus"}).ok);
});

import {registerCode} from "../src/document/wave-form";
test("register constants preserve wide masks, offsets and enumerations",()=>{
  const text="{config:{bits:64},reg:[{bits:60,name:'Reserved'},{name:'mode',bits:4,enum:{run:3}}]}";
  assert.match(registerCode(text,"c"),/REG_MODE_MASK UINT64_C\(0xF000000000000000\)/);
  assert.match(registerCode(text,"sv"),/REG_MODE_RUN = 64'h3000000000000000/);
  assert.throws(()=>registerCode(text.replace("run:3","run:16"),"sv"));
});

import {formulaAt} from "../src/document/equations";
test("locate inline and multiline equations outside fences",()=>{
  assert.deepEqual(formulaAt("a $x$ b",3),{start:2,end:5});
  assert.deepEqual(formulaAt("$$\r\nx\r\n$$",4),{start:0,end:9});
  assert.equal(formulaAt("~~~\n$x$\n~~~",5),undefined);
  assert.equal(formulaAt("\x60$x$\x60",2),undefined);
});

test("large grid accepts 200,000 cells and refuses another row",()=>{
  const row="|"+(" x |").repeat(64)+"\n";
  const grid=row+"|"+"---|".repeat(64)+"\n"+row.repeat(3124);
  const values=gridSnapshot(grid,2)!.values;
  assert.equal(values.length,3125);
  values[3124]![63]="end";
  const edit=planTableEdit(grid,{start:2,end:2},{kind:"grid",values,order:values[0]!.map((_,i)=>i)});
  assert.ok(edit.ok);
  assert.match(applyReplacementEdits(grid,edit.edits),/end\s*\|\s*$/);
  assert.equal(gridSnapshot(grid+row,2),undefined);
});

test("revalidate enums after shrinking fields",()=>{
  assert.throws(()=>parseWaveForm("{reg:[{bits:1,enum:{ON:7}}]}"),/Enum/);
});
test("repeated equations locate by token position",()=>{
  assert.deepEqual(formulaAt("$x$ $x$",5),{start:4,end:7});
  assert.equal(formulaAt("\x60$x$\x60 $x$",2),undefined);
});

import {importVcd,waveWindow} from "../src/document/wave-form";
test("VCD samples retain values across skipped ticks",()=>{
 const src="$scope module top $end $var wire 1 ! clk $end $enddefinitions $end\n#0 0! #2 1! #5 0!";
 assert.deepEqual(importVcd(src,1,2,4).signal,[{name:"top.clk",wave:"010."}]);
 assert.throws(()=>importVcd(src,1,0,4));
 assert.equal(waveWindow([{wave:"01..."}],3)[0]!.wave,"1.");
});

import {mapOutput,registerMap} from "../src/document/wave-form";
test("register map checks byte ranges and retains unknown reset bits",()=>{
  const reg=(name:string,n:number)=>"~~~wavedrom\n{name:'"+name+"',base:'0x1000',offset:"+n+",config:{bits:32},reg:[{bits:2,name:'MODE',reset:3}]}\n~~~\n";
  const source=reg("STATUS",4)+reg("CTRL",0);
  assert.equal(registerMap(source)[0]!.known,3n);
  assert.match(mapOutput(source,"rust"),/REG_STATUS_ADDR: u64 = 0x1004/);
  assert.match(mapOutput(source,"sv"),/REG_CTRL_MODE_MASK/);
  assert.throws(()=>registerMap(reg("A",0)+reg("B",2)),/overlap/);
});

import {starters} from "../src/document/starters";
test("technical starters produce usable maps in both locales",()=>{
  for(const zh of [true,false]){
    const [spec,report]=starters(zh);
    assert.equal(registerMap(spec!.content).length,1);
    assert.match(mapOutput(spec!.content,"markdown"),/0x1000/);
    assert.match(report!.content,/- \[ \]/);
  }
});

test("vector identifiers do not mutate VCD scalars",()=>{
 const input="$var wire 1 ! flag $end\n$var wire 8 1! bus [7:0] $end\n$enddefinitions $end\n#0\n0!\nb00000000 1!\n#1\n";
 assert.equal(importVcd(input,0,1,2).signal[0]!.wave,"0.");
});
test("register table roundtrip preserves addressing and enum values",()=>{
 const body="{name:'CTRL',base:'0x1000',offset:4,config:{bits:8},reg:[{name:'MODE',bits:8,enum:{idle:0,run:1},reset:0}]}";
 const rows=gridSnapshot(registerTable(body),3)!.values;
 const back=tableRegister(rows);
 assert.equal(registerMap(back)[0]!.address,4100n);
 assert.match(mapOutput(back,"c"),/REG_CTRL_MODE_RUN/);
});

import {clockStats,vcdSignals} from "../src/document/wave-form";
test("hierarchical buses retain unknowns, radix and selected scalar values",()=>{
 const v="$scope module top $end\n$var wire 8 ! D $end\n$upscope $end\n$enddefinitions $end\nb1010 !\n#2\nbx !";
 assert.equal(vcdSignals(v).get("!")?.name,"top.D");
 assert.deepEqual(importVcd(v,0,1,3,["!"]).signal[0],{name:"top.D",wave:"=.=",data:["0xA","xxxxxxxx"]});
 assert.deepEqual(importVcd(v,0,1,1,["!"],10).signal[0]?.data,["10"]);
 assert.deepEqual(clockStats("01.0.1",1),{hz:0.25,duty:50});
});

import {exportSvd,importSvd} from "../src/document/svd";
test("flat SVD round trips addresses, reset masks and enum constants",()=>{
 const src="~~~wavedrom\n{name:'CTRL',base:'0x1000',offset:4,config:{bits:8},reg:[{name:'MODE',access:'rw',bits:2,enum:{idle:0,run:1},reset:1}]}\n~~~";
 const xml=exportSvd(src), restored=importSvd(xml);
 for(const language of ["sv","rust","c"] as const)assert.equal(mapOutput(restored,language),mapOutput(src,language));
 assert.throws(()=>importSvd("<!DOCTYPE device>"+xml));
 assert.throws(()=>importSvd(xml.replace("<register>","<register derivedFrom='CTRL'>")));
});

import {svgDimensions} from "../src/document/png";
test("SVG metadata reads root dimensions without nested attributes",()=>{
 assert.equal(svgDimensions("<svg width='45px' height='2'><image width='120'/></svg>"),"45 × 2 px");
 assert.equal(svgDimensions("<svg width='100%' viewBox='0 0 100 56'/>"),"viewBox 100 × 56");
 assert.equal(svgDimensions("<svg><rect width='20' height='5'/></svg>"),undefined);
});

test("selected waveform data skips adjacent labels and address view includes gaps",()=>{
 assert.deepEqual(waveWindow([{wave:"=..=.",data:["A","B"]}],1,2)[0]?.data,["A"]);
 assert.match(mapOutput([0,4].map(offset=>starters(false)[0]!.content.replace("offset:0","offset:"+offset).replace("CTRL","REG"+offset)).join("\n\n"),"gaps"),/0x1001 \| 0x1003 \| — \| 3/);
});

test("SVD arrays and derived registers expand checked addresses and inherited bit ranges",()=>{
 const xml='<device><width>32</width><peripherals><peripheral><baseAddress>0x100</baseAddress><registers>'+
 '<register><name>CTRL</name><addressOffset>0</addressOffset><fields><field><name>SEL</name><bitRange>[6:4]</bitRange></field></fields></register>'+
 '<register derivedFrom="CTRL"><dim>2</dim><dimIncrement>4</dimIncrement><dimIndex>1-2</dimIndex><name>PORT[%s]</name><addressOffset>4</addressOffset></register>'+
 '</registers></peripheral></peripherals></device>';
 const text=importSvd(xml);
 assert.deepEqual(registerMap(text).map(r=>r.address),[256n,260n,264n]);
 assert.match(mapOutput(text,"c"),/REG_PORT2_SEL_MASK UINT64_C\(0x70\)/);
 assert.throws(()=>importSvd(xml.replace("<dim>2","<dim>1025")));
 assert.throws(()=>importSvd(xml.replace('derivedFrom="CTRL"','derivedFrom="PORT[%s]"')));
});

test("SVD nested clusters, peripheral inheritance, field arrays and local derived fields",()=>{
 const xml='<device><width>32</width><peripherals><peripheral><name>P</name><baseAddress>0x100</baseAddress><registers>'+
 '<cluster><dim>2</dim><dimIncrement>8</dimIncrement><dimIndex>A-B</dimIndex><name>IO%s</name><addressOffset>4</addressOffset>'+
 '<cluster><name>CH</name><addressOffset>0</addressOffset><register><name>R</name><addressOffset>0</addressOffset><fields>'+
 '<field><dim>2</dim><dimIncrement>1</dimIncrement><name>B%s</name><bitOffset>0</bitOffset><bitWidth>1</bitWidth></field>'+
 '<field><name>CFG</name><bitOffset>2</bitOffset><bitWidth>2</bitWidth><access>read-writeOnce</access></field>'+
 '<field derivedFrom="CFG"><name>MODE</name><bitOffset>4</bitOffset></field></fields></register></cluster></cluster></registers></peripheral>'+
 '<peripheral derivedFrom="P"><name>Q</name><baseAddress>0x200</baseAddress></peripheral></peripherals></device>';
 const text=importSvd(xml);
 assert.deepEqual(registerMap(text).map(r=>r.address),[260n,268n,516n,524n]);
 assert.match(mapOutput(text,"c"),/REG_Q_IOB_CH_R_MODE_MASK UINT64_C\(0x30\)/);
 assert.match(exportSvd(text),/<access>read-writeOnce<\/access>/);
 assert.throws(()=>importSvd(xml.replace('derivedFrom="CFG"','derivedFrom="MODE"')),/inheritance/);
});

test("SVD side effects survive WaveDrom round trips without accepting XML injection",()=>{
 const text='~~~wavedrom\n{name:"STAT",offset:0,config:{bits:8},reg:[{name:"FLAG",bits:1,access:"W1C"},{name:"R",bits:1,access:"RC"}]}\n~~~';
 const xml=exportSvd(importSvd(exportSvd(text)));
 assert.match(xml,/<modifiedWriteValues>oneToClear</);
 assert.match(xml,/<readAction>clear</);
 assert.throws(()=>exportSvd(text.replace('access:"RC"','readAction:"<bad>"')),/readAction/);
});

test("SVD preserves original device extensions and projects alternate views, write ranges and partial masks",()=>{
 const xml='<device><width>8</width><peripherals><peripheral><name>IO</name><baseAddress>0</baseAddress><registers>'+
 '<register><name>DATA</name><addressOffset>0</addressOffset><resetValue>5</resetValue><resetMask>7</resetMask>'+
 '<writeConstraint><writeAsRead>true</writeAsRead></writeConstraint><fields><field><name>VAL</name><bitOffset>0</bitOffset><bitWidth>8</bitWidth>'+
 '<writeConstraint><range><minimum>1</minimum><maximum>6</maximum></range></writeConstraint></field></fields></register>'+
 '<register><name>VIEW</name><alternateRegister>DATA</alternateRegister><addressOffset>0</addressOffset></register>'+
 '</registers></peripheral></peripherals><vendorExtensions><tool>备注</tool></vendorExtensions></device>';
 const md=importSvd(xml);
 assert.equal(exportSvd(md),xml);
 assert.deepEqual(registerMap(md).map(r=>r.known),[7n,0n]);
 const flat=exportSvd(md,true);
 assert.match(flat,/<alternateRegister>DATA/);
 assert.match(flat,/<maximum>6/);
 assert.match(flat,/<writeAsRead>true/);
 assert.equal(registerMap(importSvd(flat))[0]?.known,7n);
 const edited=md.replace('"VAL"','"VALUE"');
 assert.throws(()=>exportSvd(edited),/Registers changed/);
 assert.match(exportSvd(edited,true),/<name>VALUE/);
 assert.throws(()=>importSvd(xml.replace("maximum>6","maximum>256")),/range/);
 assert.throws(()=>importSvd(xml.replace(">DATA</alternate",">NONE</alternate")),/alternate/);
});

test("SVD wildcard and default enums never become misleading fixed constants",()=>{
 const xml='<device><width>8</width><peripherals><peripheral><baseAddress>0</baseAddress><registers><register><name>R</name><addressOffset>0</addressOffset><fields><field><name>STATE</name><bitRange>[2:0]</bitRange><enumeratedValues>'+
 '<enumeratedValue><name>Special</name><value>#1xx</value></enumeratedValue><enumeratedValue><name>Other</name><isDefault>true</isDefault></enumeratedValue>'+
 '</enumeratedValues></field></fields></register></registers></peripheral></peripherals></device>';
 const md=importSvd(xml);
 assert.equal(exportSvd(md),xml);
 assert.match(exportSvd(md,true),/<value>#1xx/);
 assert.match(exportSvd(md,true),/<isDefault>true/);
 assert.doesNotMatch(mapOutput(md,"c"),/SPECIAL|OTHER/);
});

test("SVD patches explicit reset edits only when reimport produces exactly the requested register map",()=>{
 const xml='<device><width>8</width><peripherals><peripheral><baseAddress>0</baseAddress><registers>'+
 '<register><name>CTRL</name><description>Keep</description><addressOffset>0</addressOffset><resetValue>1</resetValue><access>read-write</access></register>'+
 '</registers></peripheral></peripherals><vendorExtensions><note>Keep this</note></vendorExtensions></device>';
 const md=importSvd(xml);
 const patched=exportSvd(md.replace('"0x1"','"0x2"'));
 assert.match(patched,/<note>Keep this<\/note>/);
 assert.match(patched,/<description>Keep<\/description>/);
 assert.equal(registerMap(importSvd(patched))[0]?.reset,2n);
 const array=importSvd(xml.replace("<name>CTRL","<dim>2</dim><dimIncrement>1</dimIncrement><name>CTRL%s"));
 assert.throws(()=>exportSvd(array.replace('"0x1"','"0x2"')),/Registers changed/);
 assert.equal(exportSvd(md+"\n\nNotes"),xml);
});

test("SVG size ignores quoted lookalikes and handles angle brackets inside attributes", () => {
  assert.equal(svgDimensions(`<svg aria-label=" width='90' >" width="15" height="20"/>`), "15 × 20 px");
  assert.equal(svgDimensions(`<svg title=" width='90'" height="20"/>`), undefined);
  assert.equal(svgDimensions('<svg-icon width="1" height="2"/>'), undefined);
});

test("SVG metadata validates the entire numeric list and supports exponent notation", () => {
  for (const invalid of ["x 0 8 9", "0,,0 8 9", "0 0 0x10 5", "0 0 Infinity 4"]) {
    assert.equal(svgDimensions(`<svg viewBox="${invalid}"/>`), undefined);
  }
  assert.equal(svgDimensions('<svg width="1e2px" height=".5"/>'), "100 × 0.5 px");
});
