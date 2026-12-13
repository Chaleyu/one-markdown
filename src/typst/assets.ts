import type { TypstRuntimeAssetPaths } from "./types";

export const DEFAULT_TYPST_ASSETS: Readonly<TypstRuntimeAssetPaths> = {
  mathFont: "assets/fonts/NotoSansMath-Regular.ttf",
  monoFont: "assets/fonts/JetBrainsMono-Regular.ttf",
  mathFontFamily: "Noto Sans Math"
};

export const MAX_TYPST_SOURCE_BYTES = 16 * 1024 * 1024;
export const MAX_TYPST_OUTPUT_BYTES = 64 * 1024 * 1024;
