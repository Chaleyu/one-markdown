import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const manifest = JSON.parse(
  await readFile(path.join(projectDirectory, "package.json"), "utf8")
);
const expected = new Map([
  ["mde.actions", "$(list-selection)"],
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
const commands = manifest.contributes.commands;
const actual = new Map(commands.map(command => [command.command, command.icon]));
for (const [id, icon] of expected) {
  if (actual.get(id) !== icon) {
    throw new Error(`${id} must use ${icon}; found ${String(actual.get(id))}`);
  }
}
const title = manifest.contributes.menus["editor/title"];
const visualTitleOrder = title
  .filter(item => item.group.startsWith("navigation@"))
  .sort((left, right) => left.group.localeCompare(right.group))
  .map(item => item.command);
if (visualTitleOrder.join(",") !== "mde.actions,mde.exportPdf") {
  throw new Error("Unexpected primary editor actions: " + visualTitleOrder);
}
const overflow = title.filter(item => item.group.startsWith("oneMarkdown@"))
  .map(item => item.command).sort();
if (overflow.join(",") !== "mde.exportDiagramSvg,mde.fixMarkdownlintSafe,mde.formatTable,mde.toc.createOrUpdate") {
  throw new Error("Unexpected editor overflow actions: " + overflow);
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
  overflow,
  icons: Object.fromEntries(expected),
  codiconCss,
  codiconValidated
}, null, 2));
