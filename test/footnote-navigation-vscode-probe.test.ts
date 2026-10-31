import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import * as vscode from "vscode";

export async function run(): Promise<void> {
  const workspaceRoot = process.env.ONE_MARKDOWN_FOOTNOTE_WORKSPACE;
  const resultPath = process.env.ONE_MARKDOWN_FOOTNOTE_RESULT;
  if (!workspaceRoot || !resultPath) {
    throw new Error(
      "ONE_MARKDOWN_FOOTNOTE_WORKSPACE and ONE_MARKDOWN_FOOTNOTE_RESULT are required."
    );
  }

  await mkdir(workspaceRoot, { recursive: true });
  const source = [
    "---",
    "title: Footnote probe",
    "---",
    "",
    "# Heading",
    "",
    "A footnote.[^note] and [^note] again.",
    "",
    "[^note]: First definition.",
    "",
    "[^note]: Duplicate definition.",
    "",
    "[^unused]: Unused definition.",
    "",
    "A normal reference link [text][ref].",
    "",
    "[ref]: https://example.com",
    "",
    "Inline code `[^note]` and fence:",
    "",
    "```md",
    "[^note]: literal fence definition",
    "```",
    ""
  ].join("\n");
  const documentPath = path.join(workspaceRoot, "footnote-probe.md");
  await writeFile(documentPath, source, "utf8");
  const uri = vscode.Uri.file(documentPath);
  const document = await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(document, { preview: true });
  await delay(2_000);

  const referenceOffset = source.indexOf("[^note]");
  const definitionOffset = source.indexOf("[^note]:");
  const normalReferenceOffset = source.indexOf("[text][ref]");
  const normalDefinitionOffset = source.indexOf("[ref]:");
  const at = (offset: number) => document.positionAt(offset + 2);

  const [
    footnoteDefinitionFromReference,
    footnoteDefinitionFromDefinition,
    footnoteReferencesFromReference,
    footnoteReferencesFromDefinition,
    footnoteLinksFromReference,
    footnoteLinksFromDefinition,
    normalDefinition,
    normalReferences
  ] = await Promise.all([
    definitionsAt(uri, at(referenceOffset)),
    definitionsAt(uri, at(definitionOffset)),
    referencesAt(uri, at(referenceOffset)),
    referencesAt(uri, at(definitionOffset)),
    linksAt(uri, at(referenceOffset)),
    linksAt(uri, at(definitionOffset)),
    definitionsAt(uri, at(normalReferenceOffset)),
    referencesAt(uri, at(normalDefinitionOffset))
  ]);
  const diagnostics = vscode.languages.getDiagnostics(uri).map(diagnostic => ({
    source: diagnostic.source ?? "",
    code:
      typeof diagnostic.code === "object" && diagnostic.code !== null
        ? String(diagnostic.code.value)
        : String(diagnostic.code ?? ""),
    severity: diagnostic.severity,
    line: diagnostic.range.start.line + 1,
    message: diagnostic.message
  }));
  const setting = vscode.workspace
    .getConfiguration("markdown", uri)
    .inspect<boolean>("validate.enabled");
  const result = {
    schemaVersion: 1,
    vscodeVersion: vscode.version,
    source,
    setting,
    footnote: {
      definitionFromReference: footnoteDefinitionFromReference,
      definitionFromDefinition: footnoteDefinitionFromDefinition,
      referencesFromReference: footnoteReferencesFromReference,
      referencesFromDefinition: footnoteReferencesFromDefinition,
      linksFromReference: footnoteLinksFromReference,
      linksFromDefinition: footnoteLinksFromDefinition
    },
    ordinaryReference: {
      definitionFromReference: normalDefinition,
      referencesFromDefinition: normalReferences
    },
    diagnostics
  };
  await writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
}

async function definitionsAt(
  uri: vscode.Uri,
  position: vscode.Position
): Promise<ReadonlyArray<Record<string, unknown>>> {
  const value = await vscode.commands.executeCommand<unknown>(
    "vscode.executeDefinitionProvider",
    uri,
    position
  );
  return normalizeLocations(value);
}

async function referencesAt(
  uri: vscode.Uri,
  position: vscode.Position
): Promise<ReadonlyArray<Record<string, unknown>>> {
  const value = await vscode.commands.executeCommand<unknown>(
    "vscode.executeReferenceProvider",
    uri,
    position,
    { includeDeclaration: true }
  );
  return normalizeLocations(value);
}

async function linksAt(
  uri: vscode.Uri,
  position: vscode.Position
): Promise<ReadonlyArray<Record<string, unknown>>> {
  const value = await vscode.commands.executeCommand<unknown>(
    "vscode.executeLinkProvider",
    uri
  );
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is vscode.DocumentLink =>
      typeof item === "object" &&
      item !== null &&
      "range" in item &&
      item.range.contains(position)
    )
    .map(link => ({
      target: link.target?.toString() ?? "",
      line: link.range.start.line + 1,
      startCharacter: link.range.start.character + 1,
      endCharacter: link.range.end.character + 1,
      tooltip: link.tooltip ?? ""
    }));
}

function normalizeLocations(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(item => {
    if (
      typeof item === "object" &&
      item !== null &&
      "uri" in item &&
      "range" in item
    ) {
      const location = item as vscode.Location;
      return {
        uri: location.uri.toString(),
        line: location.range.start.line + 1,
        character: location.range.start.character + 1
      };
    }
    return {
      unsupported: String(item)
    };
  });
}

function delay(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
