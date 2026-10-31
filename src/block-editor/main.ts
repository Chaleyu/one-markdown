import { WebEditorClient } from "@vscode/web-editors";

import {
  escapeHtml,
  isDiagramLanguage,
  renderDiagram,
  type DiagramLanguage
} from "../renderers/diagram-renderer";
import {
  bindDiagramControls,
  resetDiagramZoom
} from "../webview/diagram-controls";

const diagramElement = requireElement<HTMLElement>("diagram");
const sourceElement = requireElement<HTMLElement>("source");
const statusElement = requireElement<HTMLElement>("status");
const shellElement = requireElement<HTMLElement>("diagram-shell");
const htmlElement = document.documentElement;
const language = htmlElement.dataset.diagramKind ?? "";
let latestSource = "";
statusElement.textContent = "Connecting to the Markdown Editor...";
window.addEventListener("error", event => {
  showFatalError(`Diagram renderer failed to start: ${event.message}`);
});
window.addEventListener("unhandledrejection", event => {
  showFatalError(`Diagram renderer failed: ${errorMessage(event.reason)}`);
});
bindDiagramControls(shellElement, () => render(latestSource));

if (!isDiagramLanguage(language)) {
  showFatalError("This diagram editor received an unsupported language.");
} else {
  void connect(language);
}

async function connect(kind: DiagramLanguage): Promise<void> {
  let client: Awaited<ReturnType<typeof WebEditorClient.connect>>;
  const timeout = window.setTimeout(() => {
    showFatalError(
      "Timed out connecting to the Markdown Editor. Check the Webview Developer Tools console."
    );
  }, 10_000);
  try {
    client = await WebEditorClient.connect({
      connection: "windowParent",
      contentType: "text"
    });
  } catch (error) {
    window.clearTimeout(timeout);
    showFatalError(`Could not connect to the Markdown editor: ${errorMessage(error)}`);
    return;
  }
  window.clearTimeout(timeout);
  htmlElement.dataset.bridge = "connected";

  latestSource = readSource(client.getContent());
  render(latestSource);

  client.onDidChangeContent(event => {
    const nextSource = readSource(event.content);
    if (nextSource !== latestSource) {
      resetDiagramZoom(shellElement);
    }
    latestSource = nextSource;
    render(latestSource);
  });

  client.onDidChangeReadOnly(event => {
    htmlElement.dataset.readonly = String(event.readOnly);
  });
  htmlElement.dataset.readonly = String(client.getReadOnly());

  const resizeObserver = new ResizeObserver(() => {
    client.reportSize(Math.ceil(document.documentElement.scrollHeight));
  });
  resizeObserver.observe(document.documentElement);

  window.addEventListener("beforeunload", () => {
    resizeObserver.disconnect();
    client.dispose();
  }, { once: true });
}

function render(source: string): void {
  if (!isDiagramLanguage(language)) {
    return;
  }

  sourceElement.innerHTML = escapeHtml(source);
  const result = renderDiagram(language, source, {
    idPrefix: `editor-${language}`,
    ordinal: 1
  });

  if (result.ok) {
    diagramElement.innerHTML = result.svg;
    diagramElement.hidden = false;
    statusElement.hidden = true;
    statusElement.className = "status";
    statusElement.textContent = "";
    return;
  }

  diagramElement.replaceChildren();
  diagramElement.hidden = true;
  statusElement.hidden = false;
  statusElement.className = "status status--error";
  statusElement.textContent = result.message;
}

function readSource(content: unknown): string {
  return typeof content === "string" ? content : "";
}

function showFatalError(message: string): void {
  diagramElement.hidden = true;
  statusElement.hidden = false;
  statusElement.className = "status status--error";
  statusElement.textContent = message;
}

function errorMessage(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

function requireElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing required element #${id}`);
  }
  return element as T;
}
