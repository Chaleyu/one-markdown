import assert from "node:assert/strict";
import { once } from "node:events";
import path from "node:path";
import test from "node:test";
import { Worker } from "node:worker_threads";

import { standaloneHtml } from "../src/export/html";
import { renderDiagram } from "../src/renderers/diagram-renderer";

const base = { root: process.cwd(), file: path.resolve("example.md") };

test("packaged HTML worker embeds local assets, renders MathML, diagrams and navigable sections", async () => {
  const source = [
    "---", "hidden: FRONT_MATTER", "---", "# Alpha", "## Repeat", "## Repeat",
    "A | B", "---|---", "1 | first<br>second", "",
    "![sample](assets/typst/sample.png)", "", "$\\RR$ and a note[^n]", "",
    "$$x^2$$", "", "```mermaid", "flowchart LR", "A-->B", "```",
    "```wavedrom", "{signal:[{name:'clk',wave:'p..'}]}", "```",
    "```js", "const n = 5;", "```", "", "[^n]: Note text."
  ].join("\r\n");
  const worker = new Worker(path.resolve("out/html-worker.cjs"), {
    workerData: { ...base, source, macros: { "\\RR": "\\mathbb{R}" }, paper: { accent: "#24abcf" } }
  });
  try {
    const [result] = await once(worker, "message");
    assert.equal(result.error, undefined);
    const html = new TextDecoder().decode(result.bytes);
    assert.match(html, /<title>Alpha<\/title>/);
    assert.match(html, /href="#repeat-1"/);
    assert.match(html, /id="repeat-1"/);
    assert.equal(html.match(/<details open>/g)?.length, 3);
    assert.equal(html.match(/data:image\/svg\+xml;base64/g)?.length, 2);
    assert.match(html, /data:image\/png;base64/);
    assert.match(html, /hljs-keyword/);
    assert.match(html, /Note text/);
    assert.match(html, /first<br>\s*second/);
    assert.match(html, /#24abcf/);
    assert.equal(html.match(/<math\b/g)?.length, 2);
    assert.doesNotMatch(html, /FRONT_MATTER|<script|src="https?:/);
  } finally {
    await worker.terminate();
  }
});

test("standalone output escapes active markup, blocks command links and refuses remote images", async () => {
  const source = '<script>alert(1)</script>\n\n[go](command:run)\n\n`$literal$`';
  const html = await standaloneHtml({ ...base, source, paper: { title: "</title><script>" } }, renderDiagram);
  assert.doesNotMatch(html, /<script|href="command:|<math\b/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /default-src 'none'/);
  await assert.rejects(standaloneHtml({ ...base, source: "![x](https://example.org/img.png)" }, renderDiagram), /local images/);
  await assert.rejects(standaloneHtml({ ...base, source: "![x](assets/typst/sample.png)", root: path.resolve("src") }, renderDiagram), /outside/);
});
