import type { TypstRuntimeAssetPaths } from "./types";

export const TYPST_PACKAGE_VERSION = "0.7.0";
export const TYPST_WEB_COMPILER_VERSION = "0.7.0";

export const DEFAULT_TYPST_ASSETS: Readonly<TypstRuntimeAssetPaths> = {
  compilerWasm: "assets/typst/typst-compiler.wasm",
  bodyFont: "assets/fonts/NotoSansSC-Regular.otf",
  mathFont: "assets/fonts/NotoSansMath-Regular.ttf",
  monoFont: "assets/fonts/JetBrainsMono-Regular.ttf",
  bodyFontFamily: "Noto Sans SC",
  mathFontFamily: "Noto Sans Math"
};

export const MAX_TYPST_SOURCE_BYTES = 2 * 1024 * 1024;
export const MAX_TYPST_OUTPUT_BYTES = 64 * 1024 * 1024;
