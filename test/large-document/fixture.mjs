export function createLargeDocument(extended=false,printBreaks=false) {
  const paragraphs = [];
  const markers = [];
  const footnotes = [];
  const tableCells = [];
  const lines = ["---", "title: METADATAONLY", "author: AUTHORONLY", "---", "", "# 百页综合离线 PDF 验收", ""];
  const prose = "这份文档验证中文正文与 English 混排在离线导出中的完整性。每个段落都应保留原来的顺序、标点、数字和含义，不应因为分页而消失。我们同时检查跨页内容、脚注回收、列表层级与普通表格，让阅读者能够从第一页一直读到最后一页。排版应使用包内字体和本地资源，不依赖网络请求，也不通过提高资源预算来掩盖问题。";
  let mathAssets = 0;
  let diagramAssets = 0;
  for (let section = 1; section <= 96; section++) {
    const id = String(section).padStart(3, "0");
    lines.push(`## 第 ${section} 章 SECTION${id}`, "");
    markers.push(`SECTION${id}`);
    for (let paragraph = 1; paragraph <= (printBreaks===2000?24:extended?14:6); paragraph++) {
      const marker = `S${id}P${String(paragraph).padStart(2, "0")}END`;
      const text = `第${section}章第${paragraph}段。${prose}${prose}${marker}。`;
      if(printBreaks&&paragraph>1&&(printBreaks===2000||printBreaks===1000||paragraph%2===1))lines.push("<!-- pagebreak -->","");
      paragraphs.push(text);
      markers.push(marker);
      lines.push(text + (paragraph === 1 ? `[^note${id}]` : ""), "");
    }
    lines.push(`- LIST${id}A 一级项目`, `  - LIST${id}B 嵌套项目`, `  - LIST${id}C 嵌套项目`, `- LIST${id}D 最后项目`, "", `强调：**BOLD${id} 内容保留**，以及 *斜体内容*。`, "");
    markers.push(...["A", "B", "C", "D"].map(c => `LIST${id}${c}`), `BOLD${id}`);
    const note = `第${section}章的脚注解释，正文与注释均需完整。FN${id}END。`;
    footnotes.push({ label: `note${id}`, text: note });
    markers.push(`FN${id}END`);
    if (section % 12 === 0) {
      lines.push(`数学正文 MATH${id}BEFORE $E=mc^2$ 中文后文 MATH${id}AFTER。`, "", "$$",
        section % 24 === 0 ? String.raw`A=\begin{pmatrix}1&2\\3&4\end{pmatrix}` : String.raw`\frac{1}{2}+\sqrt{x^2+1}`,
        "$$", "");
      markers.push(`MATH${id}BEFORE`, `MATH${id}AFTER`);
      mathAssets += 2;
    }
    if (section % 24 === 0) {
      lines.push("```mermaid", "flowchart LR", `A[DIAGRAMSEC${id}] --> B[OFFLINEPDF]`, "```", "",
        "```wavedrom", "{ signal: [{ name: 'clk', wave: 'p.....' }, { name: 'data', wave: 'x.345x', data: ['A','B','C'] }] }", "```", "",
        "```javascript", `const section = ${section}; // CODESEC${id}`, "// $literal_math_in_code$", "```", "");
      diagramAssets += 1; // Only WaveDrom creates a PDF asset.
      markers.push(`CODESEC${id}`);
    }
    if (section === 48) {
      lines.push("### 跨页长表 TABLESTART", "", "| LongHeaderA | LongHeaderB | LongHeaderC |", "| --- | --- | --- | ");
      for (let row = 1; row <= 180; row++) {
        const rowId = String(row).padStart(3, "0");
        const cells = ["A", "B", "C"].map(c => `CELL${rowId}${c}`);
        tableCells.push(...cells);
        lines.push(`| ${cells[0]} 中文 | ${cells[1]} detail | ${cells[2]} 末列 |`);
      }
      lines.push("", "TABLEEND 长表末段保留。", "", "![本地示意图](sample.svg)", "");
      markers.push("TABLESTART", "TABLEEND");
    }
    if (section === 96) lines.push("![本地图片](sample.png)", "");
  }
  lines.push("LARGEDOCUMENTFINAL 中文最终正文与末段完整。", "");
  markers.push("LARGEDOCUMENTFINAL");
  for (const note of footnotes) lines.push(`[^${note.label}]: ${note.text}`, "");
  const markdown = "\uFEFF" + lines.join("\r\n");
  return { markdown, paragraphs, markers, footnotes, tableCells,
    sections: 96, expectedAssetCount: mathAssets + diagramAssets + 2,
    mathAssets, diagramAssets, sourceBytes: Buffer.byteLength(markdown),
    excludedMetadata: ["METADATAONLY", "AUTHORONLY"],
    pageTarget: extended?{minimum:printBreaks===2000?2000:printBreaks===1000?1000:printBreaks?500:200,scope:"extended print run"}:{ minimum: 100, scope: "approximately one hundred pages, not an exact artificial page count" }
  };
}
