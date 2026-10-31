import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const manifest = JSON.parse(
  await readFile(path.join(projectDirectory, "package.json"), "utf8")
);
const expected = new Map([
  ["mde.formatTable", "$(table)"],
  ["mde.toc.createOrUpdate", "$(list-tree)"],
  ["mde.exportDiagramSvg", "$(file-media)"],
  ["mde.exportPdf", "$(file-pdf)"],
  ["mde.footnote.insert", "$(references)"],
  ["mde.fixMarkdownlintSafe", "$(lightbulb-autofix)"],
  ["mde.lintMarkdown", "$(checklist)"],
  ["mde.typst.convertSelection", "$(symbol-operator)"],
  ["mde.typst.pasteAsLatex", "$(copy)"]
]);
const titleCommands = [
  "mde.formatTable",
  "mde.toc.createOrUpdate",
  "mde.exportDiagramSvg",
  "mde.exportPdf",
  "mde.fixMarkdownlintSafe"
];
const commands = manifest.contributes.commands;
const actual = new Map(commands.map(command => [command.command, command.icon]));
for (const [id, icon] of expected) {
  if (actual.get(id) !== icon) {
    throw new Error(`${id} must use ${icon}; found ${String(actual.get(id))}`);
  }
}
const titleOrder = manifest.contributes.menus["editor/title"].map(
  item => item.command
);
if (JSON.stringify(titleOrder) !== JSON.stringify(titleCommands)) {
  throw new Error(
    `editor/title order changed: ${JSON.stringify(titleOrder)}`
  );
}
const visualTitleOrder = [...manifest.contributes.menus["editor/title"]]
  .sort((left, right) => left.group.localeCompare(right.group))
  .map(item => item.command);
if (JSON.stringify(visualTitleOrder) !== JSON.stringify([
  "mde.formatTable",
  "mde.fixMarkdownlintSafe",
  "mde.toc.createOrUpdate",
  "mde.exportDiagramSvg",
  "mde.exportPdf"
])) {
  throw new Error(
    `editor/title visual order changed: ${JSON.stringify(visualTitleOrder)}`
  );
}

const codiconCss = process.env.VSCODE_CODICON_CSS ??
  path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"),
    "resources", "app", "extensions", "simple-browser", "media", "codicon.css");
let codiconValidated = false;
try {
  await access(codiconCss);
  const css = await readFile(codiconCss, "utf8");
  for (const icon of expected.values()) {
    const id = /^\$\((.+)\)$/.exec(icon)?.[1];
    if (!id || !css.includes(`.codicon-${id}:before`)) {
      throw new Error(`Codicon ${icon} is not present in ${codiconCss}`);
    }
  }
  codiconValidated = true;
} catch (error) {
  if (error?.code !== "ENOENT") {
    throw error;
  }
}

console.log(JSON.stringify({
  commands: commands.length,
  titleCommands: visualTitleOrder,
  icons: Object.fromEntries(expected),
  codiconCss,
  codiconValidated
}, null, 2));
