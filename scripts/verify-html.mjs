import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

const output = path.resolve(".acceptance", "standalone-html", String(Date.now()));
await mkdir(output, { recursive: true });
const worker = new Worker(path.resolve(process.argv[2] ?? "out/html-worker.cjs"), {
  workerData: {
    root: process.cwd(), file: path.resolve("report.md"),
    source: [
      "# Offline report", "", "## Timing", "", "$x^2$",
      "![sample](assets/typst/sample.png)", "",
      "```wavedrom", "{signal:[{name:'ready',wave:'0.1.'}]}", "```",
      "```mermaid", "flowchart LR", "A --> B", "```"
    ].join("\n")
  }
});
let html;
try {
  const [result] = await once(worker, "message");
  assert.equal(result.error, undefined);
  html = new TextDecoder().decode(result.bytes);
} finally {
  await worker.terminate();
}
await writeFile(path.join(output, "report.html"), html);
// Inspect the document from a separate test page. The export itself has no scripts.
const page = path.join(output, "check.html");
await writeFile(page, `<!doctype html><meta charset="utf-8"><body>
<output>pending</output><iframe></iframe><script>
const frame = document.querySelector('iframe');
frame.onload = () => {
  const doc = frame.contentDocument;
  const images = Array.from(doc.images);
  const section = doc.querySelector('details');
  section.querySelector('summary').click();
  doc.getElementById("mde-night").click();
  const dark = doc.defaultView.getComputedStyle(doc.body).backgroundColor;
  doc.getElementById("mde-day").click();
  const light = doc.defaultView.getComputedStyle(doc.body).backgroundColor;
  const ok = dark !== light && !section.open && images.length === 3 &&
    images.every(i => i.src.startsWith('data:') && i.naturalWidth > 0) &&
    doc.querySelector('nav a[href="#timing"]') && doc.querySelector('math') &&
    !doc.querySelector('script');
  document.querySelector('output').textContent = ok ? 'ok' : 'failed';
};
frame.srcdoc = ${JSON.stringify(html).replaceAll("<", "\\u003c")};
</script>`);
const chrome = process.env.CHROME_PATH ?? (process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const profile = await mkdtemp(path.join(os.tmpdir(), "one-html-"));
try {
  const dom = execFileSync(chrome, [
    "--headless", "--disable-background-networking", "--no-first-run",
    "--host-resolver-rules=MAP * ~NOTFOUND", "--user-data-dir=" + profile,
    "--virtual-time-budget=5000", "--dump-dom", pathToFileURL(page).href
  ], { encoding: "utf8", timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
  assert.ok(dom.includes("<output>ok</output>"), "Offline render failed. See " + page);
  console.log("Offline images, diagrams, MathML, navigation and section toggle passed", output);
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 4 });
}
