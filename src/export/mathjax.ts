import { MarkdownExportError } from "./types";
import { assertValidMathJaxSvg } from "./math-diagnostics";
import type { MathJaxMacros } from "./math-macros";

export interface TexSvgOptions {
  readonly display: boolean;
  readonly macros?: MathJaxMacros;
}

interface MathJaxDocument {
  convert(
    source: string,
    options: { readonly display: boolean }
  ): unknown;
}

interface MathJaxEngine {
  readonly convert: (source: string, options: TexSvgOptions) => string;
}

let enginePromise: Promise<MathJaxEngine> | undefined;

const DISABLED_TEX_PACKAGES = new Set(["noerrors", "noundefined"]);

export async function renderTexToSvg(
  source: string,
  options: TexSvgOptions
): Promise<string> {
  const tex = source.trim();
  if (!tex) {
    throw new MarkdownExportError("empty-math", "A math expression is empty.");
  }
  const engine = await getMathJaxEngine();
  let svg: string;
  try {
    svg = engine.convert(tex, options);
  } catch (error) {
    throw new MarkdownExportError(
      "invalid-math",
      `The TeX expression could not be rendered: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
  assertValidMathJaxSvg(svg);
  return svg;
}

async function getMathJaxEngine(): Promise<MathJaxEngine> {
  enginePromise ??= createMathJaxEngine().catch(error => {
    enginePromise = undefined;
    throw error;
  });
  return enginePromise;
}

async function createMathJaxEngine(): Promise<MathJaxEngine> {
  const [
    mathjaxModule,
    texModule,
    svgModule,
    adaptorModule,
    handlerModule,
    packagesModule
  ] = await Promise.all([
    import("mathjax-full/js/mathjax.js"),
    import("mathjax-full/js/input/tex.js"),
    import("mathjax-full/js/output/svg.js"),
    import("mathjax-full/js/adaptors/liteAdaptor.js"),
    import("mathjax-full/js/handlers/html.js"),
    import("mathjax-full/js/input/tex/AllPackages.js")
  ]);

  const adaptor = adaptorModule.liteAdaptor();
  handlerModule.RegisterHTMLHandler(adaptor as never);
  const packages = packagesModule.AllPackages.filter(
    packageName => !DISABLED_TEX_PACKAGES.has(packageName)
  );

  return {
    convert(source, options) {
      // MathJax stores \newcommand, \def, and related definitions on the TeX
      // configuration. A fresh document keeps those user definitions scoped
      // to this expression while preserving define-then-use within it.
      const tex = new texModule.TeX({
        packages,
        processEscapes: true,
        processEnvironments: true,
        macros: options.macros ?? {}
      });
      const svg = new svgModule.SVG({ fontCache: "local" });
      const document = mathjaxModule.mathjax.document("", {
        InputJax: tex,
        OutputJax: svg
      }) as unknown as MathJaxDocument;
      const node = document.convert(source, {
        display: options.display
      });
      const html = adaptor.outerHTML(node as never);
      const match = html.match(/<svg\b[\s\S]*?<\/svg>/i);
      if (!match) {
        throw new Error("MathJax returned no SVG element.");
      }
      return /\bxmlns\s*=/.test(match[0])
        ? match[0]
        : match[0].replace(
            /^<svg\b/i,
            '<svg xmlns="http://www.w3.org/2000/svg"'
          );
    }
  };
}
