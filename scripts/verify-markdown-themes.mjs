import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  MARKDOWN_THEMES,
  parseCustomTheme,
  previewThemeSelection
} = require("../out/verify/markdown-themes.cjs");
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const outputDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "theme-preview"
);
const previewScript = await readFile(
  path.join(projectDirectory, "out", "preview.js")
);
const themeCss = await readFile(
  path.join(projectDirectory, "media", "preview-theme.css")
);
const chrome = await findChrome();
const profileDirectory = await mkdtemp(
  path.join(os.tmpdir(), "mde-theme-preview-")
);
let chromeProcess;
let socket;
let request;

const overrideFixture = {
  light: { accent: "#0a0b0c", heading: "#111213" },
  dark: { accent: "#f0e0d0", heading: "#d0c0b0" }
};
const customTheme = parseCustomTheme({
  name: "Chrome custom",
  light: {
    ...MARKDOWN_THEMES.drake.light,
    accent: "#123456",
    heading: "#234567"
  },
  dark: {
    ...MARKDOWN_THEMES.drake.dark,
    accent: "#654321",
    heading: "#765432"
  }
});
const pages = [
  ...Object.keys(MARKDOWN_THEMES).flatMap(name =>
    ["light", "dark"].map(scheme => ({ name, scheme }))
  ),
  ...["light", "dark"].map(scheme => ({ name: "auto", scheme })),
  ...["light", "dark"].map(scheme => ({ name: "custom", scheme })),
  ...["light", "dark"].map(scheme => ({
    name: "drake",
    scheme,
    override: true
  }))
];

const server = createServer((incoming, response) => {
  const url = new URL(incoming.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/out/preview.js") {
    response.writeHead(200, { "content-type": "text/javascript" });
    response.end(previewScript);
    return;
  }
  if (url.pathname === "/media/preview-theme.css") {
    response.writeHead(200, { "content-type": "text/css" });
    response.end(themeCss);
    return;
  }
  const [, , name = "auto", scheme = "light"] =
    url.pathname.split("/");
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(renderPage(
    name,
    scheme,
    url.searchParams.has("override")
  ));
});

try {
  await mkdir(outputDirectory, { recursive: true });
  await listen(server);
  chromeProcess = spawn(
    chrome,
    [
      "--headless=new",
      "--no-first-run",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-crash-reporter",
      "--disable-background-networking",
      "--disable-component-update",
      "--remote-debugging-port=0",
      `--user-data-dir=${profileDirectory}`
    ],
    { stdio: "ignore" }
  );
  const port = await waitForDevToolsPort(profileDirectory);
  const results = [];
  for (const page of pages) {
    const target = await fetch(
      `http://127.0.0.1:${port}/json/new?${encodeURIComponent(
        `${origin(server)}/theme/${page.name}/${page.scheme}${
          page.override ? "?override=1" : ""
        }`
      )}`,
      { method: "PUT" }
    ).then(response => response.json());
    socket = await connectWebSocket(target.webSocketDebuggerUrl);
    request = createCdpRequest(socket);
    await request("Runtime.enable");
    await request("Page.enable");
    try {
      await request("Browser.grantPermissions", {
        origin: origin(server),
        permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"]
      });
    } catch {
      // Clipboard permission is best-effort in headless Chrome.
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    const evaluation = await request("Runtime.evaluate", {
      expression: `(async () => {
        const style = selector =>
          selector === "body"
            ? getComputedStyle(document.body)
            : getComputedStyle(document.querySelector(selector));
        const copyButton = document.querySelector(".mde-copy-code");
        const copyBefore = copyButton?.textContent ?? null;
        copyButton?.click();
        await new Promise(resolve => setTimeout(resolve, 80));
        let clipboardText = null;
        try {
          clipboardText = await navigator.clipboard.readText();
        } catch (error) {
          clipboardText = String(error);
        }
        return {
          theme: document.body.dataset.mdeTheme ?? null,
          scheme: document.body.dataset.mdeThemeScheme ?? null,
          background: style("body").backgroundColor,
          foreground: style("body").color,
          heading: style(".markdown-body h1").color,
          link: style(".markdown-body a").color,
          codeBackground: style(".markdown-body pre").backgroundColor,
          codeForeground: style(".markdown-body pre").color,
          diagramBackground: style(".mde-diagram").backgroundColor,
          copyButton: Boolean(copyButton),
          copyLabel: copyBefore,
          copyAfter: copyButton?.textContent ?? null,
          copyText: clipboardText
        };
      })()`,
      awaitPromise: true,
      returnByValue: true
    });
    const computed = evaluation.result.value;
    assertPage(page, computed);
    const screenshot = await request("Page.captureScreenshot", {
      format: "png"
    });
    const screenshotName = page.override
      ? `${page.name}-${page.scheme}-override.png`
      : `${page.name}-${page.scheme}.png`;
    await writeFile(
      path.join(outputDirectory, screenshotName),
      Buffer.from(screenshot.data, "base64")
    );
    results.push({ page, computed });
    socket.close();
    socket = undefined;
  }
  await writeFile(
    path.join(outputDirectory, "theme-computed.json"),
    `${JSON.stringify({
      generatedAt: new Date().toISOString(),
      chrome,
      pages: results
    }, null, 2)}\n`
  );
  console.log(JSON.stringify({
    outputDirectory,
    pages: results.length,
    themes: results.map(result => ({
      theme: result.page.name,
      scheme: result.page.scheme,
      background: result.computed.background,
      heading: result.computed.heading,
      diagram: result.computed.diagramBackground
    }))
  }, null, 2));
} finally {
  socket?.close();
  await new Promise(resolve => server.close(resolve));
  chromeProcess?.kill("SIGTERM");
  await delay(300);
  await removeDirectory(profileDirectory);
}

function renderPage(name, scheme, override = false) {
  const selection = name === "custom"
    ? previewThemeSelection("custom", {}, customTheme)
    : previewThemeSelection(
      name,
      override ? overrideFixture : {}
    );
  const marker = selectionMarker(selection);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  :root { color-scheme: ${scheme}; }
  body {
    --vscode-editor-background: ${scheme === "dark" ? "#1e1e1e" : "#ffffff"};
    --vscode-editor-foreground: ${scheme === "dark" ? "#d4d4d4" : "#1f2328"};
    --vscode-editorWidget-border: ${scheme === "dark" ? "#454545" : "#d0d7de"};
    --vscode-textCodeBlock-background: ${scheme === "dark" ? "#2d2d30" : "#f1f3f5"};
    --vscode-textLink-foreground: ${scheme === "dark" ? "#4daafc" : "#0969da"};
    margin: 0;
    padding: 24px;
    background: var(--vscode-editor-background);
    color: var(--vscode-editor-foreground);
    font: 16px/1.6 sans-serif;
  }
  .markdown-body h1 { color: var(--vscode-editor-foreground); border-bottom: 1px solid var(--vscode-editorWidget-border); }
  .markdown-body a { color: var(--vscode-textLink-foreground); }
  .markdown-body pre { background: var(--vscode-textCodeBlock-background); color: var(--vscode-editor-foreground); padding: 8px; }
  .markdown-body code { background: var(--vscode-textCodeBlock-background); }
  .markdown-body blockquote { border-left: 4px solid var(--vscode-editorWidget-border); padding-left: 12px; }
  .markdown-body table { border-collapse: collapse; }
  .markdown-body th, .markdown-body td { border: 1px solid var(--vscode-editorWidget-border); padding: 4px 8px; }
  .mde-diagram { padding: 12px; border: 1px solid var(--vscode-editorWidget-border); }
</style>
<link rel="stylesheet" href="/media/preview-theme.css">
</head>
<body class="vscode-body vscode-${scheme}">
${marker}
<div class="markdown-body">
  <h1>Theme heading</h1>
  <p>Body text with a <a href="https://example.com">link</a> and <code>inline code</code>.</p>
  <pre><code><span>const value = 1;</span></code></pre>
  <blockquote>Quoted text.</blockquote>
  <table><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody><tr><td>row</td><td>1</td></tr></tbody></table>
  <div class="mde-diagram"><div class="mde-diagram__canvas">diagram</div></div>
</div>
<script src="/out/preview.js"></script>
</body>
</html>`;
}

function selectionMarker(selection) {
  const attributes = [
    "hidden",
    'class="mde-theme-marker"',
    `data-mde-theme="${selection.name}"`
  ];
  if (selection.light) {
    attributes.push(
      `data-mde-theme-light="${escapeAttribute(JSON.stringify(selection.light))}"`
    );
  }
  if (selection.dark) {
    attributes.push(
      `data-mde-theme-dark="${escapeAttribute(JSON.stringify(selection.dark))}"`
    );
  }
  return `<span ${attributes.join(" ")}></span>`;
}

function assertPage(page, computed) {
  if (!computed.copyButton || computed.copyLabel !== "Copy") {
    throw new Error(
      `${page.name}/${page.scheme}: copy button missing (${JSON.stringify(computed)})`
    );
  }
  if (
    computed.copyText !== "const value = 1;" ||
    computed.copyAfter !== "Copied"
  ) {
    throw new Error(
      `${page.name}/${page.scheme}: copy failed (${JSON.stringify(computed)})`
    );
  }
  if (page.name === "auto") {
    if (computed.theme !== null) {
      throw new Error(`${page.name}/${page.scheme}: auto applied a theme`);
    }
    const expected = page.scheme === "dark" ? "rgb(30, 30, 30)" : "rgb(255, 255, 255)";
    if (computed.background !== expected) {
      throw new Error(
        `${page.name}/${page.scheme}: auto background ${computed.background}`
      );
    }
    return;
  }
  const palette = page.name === "custom"
    ? customTheme[page.scheme]
    : page.override
      ? previewThemeSelection(page.name, overrideFixture)[page.scheme]
      : MARKDOWN_THEMES[page.name][page.scheme];
  if (computed.theme !== page.name || computed.scheme !== palette.colorScheme) {
    throw new Error(
      `${page.name}/${page.scheme}: theme=${computed.theme} scheme=${computed.scheme}`
    );
  }
  const checks = {
    background: color(palette.background),
    foreground: color(palette.foreground),
    heading: color(palette.heading),
    link: color(palette.accent),
    codeBackground: color(palette.codeBackground),
    codeForeground: color(palette.codeForeground),
    diagramBackground: color(palette.diagramBackground)
  };
  for (const [name, expected] of Object.entries(checks)) {
    if (computed[name] !== expected) {
      throw new Error(
        `${page.name}/${page.scheme}: ${name}=${computed[name]} expected ${expected}`
      );
    }
  }
}

function color(hex) {
  return `rgb(${Number.parseInt(hex.slice(1, 3), 16)}, ${Number.parseInt(
    hex.slice(3, 5),
    16
  )}, ${Number.parseInt(hex.slice(5, 7), 16)})`;
}

function escapeAttribute(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next known location.
    }
  }
  throw new Error("Chrome was not found. Set CHROME_PATH.");
}

function listen(target) {
  return new Promise((resolve, reject) => {
    target.once("error", reject);
    target.listen(0, "127.0.0.1", resolve);
  });
}

function origin(target) {
  const address = target.address();
  if (!address || typeof address === "string") {
    throw new Error("Test server has no TCP address.");
  }
  return `http://127.0.0.1:${address.port}`;
}

async function waitForDevToolsPort(directory) {
  const portFile = path.join(directory, "DevToolsActivePort");
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const [port] = (await readFile(portFile, "utf8")).trim().split("\n");
      if (port) return Number(port);
    } catch {
      // Chrome creates the file asynchronously.
    }
    await delay(100);
  }
  throw new Error("Chrome did not expose a DevTools port.");
}

function connectWebSocket(url) {
  return new Promise((resolve, reject) => {
    const nextSocket = new WebSocket(url);
    nextSocket.addEventListener("open", () => resolve(nextSocket), {
      once: true
    });
    nextSocket.addEventListener("error", reject, { once: true });
  });
}

function createCdpRequest(webSocket) {
  let nextId = 0;
  const pending = new Map();
  webSocket.addEventListener("message", event => {
    const message = JSON.parse(String(event.data));
    if (typeof message.id === "number") {
      const handler = pending.get(message.id);
      if (handler) {
        pending.delete(message.id);
        handler(message);
      }
    }
  });
  return (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, message => {
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    });
    webSocket.send(JSON.stringify({ id, method, params }));
  });
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function removeDirectory(directory) {
  try {
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    console.warn(`Could not remove temporary profile: ${directory}`);
  }
}
