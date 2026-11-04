"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const vscode = require("vscode");

async function runAuditRegressions(workspacePath) {
  const results = {};
  const open = async (name, source) => {
    const uri = vscode.Uri.file(path.join(workspacePath, name));
    await vscode.workspace.fs.writeFile(uri, Buffer.from(source));
    const document = await vscode.workspace.openTextDocument(uri);
    return vscode.window.showTextDocument(document, { preview: false });
  };
  const runToc = async (name, source) => {
    const editor = await open(name, source);
    await vscode.commands.executeCommand("mde.toc.createOrUpdate", editor.document.uri);
    return editor;
  };
  const example = "```md\n<!-- mde:toc -->\nEXAMPLE MUST STAY\n<!-- /mde:toc -->\n```";
  const literal = await runToc("audit-toc-literal.md", "# Title\n\n" + example + "\n\n## Next\n");
  assert.ok(literal.document.getText().includes(example), "TOC must preserve a fenced example byte for byte");
  assert.match(literal.document.getText(), /- \[Title\]\(#title\)/);
  results.tocLiteralPreserved = true;
  const collisions = await runToc("audit-toc-anchors.md", "# A\n\n# A\n\n# A-1\n");
  const targets = [...collisions.document.getText().matchAll(/\]\(#([^)]*)\)/g)].map(match => match[1]);
  assert.deepEqual(targets, ["a", "a-1", "a-1-1"]);
  results.tocUniqueAnchors = true;
  const oldToc = "<!-- mde:toc -->\n- [Gone](#gone)\n<!-- /mde:toc -->\n\nBody remains.\n";
  const cleared = await runToc("audit-toc-empty.md", oldToc);
  assert.ok(!cleared.document.getText().includes("[Gone]"), "TOC command must remove obsolete links when all headings are gone");
  assert.ok(cleared.document.getText().includes("Body remains."));
  await vscode.commands.executeCommand("undo");
  assert.equal(cleared.document.getText(), oldToc);
  results.tocEmptyCleanupAndUndo = true;
  const footnote = await open("audit-footnote-end.md", "Text.");
  const end = footnote.document.positionAt(5);
  footnote.selection = new vscode.Selection(end, end);
  await vscode.commands.executeCommand("mde.footnote.insert", footnote.document.uri);
  assert.equal(footnote.document.getText().replace(/\r\n/g, "\n"), "Text.[^note]\n\n[^note]: \n");
  await vscode.commands.executeCommand("undo");
  assert.equal(footnote.document.getText(), "Text.");
  results.footnoteEndAndUndo = true;
  const rejected = await open("audit-rejected-bold.md", "first\n\nsecond");
  rejected.selection = new vscode.Selection(rejected.document.positionAt(0), rejected.document.positionAt(rejected.document.getText().length));
  const rejection = await vscode.commands.executeCommand("mde.editing.toggleBold");
  assert.equal(rejection.status, "rejected");
  assert.ok(rejection.message.length > 0);
  assert.equal(rejected.document.getText(), "first\n\nsecond");
  results.rejectionPreservesText = true;
  const other = await open("audit-other-target.md", "# Other\n");
  const target = await open("audit-explicit-target.markdown", "# Target\n\n## Child\n");
  await vscode.window.showTextDocument(other.document, { preview: false });
  await vscode.commands.executeCommand("mde.toc.createOrUpdate", target.document.uri);
  assert.equal(other.document.getText(), "# Other\n");
  assert.ok(target.document.getText().includes("[Child](#child)"));
  results.explicitTargetPreservesOtherDocument = true;
  return results;
}
module.exports = { runAuditRegressions };
