import {
  type CfaPattern,
  COLOR_TEST_PATTERNS,
  type LocalLayout,
  MONOCHROME_TEST_PATTERNS,
  type PixelValues,
  type RawConfig,
  type StorageFormat,
  type TestPattern,
} from "./types.ts";

export { COLOR_TEST_PATTERNS, MONOCHROME_TEST_PATTERNS };

export const DEFAULT_CONFIG: RawConfig = {
  width: 1920,
  height: 1080,
  bitDepth: 10,
  storageFormat: "mipi10",
  endianness: "little",
  bitAlignment: "lsb",
  cfaPattern: "rggb",
  testPattern: "fixed",
  pixelValues: {
    mono: 512,
    r: 1023,
    gr: 512,
    gb: 512,
    b: 128,
  },
  graySteps: 16,
  checkerSize: 64,
  noiseSeed: 20260725,
  rowAlignment: 1,
  frameAlignment: 1,
  fileOffset: 0,
  offsetFill: 0,
  rowPaddingFill: 0,
  framePaddingFill: 0,
  frameCount: 1,
};

export const CONFIG_LIMITS = {
  dimension: 1_000_000,
  frameCount: 1_000_000,
  rowAlignment: 1_048_576,
  frameAlignment: 1_073_741_824,
  fileOffset: Number.MAX_SAFE_INTEGER,
  checkerSize: 0xffff_ffff,
  noiseSeed: Number.MAX_SAFE_INTEGER,
} as const;

export const BIT_DEPTHS = Array.from({ length: 9 }, (_, index) => index + 8);

export const TEST_PATTERNS: readonly TestPattern[] = [
  ...MONOCHROME_TEST_PATTERNS,
  ...COLOR_TEST_PATTERNS,
];

export interface TestPatternGroup {
  id: "monochrome" | "color";
  patterns: readonly TestPattern[];
}

const MONOCHROME_GROUP: TestPatternGroup = {
  id: "monochrome",
  patterns: MONOCHROME_TEST_PATTERNS,
};
const COLOR_GROUP: TestPatternGroup = {
  id: "color",
  patterns: COLOR_TEST_PATTERNS,
};

export function testPatternGroupsFor(cfaPattern: CfaPattern): readonly TestPatternGroup[] {
  return cfaPattern === "mono" ? [MONOCHROME_GROUP] : [MONOCHROME_GROUP, COLOR_GROUP];
}

export function testPatternsFor(cfaPattern: CfaPattern): readonly TestPattern[] {
  return cfaPattern === "mono" ? MONOCHROME_TEST_PATTERNS : TEST_PATTERNS;
}

export function withCfaPattern(config: RawConfig, cfaPattern: CfaPattern): RawConfig {
  const supportedPatterns = testPatternsFor(cfaPattern);
  return {
    ...config,
    cfaPattern,
    testPattern: supportedPatterns.includes(config.testPattern)
      ? config.testPattern
      : "graySteps",
  };
}

export function bitDepthsFor(format: StorageFormat): number[] {
  switch (format) {
    case "unpacked8":
      return [8];
    case "unpacked16":
      return BIT_DEPTHS;
    case "mipi10":
      return [10];
    case "mipi12":
      return [12];
    case "mipi14":
      return [14];
  }
}

export function withStorageFormat(config: RawConfig, storageFormat: StorageFormat): RawConfig {
  const depths = bitDepthsFor(storageFormat);
  const bitDepth = depths.includes(config.bitDepth) ? config.bitDepth : depths[0];
  return clampPixelValues({ ...config, storageFormat, bitDepth });
}

export function withBitDepth(config: RawConfig, bitDepth: number): RawConfig {
  return clampPixelValues({ ...config, bitDepth });
}

export function maxValue(bitDepth: number): number {
  return bitDepth === 16 ? 65535 : 2 ** bitDepth - 1;
}

export function clampPixelValues(config: RawConfig): RawConfig {
  const maximum = maxValue(config.bitDepth);
  const clamp = (value: number) => Math.min(maximum, Math.max(0, Math.trunc(value)));
  return {
    ...config,
    pixelValues: {
      mono: clamp(config.pixelValues.mono),
      r: clamp(config.pixelValues.r),
      gr: clamp(config.pixelValues.gr),
      gb: clamp(config.pixelValues.gb),
      b: clamp(config.pixelValues.b),
    },
  };
}

export function calculateLayout(config: RawConfig): LocalLayout {
  const width = BigInt(config.width);
  const rowPayload = (() => {
    switch (config.storageFormat) {
      case "unpacked8":
        return width;
      case "unpacked16":
        return width * 2n;
      case "mipi10":
        return (width / 4n) * 5n;
      case "mipi12":
        return (width / 2n) * 3n;
      case "mipi14":
        return (width / 4n) * 7n;
    }
  })();
  const rowStride = alignUp(rowPayload, BigInt(config.rowAlignment));
  const frameData = rowStride * BigInt(config.height);
  const frameStride = alignUp(frameData, BigInt(config.frameAlignment));
  return {
    maxValue: maxValue(config.bitDepth),
    rowPayload,
    rowStride,
    rowPadding: rowStride - rowPayload,
    frameData,
    frameStride,
    framePadding: frameStride - frameData,
    totalSize: BigInt(config.fileOffset) + frameStride * BigInt(config.frameCount),
  };
}

export function channelsFor(cfa: CfaPattern): readonly (keyof PixelValues)[] {
  return cfa === "mono" ? ["mono"] : ["r", "gr", "gb", "b"];
}

// Rust deserializes every field before it validates the active pattern.
// Keep the user's editor state intact and use valid placeholders only on the wire.
function generationConfig(editor: RawConfig): RawConfig {
  const pixelValues: PixelValues = { mono: 0, r: 0, gr: 0, gb: 0, b: 0 };
  if (editor.testPattern === "fixed") {
    for (const key of channelsFor(editor.cfaPattern)) {
      pixelValues[key] = editor.pixelValues[key];
    }
  }
  return {
    ...editor,
    pixelValues,
    graySteps: editor.testPattern === "graySteps" ? editor.graySteps : 2,
    checkerSize: editor.testPattern === "checkerboard" ? editor.checkerSize : 1,
    noiseSeed: editor.testPattern === "randomNoise" ? editor.noiseSeed : 0,
  };
}

type RangeCode = "positiveInteger" | "nonNegativeInteger" | "stepsRange" | "pixelRange";

export type ConfigIssue =
  | { code: RangeCode; min: number; max: number }
  | {
      code:
        | "invalidDepth"
        | "widthMultiple4"
        | "widthMultiple2"
        | "patternCfaMismatch"
        | "sizeOverflow";
    };

export interface ConfigEvaluation {
  effectiveConfig: RawConfig;
  errors: Record<string, ConfigIssue>;
  layout: LocalLayout | null;
}

export function evaluateConfig(editor: RawConfig): ConfigEvaluation {
  const config = generationConfig(editor);
  const errors: Record<string, ConfigIssue> = {};

  function integerRange(
    key: string,
    value: number,
    min: number,
    max: number,
    code: RangeCode = min === 0 ? "nonNegativeInteger" : "positiveInteger",
  ) {
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      errors[key] = { code, min, max };
    }
  }

  integerRange("width", config.width, 1, CONFIG_LIMITS.dimension);
  integerRange("height", config.height, 1, CONFIG_LIMITS.dimension);
  integerRange("frameCount", config.frameCount, 1, CONFIG_LIMITS.frameCount);
  integerRange("rowAlignment", config.rowAlignment, 1, CONFIG_LIMITS.rowAlignment);
  integerRange("frameAlignment", config.frameAlignment, 1, CONFIG_LIMITS.frameAlignment);
  integerRange("fileOffset", config.fileOffset, 0, CONFIG_LIMITS.fileOffset);

  if (!bitDepthsFor(config.storageFormat).includes(config.bitDepth)) {
    errors.bitDepth = { code: "invalidDepth" };
  }
  if (!errors.width) {
    switch (config.storageFormat) {
      case "mipi10":
      case "mipi14":
        if (config.width % 4 !== 0) errors.width = { code: "widthMultiple4" };
        break;
      case "mipi12":
        if (config.width % 2 !== 0) errors.width = { code: "widthMultiple2" };
        break;
    }
  }
  if (!testPatternsFor(config.cfaPattern).includes(config.testPattern)) {
    errors.testPattern = { code: "patternCfaMismatch" };
  }
  integerRange("graySteps", config.graySteps, 2, 256, "stepsRange");
  integerRange("checkerSize", config.checkerSize, 1, CONFIG_LIMITS.checkerSize);
  integerRange("noiseSeed", config.noiseSeed, 0, CONFIG_LIMITS.noiseSeed);

  const maxPixelValue = maxValue(config.bitDepth);
  for (const [key, value] of Object.entries(config.pixelValues)) {
    integerRange(`pixelValues.${key}`, value, 0, maxPixelValue, "pixelRange");
  }
  for (const key of ["offsetFill", "rowPaddingFill", "framePaddingFill"] as const) {
    integerRange(key, config[key], 0, 255);
  }

  let layout: LocalLayout | null = null;
  if (Object.keys(errors).length === 0) {
    layout = calculateLayout(config);
    if (layout.totalSize > 18_446_744_073_709_551_615n) {
      errors.totalSize = { code: "sizeOverflow" };
      layout = null;
    }
  }
  return { effectiveConfig: config, errors, layout };
}

export function validateConfig(config: RawConfig): Record<string, string> {
  const { errors } = evaluateConfig(config);
  return Object.fromEntries(
    Object.entries(errors).map(([field, issue]) => [field, issue.code]),
  );
}

function alignUp(value: bigint, alignment: bigint): bigint {
  if (alignment <= 0n) return value;
  const remainder = value % alignment;
  return remainder === 0n ? value : value + alignment - remainder;
}

export function formatBytes(bytes: bigint | number, locale = "zh-CN"): string {
  const value = typeof bytes === "bigint" ? Number(bytes) : bytes;
  if (!Number.isFinite(value)) return "—";
  const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  let scaled = value;
  let index = 0;
  while (scaled >= 1024 && index < units.length - 1) {
    scaled /= 1024;
    index += 1;
  }
  const digits = index === 0 ? 0 : scaled >= 100 ? 1 : 2;
  return `${scaled.toLocaleString(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })} ${units[index]}`;
}

export function formatInteger(value: bigint | number, locale = "zh-CN") {
  return value.toLocaleString(locale);
}

export function formatDuration(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return "—";
  const totalSeconds = Math.round(milliseconds / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function hexByte(value: number): string {
  return `0x${Math.max(0, Math.min(255, value)).toString(16).padStart(2, "0").toUpperCase()}`;
}

export function defaultFileName(config: RawConfig) {
  return `gRAW_${config.width}x${config.height}_${cfaLabel(config.cfaPattern)}_${config.bitDepth}bit_${storageLabel(config.storageFormat)}.raw`;
}

export function storageLabel(value: StorageFormat) {
  return value.replace("unpacked", "Unpacked").replace("mipi", "MIPI");
}

export function cfaLabel(value: CfaPattern) {
  if (value === "mono") return "Mono";
  if (value.startsWith("quad")) return `Quad ${value.slice(4).toUpperCase()}`;
  return value.toUpperCase();
}
