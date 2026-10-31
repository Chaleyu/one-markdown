"use strict";

const fs = require("node:fs");
const vscode = require("vscode");

function activate() {
  const readyPath = process.env.ONE_MARKDOWN_SOURCE_SYNC_READY;
  if (readyPath) {
    fs.writeFileSync(
      readyPath,
      `${JSON.stringify({
        extensionHostPid: process.pid,
        vscodeVersion: vscode.version,
        readyAt: new Date().toISOString()
      })}\n`
    );
  }
}

function deactivate() {}

module.exports = { activate, deactivate };
