import { parentPort } from "node:worker_threads";

import { markdownToPdf } from "../export/pdf-exporter";
import type {
  ExportImageRequest,
  ExportImageResource
} from "../export/types";
import { createTypstRuntime, type TypstRuntime } from "./runtime";
import {
  deserializeWorkerError,
  serializeWorkerError,
  type HostResourceResponse,
  type HostToWorkerMessage,
  type WorkerExportRequest,
  type WorkerResourceRequest
} from "./worker-protocol";

if (!parentPort) {
  throw new Error("The PDF worker must run in a worker thread.");
}

const port = parentPort;
const pendingResources = new Map<
  number,
  (response: HostResourceResponse) => void
>();
let nextResourceId = 1;
let runtime: TypstRuntime | undefined;
let queue = Promise.resolve();

port.on("message", (message: HostToWorkerMessage) => {
  if (message.type === "resource-response") {
    const resolve = pendingResources.get(message.id);
    pendingResources.delete(message.id);
    resolve?.(message);
    return;
  }
  if (message.type === "export") {
    queue = queue.then(() => compile(message)).catch(() => undefined);
  }
});

async function compile(request: WorkerExportRequest): Promise<void> {
  try {
    const result = await markdownToPdf({
      source: {
        markdown: request.source.markdown,
        documentUri: request.source.documentUri,
        documentVersion: request.source.documentVersion
      },
      chapters: request.chapters,
      resources: {
        readImage: image => readImage(image)
      },
      typst: getRuntime(),
      paper: request.paper,
      mathMacros: request.mathMacros
    });
    const pdf = new Uint8Array(result.pdf);
    const assets = request.pdfOnly ? [] : result.assets.map(asset => ({
      ...asset,
      data: new Uint8Array(asset.data)
    }));
    port.postMessage({
      type: "export-result",
      id: request.id,
      ok: true,
      result: {
        ...result,
        typstSource: request.pdfOnly ? "" : result.typstSource,
        assets,
        pdf
      }
    }, [
      pdf.buffer,
      ...assets.map(asset => asset.data.buffer)
    ]);
  } catch (error) {
    port.postMessage({
      type: "export-result",
      id: request.id,
      ok: false,
      error: serializeWorkerError(error)
    });
  }
}

function getRuntime(): TypstRuntime {
  runtime ??= createTypstRuntime({
    readAsset: path => readAsset(path),
    onStateChange: state => {
      port.postMessage({
        type: "state",
        state
      });
    }
  });
  return runtime;
}

async function readAsset(path: string): Promise<Uint8Array> {
  const response = await requestResource({
    type: "resource-request",
    id: 0,
    method: "readAsset",
    path
  });
  if (!response.ok) {
    throw deserializeWorkerError(response.error);
  }
  return response.data;
}

async function readImage(
  request: ExportImageRequest
): Promise<ExportImageResource> {
  const response = await requestResource({
    type: "resource-request",
    id: 0,
    method: "readImage",
    request
  });
  if (!response.ok) {
    throw deserializeWorkerError(response.error);
  }
  return {
    data: response.data,
    mediaType: response.mediaType ?? "application/octet-stream",
    displayName: response.displayName ?? request.target
  };
}

function requestResource(
  request: WorkerResourceRequest
): Promise<HostResourceResponse> {
  const id = nextResourceId;
  nextResourceId += 1;
  return new Promise(resolve => {
    pendingResources.set(id, resolve);
    port.postMessage({
      ...request,
      id
    });
  });
}
