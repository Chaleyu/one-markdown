import type Token from "markdown-it/lib/token.mjs";
import { headingsFromTokens } from "../document/toc";

export interface ChapterTargets {
  readonly start: string;
  readonly headings: Map<number, string>;
  readonly fragments: Map<string, string>;
}

// The URL is only a lookup key for selected chapters. Never read another file
// or put a user-supplied path or fragment directly in a Typst label.
function chapterKey(uri: URL) {
  const path = decodeURIComponent(uri.pathname);
  return uri.protocol + "//" + uri.host +
    (process.platform === "win32" && uri.protocol === "file:" ? path.toLowerCase() : path);
}

export class ChapterLinks {
  private readonly chapters = new Map<string, ChapterTargets>();

  add(uri: string, prefix: string, tokens: Token[], equations: readonly { id: string }[]) {
    const targets: ChapterTargets = {
      start: prefix + "start", headings: new Map(), fragments: new Map()
    };
    for (const heading of headingsFromTokens(tokens)) {
      const label = prefix + "heading-" + heading.line;
      targets.headings.set(heading.line, label);
      targets.fragments.set(heading.slug, label);
    }
    for (const item of equations) targets.fragments.set(item.id, prefix + item.id);
    this.chapters.set(chapterKey(new URL(uri)), targets);
    return targets;
  }

  resolve(from: string, href: string): string | undefined {
    if (!href || /^(?:[a-z][\w+.-]*:|[/\\])/i.test(href)) return;
    const query = href.indexOf("?");
    if (query >= 0 && !href.slice(0, query).includes("#")) return;
    try {
      const uri = new URL(href, from);
      const target = this.chapters.get(chapterKey(uri));
      if (!uri.hash) return target?.start;
      if (!target) return;
      const id = decodeURIComponent(uri.hash.slice(1));
      return target.fragments.get(id) ?? target.fragments.get(id.normalize("NFKC").toLowerCase());
    } catch {
      return;
    }
  }
}
