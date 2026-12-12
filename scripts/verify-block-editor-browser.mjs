import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const chrome = process.env.CHROME_PATH ??
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const wavedromHtml = await readFile(
  path.join(projectDirectory, "media", "block-editor", "wavedrom.html"),
  "utf8"
);
const editorScript = await readFile(
  path.join(projectDirectory, "out", "block-editor.js")
);
const editorStyle = await readFile(
  path.join(projectDirectory, "media", "block-editor", "block-editor.css")
);
const waveThemeStyle = await readFile(
  path.join(projectDirectory, "media", "wavedrom-theme.css")
);
const chromeProfile = await mkdtemp(path.join(os.tmpdir(), "mde-chrome-"));
let chromeProcess;
let socket;
let request;

const resourceServer = createServer((request, response) => {
  if (request.url === "/media/block-editor/block-editor.css") {
    response.writeHead(200, { "content-type": "text/css" });
    response.end(editorStyle);
    return;
  }
  if (request.url === "/media/wavedrom-theme.css") {
    response.writeHead(200, { "content-type": "text/css" });
    response.end(waveThemeStyle);
    return;
  }
  if (request.url === "/out/block-editor.js") {
    response.writeHead(200, { "content-type": "text/javascript" });
    response.end(editorScript);
    return;
  }
  response.writeHead(404);
  response.end();
});
const pageServer = createServer((incoming, response) => {
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(renderHostPage());
});

try {
  await listen(resourceServer);
  await listen(pageServer);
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
      `--user-data-dir=${chromeProfile}`
    ],
    { stdio: "ignore" }
  );

  const port = await waitForDevToolsPort(chromeProfile);
  const target = await fetch(
    `http://127.0.0.1:${port}/json/new?${encodeURIComponent(`${origin(pageServer)}/wavedrom`)}`,
    { method: "PUT" }
  ).then(response => response.json());
  socket = await connectWebSocket(target.webSocketDebuggerUrl);
  request = createCdpRequest(socket);
  await request("Runtime.enable");
  await new Promise(resolve => setTimeout(resolve, 1_000));
  const evaluation = await request("Runtime.evaluate", {
    expression: `(() => {
      document.querySelector('[data-mde-action="zoom-in"]')?.click();
      return {
        bootstrap: document.documentElement.dataset.hostBootstrap,
        status: document.getElementById("status")?.textContent,
        script: document.querySelector('script[src*="block-editor.js"]')?.src,
        bodyPadding: getComputedStyle(document.body).paddingTop,
        waveBackground: getComputedStyle(document.documentElement).getPropertyValue("--mde-wavedrom-background").trim(),
        zoom: document.getElementById("diagram-shell")?.dataset.mdeZoom,
        zoomValue: document.querySelector(".mde-zoom-value")?.textContent
      };
    })()`,
    returnByValue: true
  });
  const value = evaluation.result.value;

  if (value?.bootstrap !== "ok") {
    throw new Error("wavedrom: the inline bootstrap was blocked.");
  }
  if (
    value?.status !== "Connecting to the Markdown Editor..." &&
    !String(value?.status).startsWith(
      "Could not connect to the Markdown Editor:"
    ) &&
    !String(value?.status).startsWith(
      "Could not connect to the Markdown editor:"
    )
  ) {
    throw new Error(`wavedrom: editor script did not start: ${value?.status}`);
  }
  if (value?.bodyPadding !== "10px") {
    throw new Error("wavedrom: stylesheet did not load.");
  }
  if (!value?.waveBackground) {
    throw new Error("wavedrom: shared theme stylesheet did not load.");
  }
  if (value?.zoom !== "1.2" || value?.zoomValue !== "120%") {
    throw new Error("wavedrom: zoom controls did not update.");
  }
  if (!String(value?.script).startsWith(origin(resourceServer))) {
    throw new Error("wavedrom: unexpected script URL.");
  }
  socket.close();
  socket = undefined;
  request = undefined;
  console.log("browser host bootstrap and WaveDrom editor script passed");
} finally {
  if (request && socket?.readyState === WebSocket.OPEN) {
    await request("Browser.close").catch(() => undefined);
  }
  socket?.close();
  chromeProcess?.kill();
  await new Promise(resolve => setTimeout(resolve, 500));
  resourceServer.close();
  pageServer.close();
  await removeProfile(chromeProfile);
}

function renderHostPage() {
  const resourceOrigin = origin(resourceServer);
  return wavedromHtml
    .replaceAll(
      "https://*.vscode-resource.vscode-cdn.net",
      resourceOrigin
    )
    .replace(
      "<head>",
      `<head>\n  <base href="${resourceOrigin}/media/block-editor/">\n  <script>document.documentElement.dataset.hostBootstrap = "ok";</script>`
    );
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
}

function origin(server) {
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Test server has no TCP address.");
  }
  return `http://127.0.0.1:${address.port}`;
}

async function waitForDevToolsPort(profile) {
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const [port] = (await readFile(portFile, "utf8")).trim().split("\n");
      if (port) {
        return Number(port);
      }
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
    nextSocket.addEventListener("open", () => resolve(nextSocket), { once: true });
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
      if (message.error) {
        reject(new Error(message.error.message));
      } else {
        resolve(message.result);
      }
    });
    webSocket.send(JSON.stringify({ id, method, params }));
  });
}

async function removeProfile(profile) {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      await rm(profile, {
        recursive: true,
        force: true,
        maxRetries: 3,
        retryDelay: 100
      });
      return;
    } catch (error) {
      if (attempt === 9) {
        console.warn(`Could not remove temporary Chrome profile: ${profile}`);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
}
