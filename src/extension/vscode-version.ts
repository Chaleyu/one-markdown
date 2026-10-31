export const MINIMUM_VSCODE_VERSION = "1.144.0";

export interface ParsedVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

export function parseVSCodeVersion(version: string): ParsedVersion | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(version.trim());
  if (!match) {
    return undefined;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3])
  };
}

export function isVSCodeVersionSupported(
  version: string,
  minimum = MINIMUM_VSCODE_VERSION
): boolean {
  const actual = parseVSCodeVersion(version);
  const required = parseVSCodeVersion(minimum);
  if (!actual || !required) {
    return false;
  }
  if (actual.major !== required.major) {
    return actual.major > required.major;
  }
  if (actual.minor !== required.minor) {
    return actual.minor > required.minor;
  }
  return actual.patch >= required.patch;
}
