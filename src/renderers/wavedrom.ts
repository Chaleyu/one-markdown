import JSON5 from "json5";
import * as onml from "onml";
import * as wavedrom from "wavedrom";
import defaultSkin from "wavedrom/skins/default.js";

import {
  isolateSvgIds,
  renderCachedDiagram,
  type DiagramRenderOptions,
  type DiagramRenderResult,
  type DiagramTheme
} from "./diagram-core";

export const WAVEDROM_VERSION = "3.5.0";
const lightWaveTheme = {
  background: "#ffffff",
  foreground: "#1f2328",
  line: "#1f2328",
  muted: "#59636e",
  grid: "#888888",
  accent: "#0969da",
  surface: "#f6f8fa",
  "gap-background": "#ffffffd1",
  "bus-text": "#111827",
  font: "sans-serif"
} as const;
const wavedromBusFills: Readonly<Record<string, string>> = {
  s8: "#ffffb4",
  s9: "#ffe0b9",
  s10: "#b9e0ff",
  s11: "#ccfdfe",
  s12: "#cdfdc5",
  s13: "#f0c1fb",
  s14: "#f5c2c0"
};

export function renderWaveDrom(
  source: string,
  options: DiagramRenderOptions
): DiagramRenderResult {
  return renderCachedDiagram("wavedrom", source, options, renderWaveDromSvg);
}

function renderWaveDromSvg(
  source: string,
  idPrefix: string,
  theme: DiagramTheme,
  ordinal: number
): string {
  const parsed: unknown = JSON5.parse(source);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("WaveDrom source must be a JSON5 object.");
  }

  const diagram = parsed as Record<string, unknown>;
  const hasSignal = Array.isArray(diagram.signal) && diagram.signal.length > 0;
  const hasRegister = Array.isArray(diagram.reg) && diagram.reg.length > 0;
  if (!hasSignal && !hasRegister) {
    throw new Error(
      "WaveDrom source must contain a non-empty signal or reg array."
    );
  }

  const tree = wavedrom.renderAny(
    Math.max(0, Math.trunc(ordinal)),
    diagram,
    defaultSkin
  );
  const svg = onml.s(tree);
  if (typeof svg !== "string" || !svg) {
    throw new Error("WaveDrom returned no SVG output.");
  }
  const isolated = isolateSvgIds(svg, `${idPrefix}-wavedrom`);
  const rooted = ensureSvgRootId(
    isolated,
    `${idPrefix}-wavedrom-root`
  );
  return themeWaveDromSvg(rooted, theme);
}

function themeWaveDromSvg(svg: string, theme: DiagramTheme): string {
  const rootId = svg.match(/^<svg\b[^>]*\bid="([^"]+)"/i)?.[1];
  if (!rootId) {
    return svg;
  }

  const rootSelector = `#${rootId}`;
  const value = (name: keyof typeof lightWaveTheme): string =>
    theme === "light" ? lightWaveTheme[name] : `var(--mde-wavedrom-${name})`;
  const themeCss = scopeCss(`
text { fill: ${value("foreground")}; font-family: ${value("font")}; }
.muted { fill: ${value("muted")}; }
.info { fill: ${value("accent")}; }
[stroke="black"], [stroke="#000"], [stroke="#000000"] { stroke: ${value("line")} !important; }
[fill="black"], [fill="#000"], [fill="#000000"] { fill: ${value("line")} !important; }
.s1, .s2, .s3, .s4 { stroke: ${value("line")} !important; }
.s3, .s4 { color: ${value("line")}; }
.s5 { fill: ${value("surface")} !important; }
.s6 { fill: ${value("line")} !important; }
.s7 { fill: ${value("background")} !important; }
g[id*="wavelane_draw_"] > text { fill: ${value("bus-text")}; }
`, rootSelector);

  const styleMatch = svg.match(/<style\b[^>]*>([\s\S]*?)<\/style>/i);
  let withScopedStyle = styleMatch
    ? svg.replace(
        styleMatch[0],
        styleMatch[0].replace(
          styleMatch[1] ?? "",
          `${scopeCss(styleMatch[1] ?? "", rootSelector)}${themeCss}`
        )
      )
    : insertAfterSvgRoot(
        svg,
        `<style type="text/css">${themeCss}</style>`
      );

  if (!/\bdata-mde-background\b/i.test(withScopedStyle)) {
    withScopedStyle = insertAfterSvgRoot(
      withScopedStyle,
      `<rect data-mde-background="true" width="100%" height="100%" fill="${value("background")}"/>`
    );
  }

  const themed = withScopedStyle
    .replaceAll(
      'style="stroke:none;fill:white"',
      `style="stroke:none;fill:${value("background")}"`
    )
    .replaceAll(
      'style="stroke:#888;stroke-width:0.5;stroke-dasharray:1,3"',
      `style="stroke:${value("grid")};stroke-width:0.5;stroke-dasharray:1,3"`
    )
    .replaceAll(
      'style="fill:#FFF;"',
      `style="fill:${value("surface")};"`
    )
    .replaceAll(
      'style="fill:#ffffffcc;stroke:none"',
      `style="fill:${value("gap-background")};stroke:none"`
    )
    .replaceAll(
      'style="stroke:#000;stroke-width:1px"',
      `style="stroke:${value("line")};stroke-width:1px"`
    )
    .replaceAll(
      'style="fill:none;stroke:#000;stroke-width:1px"',
      `style="fill:none;stroke:${value("line")};stroke-width:1px"`
    )
    .replaceAll(
      'style="stroke:#000000"',
      `style="stroke:${value("line")}"`
    )
    .replaceAll(
      'style="stroke:none;fill:#000000"',
      `style="stroke:none;fill:${value("line")}"`
    )
    .replace(
      /\s+fill="#000"/gi,
      ` fill="${value("foreground")}"`
    );
  return inlineWaveClassStyles(themed, theme);
}

function ensureSvgRootId(svg: string, id: string): string {
  if (/^<svg\b[^>]*\bid="[^"]+"/i.test(svg)) {
    return svg;
  }
  return svg.replace(/^<svg\b/i, `<svg id="${id}"`);
}

function insertAfterSvgRoot(svg: string, content: string): string {
  const opening = svg.match(/^<svg\b[^>]*>/i)?.[0];
  return opening ? svg.replace(opening, `${opening}${content}`) : svg;
}

function inlineWaveClassStyles(
  svg: string,
  theme: DiagramTheme
): string {
  // <use> glyphs are rendered through a shadow tree, where selectors that
  // depend on the outer SVG root do not match. Carry each skin class'
  // declarations on the referenced element so cloned glyphs keep them.
  const value = (name: keyof typeof lightWaveTheme): string =>
    theme === "light" ? lightWaveTheme[name] : `var(--mde-wavedrom-${name})`;
  return svg.replace(
    /<([A-Za-z][\w:-]*)\b([^>]*\bclass="([^"]+)"[^>]*)>/g,
    (element, _tag: string, attributes: string, classValue: string) => {
      const declaration = classValue
        .split(/\s+/)
        .map(classToken => waveClassDeclarations(
          classToken,
          value
        ))
        .filter(Boolean)
        .join("");
      if (!declaration) {
        return element;
      }
      const existingStyle = attributes.match(/\bstyle="([^"]*)"/);
      if (existingStyle) {
        return element.replace(
          existingStyle[0],
          `style="${existingStyle[1] ?? ""};${declaration}"`
        );
      }
      if (element.endsWith("/>")) {
        return `${element.slice(0, -2)} style="${declaration}" />`;
      }
      return element.replace(/>$/, ` style="${declaration}">`);
    }
  );
}

function waveClassDeclarations(
  classToken: string,
  value: (name: keyof typeof lightWaveTheme) => string
): string {
  const line = value("line");
  if (classToken === "s1") {
    return `fill:none;stroke:${line};stroke-width:1;stroke-linecap:round;stroke-linejoin:miter;stroke-miterlimit:4;stroke-opacity:1;stroke-dasharray:none;`;
  }
  if (classToken === "s2") {
    return `fill:none;stroke:${line};stroke-width:0.5;stroke-linecap:round;stroke-linejoin:miter;stroke-miterlimit:4;stroke-opacity:1;stroke-dasharray:none;`;
  }
  if (classToken === "s3" || classToken === "s4") {
    const dash = classToken === "s3" ? "1, 3" : "none";
    return `color:${line};fill:none;stroke:${line};stroke-width:1;stroke-linecap:round;stroke-linejoin:miter;stroke-miterlimit:4;stroke-opacity:1;stroke-dasharray:${dash};`;
  }
  if (classToken === "s5") {
    return `fill:${value("surface")};stroke:none;`;
  }
  if (classToken === "s6") {
    return `fill:${line};fill-opacity:1;stroke:none;`;
  }
  if (classToken === "s7") {
    return `color:${value("bus-text")};fill:${value("background")};fill-opacity:1;fill-rule:nonzero;stroke:none;`;
  }
  const busFill = wavedromBusFills[classToken];
  if (busFill) {
    return `color:${value("bus-text")};fill:${busFill};fill-opacity:1;fill-rule:nonzero;stroke:none;`;
  }
  if (classToken === "s15") {
    return "fill:#0041c4;fill-opacity:1;stroke:none;";
  }
  if (classToken === "s16") {
    return "fill:none;stroke:#0041c4;stroke-width:1;stroke-linecap:round;stroke-linejoin:miter;stroke-miterlimit:4;stroke-opacity:1;stroke-dasharray:none;";
  }
  return "";
}

function scopeCss(css: string, rootSelector: string): string {
  return css.replace(
    /([^{}]+)\{([^{}]*)\}/g,
    (_rule, selectors: string, declarations: string) => {
      const scopedSelectors = selectors
        .split(",")
        .map(selector => `${rootSelector} ${selector.trim()}`)
        .join(", ");
      return `${scopedSelectors}{${declarations}}`;
    }
  );
}
