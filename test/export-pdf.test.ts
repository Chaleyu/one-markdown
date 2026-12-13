import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { markdownToPdf } from "../src/export";
import { createTypstRuntime } from "../src/typst";

test("exports a real offline PDF containing Markdown, math, tables, diagrams, images, code, and footnotes", {
  timeout: 180_000
}, async () => {
  const [png, svg] = await Promise.all([
    readFile("assets/typst/sample.png"),
    readFile("assets/typst/sample.svg")
  ]);
  const typst = createTypstRuntime({
    readAsset: path => readFile(path)
  });
  const markdown = [
    "# one-markdown PDF export core",
    "",
    "Chinese 中文完整正文 and English text.[^core]",
    "",
    "Inline math: $E = mc^2$.",
    "",
    "$$",
    "\\frac{1}{2} + \\frac{1}{3} = \\frac{5}{6}",
    "$$",
    "",
    "- Item one",
    "  - Nested item",
    "- Item two",
    "",
    "| Signal | Meaning | Value |",
    "| --- | --- | ---: |",
    ...Array.from(
      { length: 28 },
      (_, index) => `| signal_${index} | TABLE_CONTENT_${index} | ${index} |`
    ),
    "",
    "```mermaid",
    "flowchart LR",
    "  A[Markdown] --> B[Typst]",
    "  B --> C[PDF]",
    "```",
    "",
    "```wavedrom",
    "{ signal: [{ name: 'clk', wave: 'p......' }] }",
    "```",
    "",
    "```typst",
    "$ sum_(k=1)^n k = (n(n+1))/2 $",
    "```",
    "",
    "```typst",
    "#table(columns: 2, [Typst], [Table], [Offline], [PDF])",
    "```",
    "",
    "$$ x + y $$ SAME_LINE_TAIL_TEXT",
    "",
    "$$",
    "BLOCK_BODY_TEXT",
    "$$ MULTILINE_TAIL_TEXT",
    "",
    "![fixture](samples/sample.png)",
    "",
    "![fixture](samples/sample.svg)",
    "",
    "```javascript",
    "const CODE_CONTENT = true;",
    "```",
    "",
    "[OpenAI](https://openai.com)",
    "",
    "[^core]: FOOTNOTE_CONTENT_中文.",
    ""
  ].join("\n");

  const result = await markdownToPdf({
    source: {
      markdown,
      documentUri: "file:///workspace/report.md",
      documentVersion: 12,
      getCurrentVersion: async () => 12
    },
    resources: {
      async readImage({ target }) {
        return target.endsWith(".png")
          ? { data: png, mediaType: "image/png", displayName: target }
          : { data: svg, mediaType: "image/svg+xml", displayName: target };
      }
    },
    typst,
    paper: {
      pageSize: "a4",
      background: "#fffdf7",
      foreground: "#1d1b18",
      accent: "#7a3e00",
      diagramBackground: "#fffdf7"
    }
  });

  assert.equal(
    new TextDecoder("ascii").decode(result.pdf.subarray(0, 5)),
    "%PDF-"
  );
  assert.ok(result.pdf.byteLength > 20_000);
  for (let index = 0; index < 28; index += 1) {
    assert.match(
      result.typstSource,
      new RegExp(`TABLE\\\\?_CONTENT\\\\?_${index}\\b`)
    );
  }
  assert.match(result.typstSource, /CODE_CONTENT/);
  assert.match(result.typstSource, /FOOTNOTE\\_CONTENT/);
  assert.match(result.typstSource, /SAME\\_LINE\\_TAIL\\_TEXT/);
  assert.match(result.typstSource, /BLOCK\\_BODY\\_TEXT/);
  assert.match(result.typstSource, /MULTILINE\\_TAIL\\_TEXT/);
  assert.ok(result.assets.some(asset => asset.source === "wavedrom diagram"));
  assert.ok(!result.assets.some(asset => asset.source === "mermaid diagram"));
  assert.equal(
    result.assets.filter(asset => asset.source === "Typst fragment").length,
    0
  );
  assert.equal(
    (result.typstSource.match(/lang: "typst"/g) ?? []).length,
    2
  );
  assert.match(result.sourceHash, /^[0-9a-f]{64}$/);

  const pdfText = await extractPdfText(result.pdf);
  const compactPdfText = pdfText.replace(/\s/g, "");
  assert.match(compactPdfText, /中文完整正文/);
  for (let index = 0; index < 28; index += 1) {
    assert.ok(
      compactPdfText.includes(`TABLE_CONTENT_${index}`),
      `TABLE_CONTENT_${index}`
    );
  }
  assert.match(compactPdfText, /A\[Markdown\]-->B\[Typst\]/);
  assert.match(pdfText, /SAME_LINE_TAIL_TEXT/);
  assert.match(pdfText, /BLOCK_BODY_TEXT/);
  assert.match(pdfText, /MULTILINE_TAIL_TEXT/);
  assert.doesNotMatch(
    pdfText,
    /[\u0000\uFFFD]/,
    "PDF text must not contain missing glyphs for nested list markers"
  );
  assert.ok(
    (pdfText.match(/•/g) ?? []).length >= 3,
    "all bullet levels should use the verified bullet marker"
  );
});

async function extractPdfText(data: Uint8Array): Promise<string> {
  const moduleName = "pdfjs-dist/legacy/build/pdf.mjs";
  const pdfjs = await import(moduleName) as unknown as {
    getDocument(input: {
      readonly data: Uint8Array;
      readonly disableFontFace: boolean;
      readonly useSystemFonts: boolean;
    }): {
      readonly promise: Promise<{
        readonly numPages: number;
        getPage(pageNumber: number): Promise<{
          getTextContent(): Promise<{
            readonly items: ReadonlyArray<{ readonly str?: string }>;
          }>;
        }>;
      }>;
    };
  };
  const document = await pdfjs.getDocument({
    data,
    disableFontFace: true,
    useSystemFonts: false
  }).promise;
  const pages: string[] = [];
  for (let page = 1; page <= document.numPages; page++) {
    const content = await (await document.getPage(page)).getTextContent();
    pages.push(
      content.items.map(item => item.str ?? "").join(" ")
    );
  }
  return pages.join("\n");
}

test("exports an opt-in page-numbered PDF", {
  timeout: 180_000
}, async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  try {
    const result = await markdownToPdf({
      source: {
        markdown: "# Numbered\n\nBody with a page number.\n",
        documentUri: "file:///workspace/numbered.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst,
      paper: { pageNumbers: true }
    });
    assert.equal(
      new TextDecoder("ascii").decode(result.pdf.subarray(0, 5)),
      "%PDF-"
    );
    assert.match(result.typstSource, /numbering: "1"/);
  } finally {
    await typst.dispose();
  }
});

test("exports opt-in PDF header and footer text", {
  timeout: 180_000
}, async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  try {
    const result = await markdownToPdf({
      source: {
        markdown: "# Header footer\n\nBody.\n",
        documentUri: "file:///workspace/header-footer.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst,
      paper: {
        header: "DRAFT #1\nCONFIDENTIAL",
        footer: "Confidential",
        pageNumbers: true,
        headerAlign: "left",
        footerAlign: "right",
        headerFontSizePt: 9,
        footerFontSizePt: 7,
        headerAscentPt: 24,
        footerDescentPt: 18
      }
    });
    assert.match(result.typstSource, /header: align\(left\)/);
    assert.match(result.typstSource, /size: 9pt/);
    assert.match(result.typstSource, /footer: context align\(right\)/);
    assert.match(result.typstSource, /size: 7pt/);
    assert.match(result.typstSource, /header-ascent: 24pt/);
    assert.match(result.typstSource, /footer-descent: 18pt/);
    assert.match(result.typstSource, /DRAFT \\#1 #linebreak\(\) CONFIDENTIAL/);
    assert.match(result.typstSource, /Confidential/);
    assert.match(result.typstSource, /counter\(page\)\.display\(\)/);
    assert.equal(
      new TextDecoder("ascii").decode(result.pdf.subarray(0, 5)),
      "%PDF-"
    );
    const text = await extractPdfText(result.pdf);
    assert.match(text, /DRAFT #1/);
    assert.match(text, /CONFIDENTIAL/);
    assert.match(text, /Confidential/);
  } finally {
    await typst.dispose();
  }
});

test("writes PDF title/author metadata and heading outline", {
  timeout: 180_000
}, async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  try {
    const result = await markdownToPdf({
      source: {
        markdown: "# First\n\n## Second\n\nBody.\n",
        documentUri: "file:///workspace/metadata.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst,
      paper: {
        title: "Metadata title",
        author: "Metadata author",
        keywords: "one, two",
        language: "zh-CN"
      }
    });
    assert.match(
      result.typstSource,
      /#set document\(title: "Metadata title", author: "Metadata author", keywords: \("one", "two"\)\)/
    );
    assert.match(result.typstSource, /lang: "zh", region: "CN"/);
    const { info, outline } = await readPdfInfo(result.pdf);
    assert.equal(info.Title, "Metadata title");
    assert.equal(info.Author, "Metadata author");
    assert.equal(info.Keywords, "one, two");
    assert.equal(info.Language, "zh-CN");
    assert.equal(outline?.[0]?.title, "First");
    assert.equal(outline?.[0]?.items?.[0]?.title, "Second");
  } finally {
    await typst.dispose();
  }
});

async function readPdfInfo(data: Uint8Array): Promise<{
  readonly info: Record<string, unknown>;
  readonly outline: ReadonlyArray<{
    readonly title: string;
    readonly items: ReadonlyArray<{ readonly title: string }>;
  }> | null;
}> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs") as {
    GlobalWorkerOptions: { workerSrc: string };
    getDocument(input: {
      readonly data: Uint8Array;
      readonly disableFontFace: boolean;
      readonly useSystemFonts: boolean;
    }): {
      readonly promise: Promise<{
        getMetadata(): Promise<{ readonly info: Record<string, unknown> }>;
        getOutline(): Promise<ReadonlyArray<{
          readonly title: string;
          readonly items: ReadonlyArray<{ readonly title: string }>;
        }> | null>;
      }>;
    };
  };
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
    path.join(
      process.cwd(),
      "node_modules",
      "pdfjs-dist",
      "legacy",
      "build",
      "pdf.worker.mjs"
    )
  ).href;
  const document = await pdfjs.getDocument({
    data: data.slice(),
    disableFontFace: true,
    useSystemFonts: false
  }).promise;
  const metadata = await document.getMetadata();
  const outline = await document.getOutline();
  return { info: metadata.info, outline };
}

test("limits PDF heading outline depth", {
  timeout: 180_000
}, async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  try {
    const result = await markdownToPdf({
      source: {
        markdown: "# First\n\n## Second\n\n### Third\n\nBody.\n",
        documentUri: "file:///workspace/outline-depth.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst,
      paper: { outlineDepth: 1 }
    });
    assert.match(
      result.typstSource,
      /#show heading\.where\(level: 2\): set heading\(bookmarked: false\)/
    );
    assert.match(
      result.typstSource,
      /#show heading\.where\(level: 6\): set heading\(bookmarked: false\)/
    );
    const { outline } = await readPdfInfo(result.pdf);
    assert.equal(outline?.length, 1);
    assert.equal(outline?.[0]?.title, "First");
    assert.equal(outline?.[0]?.items.length, 0);
  } finally {
    await typst.dispose();
  }
});

test("formats page numbers as Page N of M", {
  timeout: 180_000
}, async () => {
  const typst = createTypstRuntime({
    readAsset: assetPath => readFile(assetPath)
  });
  try {
    const result = await markdownToPdf({
      source: {
        markdown: "# Page format\n\nBody.\n",
        documentUri: "file:///workspace/page-format.md"
      },
      resources: {
        readImage: () => Promise.reject(new Error("unexpected image"))
      },
      typst,
      paper: {
        pageNumbers: true,
        pageNumberFormat: "page-of-total"
      }
    });
    assert.match(
      result.typstSource,
      /Page #counter\(page\)\.display\(\) of #counter\(page\)\.final\(\)\.first\(\)/
    );
    const text = await extractPdfText(result.pdf);
    assert.match(text, /Page 1 of 1/);
  } finally {
    await typst.dispose();
  }
});

test("combined PDF links reach the selected chapter, duplicate Unicode heading and equation", async t => {
  const typst = createTypstRuntime({ readAsset: file => readFile(file) });
  t.after(() => typst.dispose());
  const result = await markdownToPdf({
    source: {
      documentUri: "file:///book/a.md",
      markdown: [
        "# First", "[Chapter](next/B%20C.md)", "[Heading](next/B%20C.md#测试-1)",
        "[Equation](next/B%20C.md#eq-1)", "[External](https://example.com/)"
      ].join("\n\n")
    },
    chapters: [{
      documentUri: "file:///book/next/B%20C.md",
      markdown: '# 测试\n\n[Back](../a.md#first)\n\n## 测试\n\n<a id="eq-1"></a> **(1)**\n\n$$x$$'
    }],
    resources: { async readImage() { throw new Error("Unexpected image read"); } },
    typst
  });
  const moduleName = "pdfjs-dist/legacy/build/pdf.mjs";
  const pdfjs = await import(moduleName) as typeof import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = pdfjs.getDocument({ data: result.pdf.slice() });
  t.after(() => loading.destroy());
  const pdf = await loading.promise;
  assert.equal(pdf.numPages, 2);
  const destinations: number[][] = [];
  const urls: string[] = [];
  for (const page of [1, 2]) {
    for (const annotation of await (await pdf.getPage(page)).getAnnotations()) {
      if (annotation.url) {
        urls.push(annotation.url);
        continue;
      }
      const dest = typeof annotation.dest === "string"
        ? await pdf.getDestination(annotation.dest) : annotation.dest;
      assert.ok(dest, "Every internal link must resolve");
      destinations.push([await pdf.getPageIndex(dest[0]) + 1, dest[3]]);
    }
  }
  assert.deepEqual(urls, ["https://example.com/"]);
  assert.deepEqual(destinations.map(d => d[0]), [2, 2, 2, 1]);
  assert.ok(destinations[0]![1]! > destinations[1]![1]! && destinations[1]![1]! > destinations[2]![1]!);
});

test("cover, outline and top-level chapter breaks compile with escaped metadata", { timeout: 120000 }, async () => {
  const result = await markdownToPdf({
    source: { documentUri: "file:///test.md", markdown: "# A\n\nFirst\n\n# B\n\nLast" },
    resources: { async readImage() { throw new Error("Unexpected image"); } },
    typst: createTypstRuntime({ readAsset: file => readFile(file) }),
    paper: { cover: true, contents: true, subtitle: 'Revision "B"', watermark: 'Draft #test',
      header: "{title}", footer: "{author}", numberHeadings:true, breakBeforeH1: true, title: 'Title "#"', author: "作者" }
  });
  assert.match(result.typstSource, /background: rotate.*Draft #test/);
  assert.match(result.typstSource, /heading\(numbering: "1\.1"\)/);
  assert.match(result.typstSource, /Revision/);
  assert.doesNotMatch(result.typstSource, /\{title\}|\{author\}/);
  assert.match(result.typstSource, /#outline\(depth: 6\)/);
  assert.equal(result.typstSource.match(/#pagebreak/g)?.length, 3);
  assert.equal(Buffer.from(result.pdf.subarray(0,5)).toString(), "%PDF-");
});

test("managed table directory, chapter numbering, links and explicit page breaks compile",async()=>{
  const result=await markdownToPdf({
    source:{documentUri:"file:///a.md",markdown:'# Start\n\n[Table 3](#om-tab-2)\n\n<!-- pagebreak -->\n\n<a id="om-tab-2"></a> **Table 3**\n\n|A|B|\n|---|---|\n|1|2|'},
    resources:{async readImage(){throw Error("Unexpected image");}},
    typst:createTypstRuntime({readAsset:f=>readFile(f)}),paper:{chapterFigures:true,figureList:true}
  });
  assert.equal(result.typstSource.match(/#link\(<om-tab-2>\)\[Table 1-1\]/g)?.length,2);
  assert.equal(result.typstSource.match(/#pagebreak/g)?.length,2);
  assert.ok(result.pdf.length);
});

test("a plain cover excludes running furniture and leaves two chapter bookmarks",async()=>{
  const typst=createTypstRuntime({readAsset:file=>readFile(file)});
  try{
    const result=await markdownToPdf({source:{markdown:"# First\n\nHello\n\n# Second\n\nWorld",documentUri:"file:///document.md"},
      resources:{readImage:async()=>{throw Error("unexpected image");}},typst,
      paper:{cover:true,plainCover:true,title:"Cover",header:"RUNNING",pageNumbers:true,breakBeforeH1:true}});
    const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loading=pdfjs.getDocument({data:result.pdf.slice()});
    const doc=await loading.promise;
    try{
      assert.equal(doc.numPages,3);
      const text=async (page:number)=>(await (await doc.getPage(page)).getTextContent()).items.map(i=>"str" in i?i.str:"").join("");
      assert.doesNotMatch(await text(1),/RUNNING/);
      assert.match(await text(2),/RUNNING/);
      assert.equal((await doc.getOutline())?.length,2);
    }finally{await loading.destroy();}
  }finally{await typst.dispose();}
});

test("maps a real Typst compiler failure to the correct chapter and source block",async()=>{
 const runtime=createTypstRuntime({readAsset:f=>readFile(f)});
 try{
  await assert.rejects(markdownToPdf({
   source:{documentUri:"file:///a.md",markdown:"# A\n\nIntro\n\n<!-- columns: 2 -->"},
   chapters:[{documentUri:"file:///b.md",markdown:"# B\n\nFirst\n\nDestination"}],
   resources:{async readImage(){throw Error();}},
   typst:{compilePdf(source,options){
     assert.match(source,/#set page\(columns: 1\)/);
     return runtime.compilePdf(source.replace("Destination","#omMissingFunction()"),options);
   }}
  }),(e:any)=>e.line===4&&e.message.startsWith("Chapter 2 (file:///b.md)")&&e.message.includes("omMissingFunction"));
 }finally{await runtime.dispose();}
});

import {serializeWorkerError,deserializeWorkerError} from "../src/typst/worker-protocol";
test("compiler column maps Unicode, Markdown emphasis and escaped Typst punctuation through the worker",async()=>{
  const runtime=createTypstRuntime({readAsset:f=>readFile(f)});
  const target="中文😀 @ **Alpha BADNAME**";
  try{
    await assert.rejects(markdownToPdf({
      source:{documentUri:"file:///one.md",markdown:"# One"},
      chapters:[{documentUri:"file:///two.md",markdown:"# Two\r\n\r\nIntro\r\n"+target}],
      resources:{async readImage(){throw Error();}},
      typst:{compilePdf(source,options){
        return runtime.compilePdf(source.replace("BADNAME","#BADNAME()"),options);
      }}
    }),(error:any)=>{
      const result=deserializeWorkerError(serializeWorkerError(error)) as any;
      assert.equal(result.line,3,result.message);
      assert.equal(result.column,target.indexOf("BADNAME"),result.message);
      return true;
    });
  }finally{await runtime.dispose();}
});

test("a generated heading prefix has no invented Markdown column",async()=>{
  await assert.rejects(markdownToPdf({
    source:{documentUri:"file:///one.md",markdown:"# Hello"},
    resources:{async readImage(){throw Error();}},
    typst:{async compilePdf(source){
      const line=source.split("\n").findIndex(s=>s==="= Hello")+1;
      throw Error("error: layout\ndocument.typ:"+line+":1");
    }}
  }),(error:any)=>error.line===0&&error.column===undefined);
});

test("diagnostic spans handle repeated wrappers, tables, fences, entities, quoted links and list text",async()=>{
 const tick=String.fromCharCode(96);
 for(const [md,marker,delta,expected] of [
   ["# =","= =",2,2],
   [tick+"text"+tick,'#raw("text")',6,1],
   ["A &amp; B \\* 中文 😀 END","END",1,20],
   ["~~~ts\r\nconst a = 1;\r\nconst b = 2;\r\n~~~","const b",6,6],
   ["| X | X |\n|---|---|\n| text | text |",'#mde-table-wrap("text"',17,9],
   ["[URL](https://example.com/URL) URL","URL",1,32],
   ["[link](https://example.com/test)","example.com/test",2,17],
   ["> - First\n> - 第二行 END","END",1,9]
 ] as const){
   const expectedLine=md.includes("const b")||md.startsWith("|")?2:md.startsWith(">")?1:0;
   await assert.rejects(markdownToPdf({
     source:{documentUri:"file:///one.md",markdown:md},
     resources:{async readImage(){throw Error();}},
     typst:{async compilePdf(source){
       const index=source.lastIndexOf(marker);
       assert.ok(index>=0,md);
       const lines=source.slice(0,index+delta).split("\n");
       throw Error("error: injected\ndocument.typ:"+lines.length+":"+([...lines.at(-1)!].length+1));
     }}
   }),(error:any)=>{
     assert.deepEqual([error.line,error.column],[expectedLine,expected],md+" "+error.message);
     return true;
   });
 }
});

test("a template diagnostic follows its own call site and skips quoted location strings",async()=>{
 await assert.rejects(markdownToPdf({
   source:{documentUri:"file:///one.md",markdown:"First\n\nSecond"},
   resources:{async readImage(){throw Error();}},
   typst:{async compilePdf(source){
     const line=source.split("\n").indexOf("Second")+1;
     throw Error("error: generated\ndocument.typ:1:1\n 1 │ document.typ:"+(line-2)+":1\nhelp: call\n ┌─ document.typ:"+line+":3\nerror: unrelated");
   }}
 }),(error:any)=>error.line===2&&error.column===2);
});
