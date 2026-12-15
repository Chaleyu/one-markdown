import assert from "node:assert/strict";
import test from "node:test";
import MarkdownIt from "markdown-it";

import { installLazyDiagramPreviewPlugin } from "../src/extension/lazy-diagram-preview-plugin";
import { LazyMarkdownlintHost } from "../src/extension/lazy-markdownlint-host";
import { MarkdownlintService } from "../src/extension/markdownlint-service";
import { renderDiagram } from "../src/renderers/diagram-renderer";
import { installDiagramPreviewPlugin } from "../src/renderers/markdown-it-plugin";
import {
  fireConfigurationChange,
  fireOpen,
  openListenerCount,
  setDiagnosticsMode,
  setDocuments
} from "./lazy-runtime-vscode-mock.test";

test("keeps Markdownlint lazy without a Markdown document", () => {
  setDocuments([]);
  let loads = 0;
  const host = new LazyMarkdownlintHost(() => {
    loads += 1;
    return {} as MarkdownlintService;
  });

  fireConfigurationChange(() => true);
  assert.equal(loads, 0);
  host.dispose();
  assert.equal(openListenerCount(), 0);
});

test("loads Markdownlint once on a Markdown event and disposes it", () => {
  setDocuments([]);
  let loads = 0;
  let disposals = 0;
  const service = {
    dispose: () => {
      disposals += 1;
    }
  } as unknown as MarkdownlintService;
  const host = new LazyMarkdownlintHost(() => {
    loads += 1;
    return service;
  });

  fireOpen({ languageId: "plaintext" });
  assert.equal(loads, 0);
  assert.equal(openListenerCount(), 1);
  fireOpen({ languageId: "markdown" });
  assert.equal(openListenerCount(), 0);
  assert.equal(loads, 1);
  assert.equal(host.getService(), service);
  assert.equal(loads, 1);

  fireConfigurationChange(section => section === "mde.markdownlint");
  assert.equal(loads, 1);
  host.dispose();
  assert.equal(disposals, 1);
});

test("schedules lint for Markdown that is already open when the host loads", async () => {
  const openDocument = {
    languageId: "markdown",
    uri: { toString: () => "file:///open.md" }
  };
  setDocuments([openDocument]);
  const scheduledDelays: Array<number | undefined> = [];
  const originalSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = ((
    _callback: (...arguments_: unknown[]) => void,
    delay?: number
  ) => {
    scheduledDelays.push(delay);
    return 1;
  }) as unknown as typeof setTimeout;
  let loads = 0;
  const host = new LazyMarkdownlintHost(() => {
    loads += 1;
    return new MarkdownlintService();
  });
  try {
    await new Promise<void>(resolve => queueMicrotask(resolve));
    assert.equal(loads, 1);
    assert.deepEqual(scheduledDelays, [300]);
  } finally {
    host.dispose();
    globalThis.setTimeout = originalSetTimeout;
  }
});

test("disabling automatic lint cancels an already scheduled document check", t => {
  const doc = { languageId: "markdown", uri: { toString: () => "file:///pending.md" } };
  setDocuments([doc]);
  const scheduled = t.mock.method(globalThis, "setTimeout");
  const cleared = t.mock.method(globalThis, "clearTimeout");
  const service = new MarkdownlintService();
  try {
    const timer = scheduled.mock.calls.at(-1)?.result;
    assert.ok(timer);
    setDiagnosticsMode("never");
    assert.ok(cleared.mock.calls.some(call => call.arguments[0] === timer));
  } finally {
    service.dispose();
    setDocuments([]);
    setDiagnosticsMode("auto");
  }
});

test("loads the diagram renderer only when a diagram fence is rendered", () => {
  let loads = 0;
  const eager = new MarkdownIt();
  const lazy = new MarkdownIt();
  installDiagramPreviewPlugin(eager);
  installLazyDiagramPreviewPlugin(lazy, () => {
    loads += 1;
    return { renderDiagram };
  });

  const cases = [
    "ordinary paragraph",
    "```javascript\nconst value = 'kept';\n```",
    "A footnote[^one].\n\n[^one]: Footnote body & symbols.",
    "```mermaid\nflowchart LR\nA-->B\n```",
    "```wavedrom\n{signal:[{name:'clk',wave:'p...'}]}\n```",
    "```mermaid\nflowchart LR\nA-->B\n<img src=x onerror=alert(1)>\n```",
    "```wavedrom\n{ signal: [ {name: '<script>', wave: '0'} ] }\n```"
  ];
  for (const [index, source] of cases.entries()) {
    const expected = eager.render(source);
    const actual = lazy.render(source);
    assert.equal(actual, expected, `case ${index + 1}`);
    assert.doesNotMatch(actual, /<script>|<img src=x/i);
    if (index < 3) {
      assert.equal(loads, 0);
    }
  }
  assert.equal(loads, 4);
});
