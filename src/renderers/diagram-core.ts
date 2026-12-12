export const MAX_DIAGRAM_SOURCE_LENGTH = 100_000;

export type DiagramLanguage = "mermaid" | "wavedrom";
export type DiagramTheme = "host" | "light";

export type DiagramRenderResult =
  | {
      readonly ok: true;
      readonly language: DiagramLanguage;
      readonly svg: string;
    }
  | {
      readonly ok: false;
      readonly language: DiagramLanguage;
      readonly message: string;
    };

export interface DiagramRenderOptions {
  /** A stable, caller-owned prefix used to isolate SVG fragment IDs. */
  readonly idPrefix: string;
  /** WaveDrom's layout index. Callers should use document-local unique values. */
  readonly ordinal?: number;
  /** Host inherits VS Code CSS variables; light materializes a standalone palette. */
  readonly theme?: DiagramTheme;
}

interface CacheEntry {
  readonly result: DiagramRenderResult;
  readonly createdAt: number;
}

const cache = new Map<string, CacheEntry>();
const CACHE_LIMIT = 64;
const RETENTION_MS = 5 * 60 * 1000;
const CSS_IDENTIFIER = /[^a-zA-Z0-9_-]/g;

export function renderCachedDiagram(
  language: DiagramLanguage,
  source: string,
  options: DiagramRenderOptions,
  renderSvg: (source: string, idPrefix: string, theme: DiagramTheme, ordinal: number) => string
): DiagramRenderResult {
  const normalizedSource = source.trim();
  const idPrefix = normalizeIdPrefix(options.idPrefix);
  const key = [
    language,
    idPrefix,
    String(options.ordinal ?? 0),
    options.theme ?? "host",
    normalizedSource
  ].join("\u0000");
  const now = Date.now();
  const hit = cache.get(key);

  if (hit && now - hit.createdAt < RETENTION_MS) {
    cache.delete(key);
    cache.set(key, hit);
    return hit.result;
  }

  let result: DiagramRenderResult;
  if (!normalizedSource) {
    result = {
      ok: false,
      language,
      message: "The diagram source is empty."
    };
  } else if (normalizedSource.length > MAX_DIAGRAM_SOURCE_LENGTH) {
    result = {
      ok: false,
      language,
      message: `The diagram source exceeds ${MAX_DIAGRAM_SOURCE_LENGTH.toLocaleString()} characters.`
    };
  } else {
    try {
      const svg = renderSvg(
        normalizedSource,
        idPrefix,
        options.theme ?? "host",
        options.ordinal ?? 0
      );
      result = {
        ok: true,
        language,
        svg: sanitizeSvg(svg)
      };
    } catch (error) {
      result = {
        ok: false,
        language,
        message: error instanceof Error ? error.message : String(error)
      };
    }
  }

  cache.set(key, { result, createdAt: now });
  trimCache();
  return result;
}

function normalizeIdPrefix(value: string): string {
  const normalized = value.replace(CSS_IDENTIFIER, "-").replace(/^-+|-+$/g, "");
  return normalized || "mde-diagram";
}

export function isolateSvgIds(svg: string, prefix: string): string {
  const ids = new Set<string>();
  for (const match of svg.matchAll(/\bid="([^"]+)"/g)) {
    const id = match[1];
    if (id) {
      ids.add(id);
    }
  }

  let output = svg;
  for (const id of ids) {
    const escapedId = escapeRegExp(id);
    output = output
      .replace(new RegExp(`\\bid="${escapedId}"`, "g"), `id="${prefix}-${id}"`)
      .replace(new RegExp(`url\\(#${escapedId}\\)`, "g"), `url(#${prefix}-${id})`)
      .replace(new RegExp(`href="#${escapedId}"`, "g"), `href="#${prefix}-${id}"`);
  }
  return output;
}

function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*"[^"]*"/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*'[^']*'/gi, "")
    .replace(/\s+(?:href|xlink:href)\s*=\s*(["'])\s*javascript:[\s\S]*?\1/gi, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function trimCache(): void {
  const cutoff = Date.now() - RETENTION_MS;
  for (const [key, entry] of cache) {
    if (entry.createdAt < cutoff) {
      cache.delete(key);
    }
  }
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    cache.delete(oldest);
  }
}
