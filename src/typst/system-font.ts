import { readFile } from "node:fs/promises";
import { win32 } from "node:path";

import { TypstCompileError } from "./types";

// Use only known host font locations, never paths supplied by a document.
export function systemFontPaths(platform = process.platform): string[] {
  if (platform === "darwin") {
    return [
      "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
      "/System/Library/Fonts/Hiragino Sans GB.ttc",
      "/System/Library/Fonts/STHeiti Light.ttc"
    ];
  }
  if (platform === "win32") {
    const root = process.env.SystemRoot || "C:\\Windows";
    return ["msyh.ttc", "simsun.ttc"].map(file => win32.join(root, "Fonts", file));
  }
  return [
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/google-noto-sans-cjk-fonts/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc"
  ];
}

export async function readSystemFont(paths = systemFontPaths()): Promise<Uint8Array | undefined> {
  for (const path of paths) {
    try {
      const data = await readFile(path);
      if (data.length) return data;
    } catch (error) {
      if (!["ENOENT", "EACCES", "EPERM"].includes((error as NodeJS.ErrnoException).code ?? "")) {
        throw error;
      }
    }
  }
  return undefined;
}

export function checkBodyFont(source: string, available: boolean): void {
  if (!available && /[\p{Script=Han}\u3000-\u303f\uff01-\uff60]/u.test(source)) {
    throw new TypstCompileError(
      "Chinese PDF output requires a system font on the VS Code extension host. " +
      "Install a supported font and reload the window. Checked: " + systemFontPaths().join(", ")
    );
  }
}
