const fs = require('node:fs');
const { isMainThread, parentPort, workerData } = require('node:worker_threads');

function install(logPath) {
  const restores = [];
  const block = api => (...args) => {
    fs.appendFileSync(logPath, JSON.stringify({ api, worker: !isMainThread, at: Date.now() }) + '\n');
    throw new Error(`Network disabled by large-document acceptance: ${api}`);
  };
  const replace = (object, key, api) => {
    const original = object[key];
    object[key] = block(api);
    restores.push(() => { object[key] = original; });
  };
  replace(globalThis, 'fetch', 'fetch');
  for (const name of ['http', 'https']) {
    const api = require(`node:${name}`);
    replace(api, 'request', `${name}.request`);
    replace(api, 'get', `${name}.get`);
  }
  const net = require('node:net');
  replace(net, 'connect', 'net.connect');
  replace(net, 'createConnection', 'net.createConnection');
  replace(require('node:tls'), 'connect', 'tls.connect');
  return () => restores.reverse().forEach(restore => restore());
}
module.exports = { install };
if (!isMainThread && workerData?.largeDocumentAudit) {
  install(workerData.networkLog);
  const Module = require('node:module');
  const path = require('node:path');
  const originalLoad = Module._load;
  const packagePrefix = path.resolve(workerData.packageRoot) + path.sep;
  Module._load = function(request, parent, isMain) {
    if (!Module.isBuiltin(request)) {
      const resolved = Module._resolveFilename(request, parent, isMain);
      if (typeof resolved === 'string' && !path.resolve(resolved).startsWith(packagePrefix)) {
        fs.appendFileSync(workerData.networkLog, JSON.stringify({ api: 'external-module', request, resolved }) + '\n');
        throw new Error('Packaged worker attempted to use an external module');
      }
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  const sample = () => {
    const { rss, heapUsed, external } = process.memoryUsage();
    parentPort.postMessage({ type: 'large-document-audit', rss, heapUsed, external, at: Date.now() });
  };
  sample();
  setInterval(sample, 250).unref();
}
