"use strict";

const vscode = require("vscode");

function activate() {
  if (process.env.ONE_MARKDOWN_COMPAT_READY_PATH) {
    require("node:fs").writeFileSync(
      process.env.ONE_MARKDOWN_COMPAT_READY_PATH,
      `${JSON.stringify({
        extensionHostPid: process.pid,
        vscodeVersion: vscode.version,
        readyAt: new Date().toISOString()
      })}\n`
    );
  }
  return {
    scenario: process.env.ONE_MARKDOWN_COMPAT_SCENARIO ?? "unset",
    vscodeVersion: vscode.version
  };
}

function deactivate() {}

module.exports = { activate, deactivate };
