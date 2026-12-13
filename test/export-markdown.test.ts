import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  ExportDocumentChangedError,
  MarkdownExportError,
  UnsupportedMarkdownStructureError,
  markdownToTypst
} from "../src/export";
import { createTypstRuntime } from "../src/typst";

test("preserves Markdown semantics in Typst source, including long tables and footnotes", async () => {
  const png = await readFile("assets/typst/sample.png");
  const svg = await readFile("assets/typst/sample.svg");
  const typst = createTypstRuntime({
    readAsset: path => readFile(path)
  });
  const result = await markdownToTypst({
    source: {
      markdown: [
        "# Export",
        "",
        "Text[^note] with **strong**, *emphasis*, `code`, and [link](https://example.com).",
        "",
        "- first",
        "  - nested",
        "- second",
        "",
        "| Name | Value |",
        "| :--- | ---: |",
        "| Label | first<br>second |",
        ...Array.from({ length: 18 }, (_, index) => `| row ${index} | ${index} |`),
        "",
        "![SVG sample](samples/sample.svg)",
        "",
        "![PNG sample](samples/sample.png)",
        "",
        "```javascript",
        "const value = 1;",
        "```",
        "",
        '[^note]: Footnote *body* with 中文.'
      ].join("\n"),
      documentUri: "file:///workspace/document.md",
      documentVersion: 7
    },
    resources: {
      async readImage({ target }) {
        if (target.endsWith(".png")) {
          return {
            data: png,
            mediaType: "image/png",
            displayName: target
          };
        }
        return {
          data: svg,
          mediaType: "image/svg+xml",
          displayName: target
        };
      }
    },
    typst
  });

  assert.match(result.typstSource, /#set page\(paper: "a4"/);
  assert.match(result.typstSource, /table\.header\(repeat: true/);
  assert.match(result.typstSource, /table\.cell\(align: right\)\[#mde-table-wrap\("Value"/);
  assert.match(result.typstSource, /row 17/);
  assert.ok(result.typstSource.includes("first#linebreak()second"));
  assert.match(result.typstSource, /#footnote\[/);
  assert.match(result.typstSource, /#link\("https:\/\/example\.com"\)/);
  assert.match(result.typstSource, /#raw\("const value = 1;\n"/);
  assert.equal(
    result.assets.filter(asset => asset.mediaType.startsWith("image/")).length,
    2
  );
  assert.match(
    new TextDecoder().decode(result.assets[0]?.data) ?? "",
    /<svg|PNG/i
  );
  assert.equal(typst.state, "idle");
  assert.equal(result.documentVersion, 7);
});

test("fails explicitly for raw HTML and changed documents", async () => {
  const typst = createTypstRuntime({
    readAsset: path => readFile(path)
  });
  await assert.rejects(
    markdownToTypst({
      source: {
        markdown: "<video src=\"movie.mp4\"></video>",
        documentUri: "file:///workspace/raw.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst
    }),
    UnsupportedMarkdownStructureError
  );

  let version = 2;
  await assert.rejects(
    markdownToTypst({
      source: {
        markdown: "Text",
        documentUri: "file:///workspace/changing.md",
        documentVersion: 1,
        getCurrentVersion: async () => version
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst
    }),
    ExportDocumentChangedError
  );
  version = 1;
});

test("fails before PDF export when an SVG image references a relative resource", async () => {
  const typst = createTypstRuntime({
    readAsset: path => readFile(path)
  });
  const unsafeSvg = new TextEncoder().encode([
    '<svg xmlns="http://www.w3.org/2000/svg">',
    '<image href="assets/missing.png"/>',
    "</svg>"
  ].join(""));

  await assert.rejects(
    markdownToTypst({
      source: {
        markdown: "![unsafe](unsafe.svg)",
        documentUri: "file:///workspace/unsafe.md"
      },
      resources: {
        readImage: async () => ({
          data: unsafeSvg,
          mediaType: "image/svg+xml",
          displayName: "unsafe.svg"
        })
      },
      typst
    }),
    /may reference only an internal fragment/
  );
  assert.equal(typst.state, "idle");
});

test("adds known Markdown source lines to isolated math rendering errors", async () => {
  const inline = await captureMarkdownExportError({
    markdown: "Title\n\nBefore $broken$ after",
    error: new Error("undefined command")
  });
  assert.equal(inline.code, "math-render-failed");
  assert.equal(inline.line, 2);

  const block = await captureMarkdownExportError({
    markdown: "Title\n\n$$\n\\frac{1}\n$$",
    error: new MarkdownExportError("empty-math", "A math expression is empty.")
  });
  assert.equal(block.code, "empty-math");
  assert.equal(block.line, 2);

  const located = await captureMarkdownExportError({
    markdown: "Title\n\nBefore $broken$ after",
    error: new MarkdownExportError(
      "math-syntax",
      "Math syntax error at its own source position.",
      7
    )
  });
  assert.equal(located.code, "math-syntax");
  assert.equal(located.line, 7);
});

async function captureMarkdownExportError(options: {
  readonly markdown: string;
  readonly error: Error;
}): Promise<MarkdownExportError> {
  const typst = createTypstRuntime({
    readAsset: path => readFile(path)
  });
  try {
    await markdownToTypst({
      source: {
        markdown: options.markdown,
        documentUri: "file:///workspace/math-error.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst,
      mathRenderer: async () => {
        throw options.error;
      }
    });
  } catch (error) {
    assert.ok(error instanceof MarkdownExportError);
    return error;
  }
  assert.fail("expected the injected math renderer to fail");
}

test("adds page numbers only when requested", async () => {
  const markdown = "# Page numbering\n\nBody.\n";
  const resources = {
    readImage: () => Promise.reject(new Error("unexpected image"))
  };
  const without = await markdownToTypst({
    source: { markdown, documentUri: "file:///workspace/plain.md" },
    resources,
    typst: {} as never
  });
  assert.doesNotMatch(without.typstSource, /numbering: "1"/);

  const withNumbers = await markdownToTypst({
    source: { markdown, documentUri: "file:///workspace/numbered.md" },
    resources,
    typst: {} as never,
    paper: { pageNumbers: true }
  });
  assert.match(withNumbers.typstSource, /#set page\(paper: "a4".*numbering: "1"/);
});

test("keeps chapter-local image caches and enforces the combined asset budget", async () => {
  const markdown = "![same](logo.png)";
  const source = { documentUri: "file:///first/a.md", markdown };
  const chapters = [{ documentUri: "file:///second/b.md", markdown }];
  const requests: string[] = [];
  const resources = {
    async readImage({ documentUri }: { documentUri: string }) {
      requests.push(documentUri);
      return { data: await readFile("assets/typst/sample.png"), mediaType: "image/png", displayName: "logo.png" };
    }
  };
  const typst = createTypstRuntime({ readAsset: file => readFile(file) });
  const options = { source, chapters, typst, resources };
  await assert.rejects(markdownToTypst({ ...options, limits: { maxAssetCount: 1 } }), /Chapter 2.*more than 1 assets/);
  assert.deepEqual(requests, [source.documentUri, chapters[0]!.documentUri]);
  await assert.rejects(markdownToTypst({ ...options, limits: { maxMarkdownBytes: markdown.length } }), /byte limit/);
});

test("explicit orientation directives compile and remain literal in code",async()=>{
  const typst=createTypstRuntime({readAsset:p=>readFile(p)});
  try{
    const r=await markdownToTypst({source:{documentUri:"file:///a.md",markdown:"A\n\n<!-- landscape -->\n\nB\n\n<!-- portrait -->\n\nC\n\n~~~\n<!-- landscape -->\n~~~"},
      resources:{async readImage(){throw Error();}},typst});
    assert.equal(r.typstSource.match(/#set page\(flipped: true\)/g)?.length,1);
    assert.ok((await typst.compilePdf(r.typstSource)).data.length);
  }finally{await typst.dispose();}
});

test("odd and even headers and column directives compile without executing user strings",async()=>{
 const typst=createTypstRuntime({readAsset:p=>readFile(p)});
 try{
  const r=await markdownToTypst({source:{documentUri:"file:///a.md",markdown:"A\n\n<!-- columns: 2 -->\n\nB\n\n<!-- columns: 1 -->\n\nC"},
   paper:{header:"Odd{even}Even #test",footer:"Left{even}Right",pageNumbers:true},resources:{async readImage(){throw Error();}},typst});
  assert.match(r.typstSource,/#set page\(columns: 2\)/);
  assert.match(r.typstSource,/calc.odd/);
  assert.ok((await typst.compilePdf(r.typstSource)).data.length);
 }finally{await typst.dispose();}
});
