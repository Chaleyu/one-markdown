"use strict";

const vscode = require("vscode");

function activate() {
  return {
    scenario: "link-workflow",
    vscodeVersion: vscode.version
  };
}

function deactivate() {}

module.exports = { activate, deactivate };
