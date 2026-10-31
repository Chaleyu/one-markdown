export const LOCAL_UPDATE_TARGET_ID = "mermaid-07";
export const ERROR_TARGET_ID = "wavedrom-14";

export const ERROR_SOURCE = `{ signal: [
  { name: 'WERROR_INCOMPLETE', wave:
] }`;

const mermaidSources = [
  `flowchart LR
  M01_LOAD[Load Markdown] --> M01_PARSE[Parse locally]
  M01_PARSE --> M01_RENDER[Render diagram]`,
  `flowchart TD
  M02_SOURCE[Human and AI source] --> M02_SAVE[Save document]
  M02_SAVE --> M02_PREVIEW[Refresh preview]`,
  `flowchart RL
  M03_ERROR[One diagram error] --> M03_ISOLATE[Keep other diagrams visible]
  M03_ISOLATE --> M03_STATUS[Show local status]`,
  `flowchart BT
  M04_THEME[Theme variables] --> M04_SIGNAL[Signal diagram]
  M04_THEME --> M04_REG[Register diagram]`,
  `flowchart LR
  M05_A[Offline package] --> M05_B[Bundled assets]
  M05_B --> M05_C[No workspace JavaScript]`,
  `flowchart TD
  M06_START[Open editor] --> M06_CHECK{Trusted workspace?}
  M06_CHECK -->|Yes| M06_RENDER[Render]
  M06_CHECK -->|No| M06_WAIT[Keep native restrictions]`,
  `flowchart LR
  M07_OLD[Original target] --> M07_EDGE[Isolated update edge]
  M07_EDGE --> M07_DONE[Only this SVG changes]`,
  `flowchart TB
  M08_TOP[Document] --> M08_LEFT[Mermaid]
  M08_TOP --> M08_RIGHT[WaveDrom]
  M08_LEFT --> M08_RESULT[Mixed preview]
  M08_RIGHT --> M08_RESULT`,
  `sequenceDiagram
  participant M09_HUMAN as Human
  participant M09_EDITOR as Editor
  participant M09_RENDERER as Renderer
  M09_HUMAN->>M09_EDITOR: Edit M09 source
  M09_EDITOR->>M09_RENDERER: Send content update
  M09_RENDERER-->>M09_HUMAN: Refresh M09 SVG`,
  `sequenceDiagram
  participant M10_AI as AI
  participant M10_FILE as Markdown file
  participant M10_PREVIEW as Preview
  M10_AI->>M10_FILE: Write M10 block
  M10_FILE-->>M10_PREVIEW: Refresh M10 diagram`,
  `sequenceDiagram
  participant M11_USER as User
  participant M11_HOST as Webview host
  M11_USER->>M11_HOST: Select M11 diagram
  M11_HOST-->>M11_USER: Keep M11 source`,
  `sequenceDiagram
  participant M12_A as Source
  participant M12_B as Protocol
  participant M12_C as SVG
  M12_A->>M12_B: M12 text
  M12_B->>M12_C: Render locally`
].map(source => ({ language: "mermaid", source }));

const signalSources = [
  `{ signal: [
  { name: 'W01_CLK', wave: 'p.......' },
  { name: 'W01_DATA', wave: 'x.345.x.', data: ['A', 'B', 'C'] },
  { name: 'W01_VALID', wave: '0.1...0.' }
] }`,
  `{ signal: [
  { name: 'W02_CLK', wave: 'p........' },
  { name: 'W02_REQ', wave: '0.1...0..', node: '.a.......' },
  { name: 'W02_ACK', wave: '0..1...0.', node: '...b.....' }
], edge: ['a~>b W02_HANDSHAKE'] }`,
  `{ signal: [
  { name: 'W03_CLK', wave: 'p.....' },
  { name: 'W03_BUS', wave: 'x3=x=.', data: ['IDLE', 'DATA'] },
  { name: 'W03_CE', wave: '0.1..0.' }
], head: { text: 'W03_HEADER', tick: 0 } }`,
  `{ signal: [
  { name: 'W04_CLK', wave: 'p.......' },
  { name: 'W04_WRITE', wave: '01...0..' },
  { name: 'W04_READ', wave: '0..1..0.' }
], config: { hscale: 2 } }`
].map(source => ({ language: "wavedrom", source }));

const registerSources = [
  `{ reg: [
  { bits: 8, name: 'W05_DATA' },
  { bits: 4, name: 'W05_MODE' },
  { bits: 4, name: 'W05_FLAGS' }
], config: { bits: 16 } }`,
  `{ reg: [
  { bits: 8, name: 'W06_STATUS', type: 4 },
  { bits: 8, name: 'W06_CONTROL', type: 3 },
  { bits: 8, name: 'W06_PAYLOAD', type: 2 }
], config: { hscale: 2 } }`,
  `{ reg: [
  { bits: 1, name: 'W07_ENABLE' },
  { bits: 3, name: 'W07_MODE' },
  { bits: 4, name: 'W07_VALUE' },
  { bits: 8, name: 'W07_RESERVED' }
], config: { bits: 16 } }`,
  `{ reg: [
  { bits: 4, name: 'W08_KIND', type: 1 },
  { bits: 4, name: 'W08_INDEX', type: 2 },
  { bits: 8, name: 'W08_ADDRESS', type: 3 }
], config: { bits: 16, lanes: 2 } }`
].map(source => ({ language: "wavedrom", source }));

const mermaidHotLabels = [
  "Load Markdown",
  "Human and AI source",
  "One diagram error",
  "Theme variables",
  "Offline package",
  "Open editor",
  "Original target",
  "Document",
  "Edit M09 source",
  "Write M10 block",
  "Select M11 diagram",
  "M12 text"
];

export const DIAGRAMS = Object.freeze([
  ...mermaidSources,
  ...signalSources,
  ...registerSources
].map((diagram, index) => Object.freeze({
  id: `${diagram.language}-${String(index + 1).padStart(2, "0")}`,
  ordinal: index + 1,
  language: diagram.language,
  source: diagram.source,
  marker: diagram.source.match(/\b(M\d{2}|W\d{2})_[A-Z0-9_]+\b/)?.[0] ?? ""
})));

export const THEMES = Object.freeze({
  first: Object.freeze({
    background: "#f5f7fa",
    foreground: "#102a43",
    muted: "#486581",
    link: "#0b63ce"
  }),
  second: Object.freeze({
    background: "#141b26",
    foreground: "#f2f4f7",
    muted: "#a6b3c4",
    link: "#69a7ff"
  })
});

export function localUpdateSource(diagram) {
  if (diagram.id !== LOCAL_UPDATE_TARGET_ID) {
    throw new Error(`Unexpected local-update target: ${diagram.id}`);
  }
  return diagram.source
    .replaceAll("M07_OLD", "M07_NEW")
    .replaceAll("Original target", "Updated target");
}

export function hotUpdateSource(diagram) {
  const index = DIAGRAMS.findIndex(candidate => candidate.id === diagram.id);
  if (index < 0) {
    throw new Error(`Unknown diagram: ${diagram.id}`);
  }
  const marker = `HOT_${String(index + 1).padStart(2, "0")}`;
  let source;
  if (diagram.language === "mermaid") {
    const label = mermaidHotLabels[index];
    if (!label || !diagram.source.includes(label)) {
      throw new Error(`No hot-update label for ${diagram.id}.`);
    }
    source = diagram.source.replace(label, marker);
  } else {
    source = diagram.source.replace(diagram.marker, marker);
  }
  if (source === diagram.source || !source.includes(marker)) {
    throw new Error(`Hot-update source was not changed for ${diagram.id}.`);
  }
  return Object.freeze({ source, marker });
}

export const HOT_UPDATE_SOURCES = Object.freeze(
  DIAGRAMS.map(diagram => Object.freeze({
    id: diagram.id,
    ...hotUpdateSource(diagram)
  }))
);

export function validateFixture(diagrams = DIAGRAMS) {
  if (diagrams.length !== 20) {
    throw new Error(`Expected 20 diagrams, received ${diagrams.length}.`);
  }
  if (new Set(diagrams.map(diagram => diagram.id)).size !== diagrams.length) {
    throw new Error("Diagram IDs must be unique.");
  }
  if (new Set(diagrams.map(diagram => diagram.source)).size !== diagrams.length) {
    throw new Error("Diagram sources must be unique.");
  }
  if (diagrams.some(diagram => !diagram.marker)) {
    throw new Error("Every diagram must contain a visible validation marker.");
  }

  const mermaid = diagrams.filter(diagram => diagram.language === "mermaid");
  const wavedrom = diagrams.filter(diagram => diagram.language === "wavedrom");
  const signal = wavedrom.filter(diagram => /\bsignal\s*:/.test(diagram.source));
  const registers = wavedrom.filter(diagram => /\breg\s*:/.test(diagram.source));
  if (
    mermaid.length !== 12 ||
    wavedrom.length !== 8 ||
    signal.length !== 4 ||
    registers.length !== 4
  ) {
    throw new Error(
      `Expected 12 Mermaid, 4 WaveDrom signal and 4 WaveDrom reg diagrams; ` +
      `received ${mermaid.length}, ${signal.length}, ${registers.length}.`
    );
  }
  return { mermaid: mermaid.length, signal: signal.length, register: registers.length };
}
