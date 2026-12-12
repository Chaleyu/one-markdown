import { parentPort, workerData } from "node:worker_threads";
import path from "node:path";

import { standaloneHtml, type HtmlRequest } from "./html";

if (!parentPort) throw new Error("HTML export requires a worker.");
const port = parentPort;
void standaloneHtml(workerData as HtmlRequest, (...args) => {
  const runtime = require(path.join(__dirname, "diagram-runtime.cjs")) as
    typeof import("../extension/lazy-diagram-runtime");
  return runtime.renderDiagram(...args);
}).then(html => {
  const bytes = new TextEncoder().encode(html);
  port.postMessage({ bytes }, [bytes.buffer]);
}, error => port.postMessage({ error: error instanceof Error ? error.message : String(error) }));
