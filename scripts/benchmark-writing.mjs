import { Worker } from "node:worker_threads";
import { once } from "node:events";
import path from "node:path";
import assert from "node:assert/strict";

// Fixed-size English paragraphs, no external files or local document contents.
const paragraph = "word ".repeat(200) + "\n\n";
for (const mib of [1,5,10]) {
  const n = Math.floor(mib * 1024 * 1024 / paragraph.length);
  const source = "# Test\n\n" + paragraph.repeat(n) + "- [ ] pending";
  const worker = new Worker(path.resolve("out/writing-worker.cjs"), { resourceLimits:{maxOldGenerationSizeMb:256} });
  try {
    for (const action of ["summary","lookup","review"]) {
      const start = performance.now();
      const timer = setTimeout(() => void worker.terminate(),30000);
      try {
        const message = once(worker,"message");
        worker.postMessage({source,action,options:action === "lookup" ? {line:0} : undefined});
        const [result] = await message;
        if (action === "summary") assert.equal(result.stats.total,1);
        if (action === "lookup") assert.equal(result.end,source.length);
        if (action === "review") assert.ok(result.some(i => i.line === 2 + 2*n));
        console.log(JSON.stringify({mib,action,bytes:source.length,ms:Math.round(performance.now()-start)}));
      } finally { clearTimeout(timer); }
    }
  } finally { await worker.terminate(); }
}
