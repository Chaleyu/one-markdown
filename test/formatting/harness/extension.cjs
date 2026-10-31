"use strict";

const fs = require("node:fs");
const vscode = require("vscode");

function activate() {
  const readyPath = process.env.ONE_MARKDOWN_FORMATTING_READY_PATH;
  if (readyPath) {
    fs.writeFileSync(readyPath, JSON.stringify({
      extensionHostPid: process.pid,
      vscodeVersion: vscode.version,
      readyAt: new Date().toISOString()
    }, null, 2));
  }
}

function deactivate() {}

module.exports = { activate, deactivate };
