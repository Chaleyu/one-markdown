"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

async function run() {
  const workspaceRoot = process.env.ONE_MARKDOWN_LINK_WORKSPACE;
  const resultPath = process.env.ONE_MARKDOWN_LINK_RESULT;
  if (!workspaceRoot || !resultPath) {
    throw new Error(
      "ONE_MARKDOWN_LINK_WORKSPACE and ONE_MARKDOWN_LINK_RESULT are required."
    );
  }

  const indexUri = vscode.Uri.file(path.join(workspaceRoot, "index.md"));
  const targetUri = vscode.Uri.file(path.join(workspaceRoot, "target.md"));
  const otherUri = vscode.Uri.file(path.join(workspaceRoot, "other.md"));
  const completionUri = vscode.Uri.file(
    path.join(workspaceRoot, "completion.md")
  );
  const indexDocument = await vscode.workspace.openTextDocument(indexUri);
  const targetDocument = await vscode.workspace.openTextDocument(targetUri);
  const otherDocument = await vscode.workspace.openTextDocument(otherUri);
  const completionDocument = await vscode.workspace.openTextDocument(
    completionUri
  );
  await vscode.window.showTextDocument(indexDocument);
  await delay(1_500);

  const indexSource = indexDocument.getText();
  const fileDefinition = await definitionAt(
    indexDocument,
    indexSource.indexOf("target.md") + 2
  );
  const fileLabelDefinition = await definitionAt(
    indexDocument,
    indexSource.indexOf("[File](target.md)") + "[File](".length
  );
  const sameAnchorDefinition = await definitionAt(
    indexDocument,
    indexSource.indexOf("#index") + 2
  );
  const crossAnchorDefinition = await definitionAt(
    indexDocument,
    indexSource.indexOf("target.md#target") + "target.md#".length + 2
  );
  const documentLinks = await linksFor(indexDocument.uri);

  const completionSource = completionDocument.getText();
  const completionProvider = await completionAt(
    completionDocument,
    completionSource.indexOf("[file](./t") + "[file](./t".length
  );
  const anchorCompletion = await completionAt(
    completionDocument,
    completionSource.indexOf("target.md#") + "target.md#".length
  );
  const sameAnchorCompletion = await completionAt(
    completionDocument,
    completionSource.indexOf("#ind") + "#ind".length
  );

  const targetSource = targetDocument.getText();
  const headingPosition = targetDocument.positionAt(
    targetSource.indexOf("Target") + 1
  );
  const headingReferences = await referencesAt(
    targetDocument,
    headingPosition
  );
  let headingRename = {
    supported: false,
    applied: false,
    error: ""
  };
  let renamedTarget = targetDocument.getText();
  let renamedIndex = indexDocument.getText();
  let renamedOther = otherDocument.getText();
  try {
    const edit = await vscode.commands.executeCommand(
      "vscode.executeDocumentRenameProvider",
      targetDocument.uri,
      headingPosition,
      "Renamed Target"
    );
    if (edit instanceof vscode.WorkspaceEdit) {
      headingRename.supported = true;
      headingRename.applied = await vscode.workspace.applyEdit(edit);
      await delay(300);
      renamedTarget = targetDocument.getText();
      renamedIndex = indexDocument.getText();
      renamedOther = otherDocument.getText();
    }
  } catch (error) {
    headingRename.error = error instanceof Error ? error.message : String(error);
  }

  const diagnostics = await waitForDiagnostics(indexDocument.uri, 10_000);
  const linkDiagnostics = diagnostics
    .filter(diagnostic => diagnostic.source === "")
    .map(diagnostic => ({
      code: String(diagnostic.code ?? ""),
      message: diagnostic.message,
      line: diagnostic.range.start.line + 1
    }));
  const diagnosticCodes = new Set(linkDiagnostics.map(item => item.code));
  const result = {
    schemaVersion: 1,
    vscodeVersion: vscode.version,
    workspaceTrusted: vscode.workspace.isTrusted,
    extensionVersion:
      vscode.extensions.getExtension("local-development.one-markdown")
        ?.packageJSON.version ?? null,
    validation: {
      enabled: vscode.workspace
        .getConfiguration("markdown", indexDocument.uri)
        .get("validate.enabled", null),
      referenceLinks: vscode.workspace
        .getConfiguration("markdown", indexDocument.uri)
        .get("validate.referenceLinks.enabled", null)
    },
    definition: {
      file: fileDefinition,
      fileLabel: fileLabelDefinition,
      sameAnchor: sameAnchorDefinition,
      crossAnchor: crossAnchorDefinition
    },
    documentLinks,
    completion: {
      file: summarizeCompletion(completionProvider),
      crossAnchor: summarizeCompletion(anchorCompletion),
      sameAnchor: summarizeCompletion(sameAnchorCompletion)
    },
    references: headingReferences,
    headingRename: {
      ...headingRename,
      target: renamedTarget,
      index: renamedIndex,
      other: renamedOther
    },
    diagnostics: {
      available:
        diagnosticCodes.has("link.no-such-file") ||
        diagnosticCodes.has("link.no-such-header-in-own-file") ||
        diagnosticCodes.has("link.no-such-header-in-file") ||
        diagnosticCodes.has("link.no-such-reference"),
      records: linkDiagnostics,
      missingFile: diagnosticCodes.has("link.no-such-file"),
      missingAnchor:
        diagnosticCodes.has("link.no-such-header-in-own-file") ||
        diagnosticCodes.has("link.no-such-header-in-file"),
      missingOrdinaryReference:
        diagnosticCodes.has("link.no-such-reference")
    }
  };
  result.requiredChecks = {
    trustedEmptyWindow: result.workspaceTrusted === true,
    fixedExtensionInstalled: result.extensionVersion === "0.0.2",
    sameAnchorDefinitionResolved:
      result.definition.sameAnchor.error === "" &&
      result.definition.sameAnchor.locations.some(location =>
        location.uri === indexDocument.uri.toString() &&
        location.line === 1
      ),
    crossAnchorDefinitionResolved:
      result.definition.crossAnchor.error === "" &&
      result.definition.crossAnchor.locations.some(location =>
        location.uri === targetDocument.uri.toString() &&
        location.line === 1
      ),
    relativeFileCompletion:
      result.completion.file.items.some(item =>
        item.label.includes("target")
      ),
    crossFileAnchorCompletion:
      result.completion.crossAnchor.items.some(item =>
        item.label === "#target"
      ),
    sameFileAnchorCompletion:
      result.completion.sameAnchor.items.some(item =>
        item.label === "#completion"
      ),
    headingReferences:
      result.references.error === "" &&
      result.references.locations.some(location =>
        location.uri === targetDocument.uri.toString() &&
        location.line === 1
      ) &&
      result.references.locations.some(location =>
        location.uri === indexDocument.uri.toString() &&
        location.line === 7
      ) &&
      result.references.locations.some(location =>
        location.uri === otherDocument.uri.toString() &&
        location.line === 3
      ),
    headingRenameUpdatedLinks:
      result.headingRename.applied === true &&
      renamedTarget.includes("# Renamed Target") &&
      renamedIndex.includes("target.md#renamed-target") &&
      renamedOther.includes("target.md#renamed-target")
  };
  result.optionalChecks = {
    ordinaryFileDefinitionAvailable:
      result.definition.file.error === "" &&
      result.definition.file.locations.length > 0,
    resolvedDocumentLinkTargetAvailable:
      documentLinkTargets(documentLinks).some(Boolean),
    missingDiagnosticsBaseline:
      result.diagnostics.missingFile &&
      result.diagnostics.missingAnchor &&
      result.diagnostics.missingOrdinaryReference
  };
  result.success = Object.values(result.requiredChecks).every(Boolean);
  fs.writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`);
}

async function definitionAt(document, offset) {
  try {
    const result = await vscode.commands.executeCommand(
      "vscode.executeDefinitionProvider",
      document.uri,
      document.positionAt(offset)
    );
    return {
      locations: normalizeLocations(result),
      error: ""
    };
  } catch (error) {
    return {
      locations: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function linksFor(uri) {
  try {
    const links = await vscode.commands.executeCommand(
      "vscode.executeLinkProvider",
      uri
    );
    return Array.isArray(links)
      ? links.map(link => ({
          target: link.target?.toString() ?? "",
          line: link.range.start.line + 1
        }))
      : [];
  } catch {
    return [];
  }
}

async function completionAt(document, offset) {
  try {
    const result = await vscode.commands.executeCommand(
      "vscode.executeCompletionItemProvider",
      document.uri,
      document.positionAt(offset)
    );
    return result ?? { items: [] };
  } catch (error) {
    return {
      items: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function referencesAt(document, position) {
  try {
    const result = await vscode.commands.executeCommand(
      "vscode.executeReferenceProvider",
      document.uri,
      position,
      { includeDeclaration: true }
    );
    return {
      locations: normalizeLocations(result),
      error: ""
    };
  } catch (error) {
    return {
      locations: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

function summarizeCompletion(value) {
  const items = Array.isArray(value?.items) ? value.items : [];
  return {
    count: items.length,
    items: items.slice(0, 20).map(item => ({
      label:
        typeof item.label === "string"
          ? item.label
          : String(item.label?.label ?? ""),
      insertText:
        typeof item.insertText === "string"
          ? item.insertText
          : item.insertText?.value ?? ""
    })),
    error: value?.error ?? ""
  };
}

function normalizeLocations(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap(item => {
    const uri = item?.targetUri ?? item?.uri;
    const range = item?.targetRange ?? item?.range;
    if (!uri || !range?.start) {
      return [];
    }
    return [{
      uri: uri.toString(),
      line: range.start.line + 1,
      character: range.start.character + 1
    }];
  });
}

function documentLinkTargets(links) {
  return links.map(link => link.target);
}

async function waitForDiagnostics(uri, timeoutMilliseconds) {
  const deadline = Date.now() + timeoutMilliseconds;
  let latest = [];
  while (Date.now() < deadline) {
    latest = vscode.languages.getDiagnostics(uri);
    if (latest.some(diagnostic => diagnostic.source === "")) {
      return latest;
    }
    await delay(100);
  }
  return latest;
}

function delay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

module.exports = { run };
