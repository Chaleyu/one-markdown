import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const outputDirectory = path.join(projectDirectory, "out");
const outputPrefix = `${outputDirectory}${path.sep}`;

if (!outputDirectory.startsWith(`${projectDirectory}${path.sep}`)) {
  throw new Error("Refusing to write outside the project directory");
}

await rm(outputDirectory, { recursive: true, force: true });
if (process.argv.includes("--clean")) {
  process.exit(0);
}

const sharedOptions = {
  absWorkingDir: projectDirectory,
  bundle: true,
  logLevel: "info",
  sourcemap: true,
  target: "es2022"
};

// Both consumers call require only after finding an HTML anchor candidate.
// Tests bundle the same dependency normally so they can run independently.
const lazyHtmlParser = {
  name: "lazy-html-parser",
  setup(context) {
    context.onResolve({ filter: /^parse5$/ }, () => ({
      path: "./html-parser.cjs", external: true
    }));
  }
};

const buildResults = await Promise.all([
  build({
    ...sharedOptions,
    entryPoints: ["src/extension.ts"],
    plugins: [lazyHtmlParser],
    external: ["vscode"],
    format: "cjs",
    metafile: true,
    outfile: path.join(outputDirectory, "extension.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/webview/pdf-preview.mjs"],
    format: "esm",
    minify:true,
    sourcemap:false,
    outfile: path.join(outputDirectory, "pdf-preview.mjs"),
    platform: "browser"
  }),
  build({
    ...sharedOptions,
    entryPoints:["src/webview/convert-images.ts"],format:"iife",platform:"browser",
    outfile:path.join(outputDirectory,"convert-images.js")
  }),
  build({
    ...sharedOptions,
    entryPoints:["src/webview/formula.ts"],format:"iife",platform:"browser",minify:true,sourcemap:false,
    outfile:path.join(outputDirectory,"formula.js")
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/webview/table-grid.ts"],
    format: "iife",
    outfile: path.join(outputDirectory, "table-grid.js"),
    platform: "browser"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/webview/wave-form.ts"],
    format: "iife",
    outfile: path.join(outputDirectory, "wave-form.js"),
    platform: "browser"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/block-editor/main.ts"],
    format: "iife",
    outfile: path.join(outputDirectory, "block-editor.js"),
    platform: "browser"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/webview/preview.ts"],
    format: "iife",
    outfile: path.join(outputDirectory, "preview.js"),
    platform: "browser"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/theme/markdown-themes.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "verify", "markdown-themes.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/renderers/diagram-renderer.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "verify", "diagram-renderer.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/integration/export-host.ts"],
    external: ["vscode"],
    format: "cjs",
    outfile: path.join(outputDirectory, "export-host.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/export/html-worker.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "html-worker.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/typst/pdf-worker.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "export-worker.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/extension/formatting-service.ts"],
    external: ["vscode"],
    format: "cjs",
    outfile: path.join(outputDirectory, "formatting-service.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/extension/lazy-diagram-runtime.ts"],
    external: ["vscode"],
    format: "cjs",
    outfile: path.join(outputDirectory, "diagram-runtime.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/document/typst-converter.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "typst-converter.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    stdin: {
      contents: 'export { parseFragment } from "parse5";',
      resolveDir: projectDirectory
    },
    format: "cjs",
    outfile: path.join(outputDirectory, "html-parser.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/document/stat-worker.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "stat-worker.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/document/writing-worker.ts"],
    plugins: [lazyHtmlParser],
    format: "cjs",
    outfile: path.join(outputDirectory, "writing-worker.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/extension/resource-commands.ts"],
    plugins: [lazyHtmlParser],
    external: ["vscode"],
    format: "cjs",
    outfile: path.join(outputDirectory, "resource-commands.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["src/extension/markdownlint-service.ts"],
    external: ["vscode"],
    format: "cjs",
    outfile: path.join(outputDirectory, "markdownlint-service.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/local-links.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "local-links.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/html.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "html.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/spreadsheet.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "spreadsheet.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/equations.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "equations.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/renderers.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "renderers.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/task-list-rendering.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "task-list-rendering.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/table-formatter.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "table-formatter.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/table-editing.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "table-editing.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/table-editing-service.test.ts"],
    external: ["esbuild"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "table-editing-service.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/table-editing-host.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "table-editing-host.test.cjs"
    ),
    platform: "node",
    plugins: [{
      name: "vscode-table-editing-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(
            projectDirectory,
            "test",
            "support",
            "vscode-list-mock.ts"
          )
        }));
      }
    }]
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/list-editing.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "list-editing.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/list-editing-host.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "list-editing-host.test.cjs"
    ),
    platform: "node",
    plugins: [{
      name: "vscode-list-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(
            projectDirectory,
            "test",
            "support",
            "vscode-list-mock.ts"
          )
        }));
      }
    }]
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/markdown-editing.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "markdown-editing.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/markdown-editing-service.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "markdown-editing-service.test.cjs"
    ),
    platform: "node",
    plugins: [{
      name: "vscode-markdown-editing-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(
            projectDirectory,
            "test",
            "support",
            "vscode-list-mock.ts"
          )
        }));
      }
    }]
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/markdown-formatter.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "markdown-formatter.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/formatting-service.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "formatting-service.test.cjs"
    ),
    platform: "node",
    plugins: [{
      name: "vscode-formatting-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(
            projectDirectory,
            "test",
            "support",
            "vscode-formatting-mock.ts"
          )
        }));
      }
    }]
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/image-insertion.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "image-insertion.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/footnote-navigation.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "footnote-navigation.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/footnote-navigation-service.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "footnote-navigation-service.test.cjs"
    ),
    platform: "node",
    plugins: [{
      name: "vscode-footnote-navigation-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(
            projectDirectory,
            "test",
            "footnote-navigation-vscode-mock.test.ts"
          )
        }));
      }
    }]
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/markdownlint.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "markdownlint.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/navigation.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "navigation.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/extension.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "extension.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/lazy-runtime.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "lazy-runtime.test.cjs"),
    platform: "node",
    plugins: [{
      name: "vscode-lazy-runtime-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(
            projectDirectory,
            "test",
            "lazy-runtime-vscode-mock.test.ts"
          )
        }));
      }
    }]
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/typst-converter.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "typst-converter.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/typst-formula-edit.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "typst-formula-edit.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/typst-input-session.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "typst-input-session.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/typst-formula-service.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "typst-formula-service.test.cjs"),
    platform: "node",
    plugins: [{
      name: "vscode-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(
            projectDirectory,
            "test",
            "support",
            "vscode-mock.ts"
          )
        }));
      }
    }]
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-host.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "export-host.test.cjs"),
    platform: "node",
    plugins: [{
      name: "vscode-export-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(
            projectDirectory,
            "test",
            "support",
            "vscode-export-mock.ts"
          )
        }));
      }
    }]
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/typst-runtime.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "typst-runtime.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-details.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "export-details.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-markdown.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "export-markdown.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-table-layout.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "export-table-layout.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/markdown-themes.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "markdown-themes.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/preview-theme.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "preview-theme.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/math-macros.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "math-macros.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-math-engine.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "export-math-engine.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-math-readability.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "export-math-readability.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-math-container.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "export-math-container.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-math-rendering.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "export-math-rendering.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-frontmatter.test.ts"],
    format: "cjs",
    outfile: path.join(
      outputDirectory,
      "test",
      "export-frontmatter.test.cjs"
    ),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-svg-assets.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "export-svg-assets.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/export-pdf.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "export-pdf.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/footnote-insertion.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "footnote-insertion.test.cjs"),
    platform: "node"
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/tab-document.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "tab-document.test.cjs"),
    platform: "node",
    plugins: [{
      name: "vscode-tab-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(projectDirectory, "test", "support", "vscode-tab-mock.ts")
        }));
      }
    }]
  }),
  build({
    ...sharedOptions,
    entryPoints: ["test/pdf-export-command.test.ts"],
    format: "cjs",
    outfile: path.join(outputDirectory, "test", "pdf-export-command.test.cjs"),
    platform: "node"
  }),
]);

const extensionOutputs = Object.values(
  buildResults[0].metafile?.outputs ?? {}
);
const extensionInputs = Object.keys(
  extensionOutputs[0]?.inputs ?? {}
);
const eagerlyBundledModules = extensionInputs.filter(input =>
  /(?:^|\/)node_modules\/\.pnpm\/(?:parse5|pele|wavedrom|katex|tex2typst|markdownlint|re2js)@/.test(
    input.replace(/\\/g, "/")
  )
);
if (eagerlyBundledModules.length) {
  throw new Error(
    "Heavy optional modules entered the activation bundle:\n" +
    eagerlyBundledModules.join("\n")
  );
}

if (!outputPrefix.endsWith(path.sep)) {
  throw new Error("Unexpected output path");
}
