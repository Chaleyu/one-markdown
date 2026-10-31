import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { renderDiagram } = require("../out/verify/diagram-renderer.cjs");
const chrome = process.env.CHROME_PATH ??
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const outputDirectory = path.join(projectDirectory, "out", "visual");
const source = `{ signal: [
  { name: 'clk', wave: 'p.......' },
  { name: 'data', wave: 'x.345.x.', data: ['A', 'B', 'C'] },
  { name: 'valid', wave: '0.1...0.' }
] }`;
const registerSource = `{ reg: [
  { bits: 8, name: 'DATA' },
  { bits: 4, name: 'CTRL' },
  { bits: 4, name: 0 }
], config: { bits: 16 } }`;
const profiles = {
  dark: {
    background: "#1e1e1e",
    foreground: "#cccccc",
    line: "#f0f0f0",
    muted: "#9d9d9d",
    grid: "#888888",
    accent: "#3794ff",
    surface: "#2d2d30",
    "gap-background": "#1e1e1ed1",
    "bus-text": "#111827",
    font: "sans-serif"
  },
  light: {
    background: "#ffffff",
    foreground: "#1f2328",
    line: "#1f2328",
    muted: "#59636e",
    grid: "#888888",
    accent: "#0969da",
    surface: "#f6f8fa",
    "gap-background": "#ffffffd1",
    "bus-text": "#111827",
    font: "sans-serif"
  },
  highContrast: {
    background: "#000000",
    foreground: "#ffffff",
    line: "#ffffff",
    muted: "#ffffff",
    grid: "#ffffff",
    accent: "#00ffff",
    surface: "#000000",
    "gap-background": "#000000d1",
    "bus-text": "#111827",
    font: "sans-serif"
  }
};
const renderResults = Object.fromEntries(
  Object.entries({ signal: source, reg: registerSource }).map(
    ([kind, diagramSource]) => {
      const result = renderDiagram("wavedrom", diagramSource, {
        idPrefix: `pixel-${kind}`,
        ordinal: kind === "reg" ? 2 : 1
      });
      if (!result.ok) {
        throw new Error(result.message);
      }
      return [kind, result];
    }
  )
);

await mkdir(outputDirectory, { recursive: true });
const profileDirectory = await mkdtemp(
  path.join(os.tmpdir(), "mde-wave-pixels-")
);
let chromeProcess;
let socket;
let request;

const server = createServer((incoming, response) => {
  const kind = incoming.url?.includes("reg") ? "reg" : "signal";
  const theme = incoming.url?.includes("highContrast")
    ? "highContrast"
    : incoming.url?.includes("light") ? "light" : "dark";
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(renderPage(kind, theme));
});

try {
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

  for (const kind of ["signal", "reg"]) {
    for (const theme of ["dark", "light", "highContrast"]) {
      const target = await fetch(
        `http://127.0.0.1:${port}/json/new?${encodeURIComponent(`${origin(server)}/${kind}/${theme}`)}`,
        { method: "PUT" }
      ).then(response => response.json());
      socket = await connectWebSocket(target.webSocketDebuggerUrl);
      request = createCdpRequest(socket);
      await request("Runtime.enable");
      await request("Page.enable");
      await new Promise(resolve => setTimeout(resolve, 700));
      const evaluation = await request("Runtime.evaluate", {
        expression: pixelExpression(theme),
        awaitPromise: true,
        returnByValue: true
      });
      if (evaluation.exceptionDetails) {
        throw new Error(
          `${kind}/${theme}: browser pixel evaluation failed: ${
            evaluation.exceptionDetails.exception?.description ??
            evaluation.exceptionDetails.text
          }`
        );
      }
      const result = evaluation.result.value;
      assertPixels(kind, theme, result);
      const screenshot = await request("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true
      });
      await writeFile(
        path.join(
          outputDirectory,
          kind === "reg"
            ? `wavedrom-reg-${theme}.png`
            : `wavedrom-${theme}.png`
        ),
        Buffer.from(screenshot.data, "base64")
      );
      console.log(
        `${kind}/${theme}: background=${result.backgroundCount}, semantic=${result.semanticCount}, line=${result.lineCount}, black=${result.blackCount}`
      );
      socket.close();
      socket = undefined;
      request = undefined;
    }
  }
} finally {
  socket?.close();
  chromeProcess?.kill();
  server.close();
  await new Promise(resolve => setTimeout(resolve, 400));
  await removeDirectory(profileDirectory);
}

function renderPage(kind, theme) {
  const variables = profiles[theme];
  const style = Object.entries(variables)
    .map(([name, value]) => `--mde-wavedrom-${name}:${value}`)
    .join(";");
  const svg = renderResults[kind].svg.replace(
    "<svg ",
    `<svg style="${style};" `
  );
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
html,body { margin:0; background:${variables.background}; }
#label { color:${variables.foreground}; font:600 14px system-ui; padding:12px 16px 4px; }
#stage { width:400px; height:230px; padding:0 16px; box-sizing:border-box; }
svg { display:block; max-width:100%; height:auto; }
</style></head><body>
<div id="label">WaveDrom ${kind} / ${theme}</div><div id="stage">${svg}</div>
</body></html>`;
}

function pixelExpression(theme) {
  return `(async () => {
    const svg = document.querySelector("svg");
    const serialized = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([serialized], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(svg.viewBox.baseVal.width));
      canvas.height = Math.max(1, Math.round(svg.viewBox.baseVal.height));
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const target = {
        background: ${JSON.stringify(hexToRgb(profiles[theme].background))},
        line: ${JSON.stringify(hexToRgb(profiles[theme].line))}
      };
      const semantic = [
        [255, 255, 180],
        [255, 224, 185],
        [185, 224, 255],
        [204, 253, 254],
        [205, 253, 197],
        [240, 193, 251],
        [245, 194, 192]
      ];
      const near = (actual, expected, tolerance) =>
        actual.every((value, index) =>
          Math.abs(value - expected[index]) <= tolerance
        );
      let backgroundCount = 0;
      let lineCount = 0;
      let blackCount = 0;
      let semanticCount = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        const rgb = [pixels[index], pixels[index + 1], pixels[index + 2]];
        if (near(rgb, target.background, 2)) backgroundCount++;
        if (near(rgb, target.line, 8)) lineCount++;
        if (near(rgb, [0, 0, 0], 2)) blackCount++;
        if (semantic.some(color => near(rgb, color, 3))) semanticCount++;
      }
      return { backgroundCount, lineCount, blackCount, semanticCount };
    } finally {
      URL.revokeObjectURL(url);
    }
  })()`;
}

function assertPixels(kind, theme, result) {
  if (
    !result ||
    !["backgroundCount", "semanticCount", "lineCount", "blackCount"]
      .every(name => Number.isFinite(result[name]))
  ) {
    throw new Error(`${theme}: invalid pixel result`);
  }
  if (result.backgroundCount < 20000) {
    throw new Error(`${theme}: background did not fill the SVG`);
  }
  if (kind === "signal" && result.semanticCount < 200) {
    throw new Error(`${theme}: semantic bus fills are missing`);
  }
  if (result.lineCount < (kind === "reg" ? 40 : 80)) {
    throw new Error(`${kind}/${theme}: themed diagram lines are missing`);
  }
  if (theme !== "highContrast" && result.blackCount > 120) {
    throw new Error(`${kind}/${theme}: unexplained black glyph area remains`);
  }
}

function hexToRgb(hex) {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16)
  ];
}

function near(actual, expected, tolerance) {
  return actual.every((value, index) =>
    Math.abs(value - expected[index]) <= tolerance
  );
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
    await new Promise(resolve => setTimeout(resolve, 100));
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

async function removeDirectory(directory) {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      await rm(directory, {
        recursive: true,
        force: true,
        maxRetries: 3,
        retryDelay: 100
      });
      return;
    } catch {
      if (attempt === 9) {
        console.warn(`Could not remove temporary profile: ${directory}`);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
}
