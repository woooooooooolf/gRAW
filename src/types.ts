export const STORAGE_FORMATS = [
  "unpacked8",
  "unpacked16",
  "mipi10",
  "mipi12",
  "mipi14",
] as const;
export type StorageFormat = (typeof STORAGE_FORMATS)[number];

export const CFA_PATTERNS = [
  "mono",
  "rggb",
  "grbg",
  "gbrg",
  "bggr",
  "quadRggb",
  "quadGrbg",
  "quadGbrg",
  "quadBggr",
] as const;
export type CfaPattern = (typeof CFA_PATTERNS)[number];

export const MONOCHROME_TEST_PATTERNS = [
  "fixed",
  "horizontalGradient",
  "verticalGradient",
  "graySteps",
  "checkerboard",
  "randomNoise",
  "black",
  "white",
] as const;

export const COLOR_TEST_PATTERNS = ["colorBars", "colorGradient", "rgbGradient"] as const;

export type TestPattern =
  | (typeof MONOCHROME_TEST_PATTERNS)[number]
  | (typeof COLOR_TEST_PATTERNS)[number];
export type Endianness = "little" | "big";
export type BitAlignment = "lsb" | "msb";

export interface PixelValues {
  mono: number;
  r: number;
  gr: number;
  gb: number;
  b: number;
}

export interface RawConfig {
  width: number;
  height: number;
  bitDepth: number;
  storageFormat: StorageFormat;
  endianness: Endianness;
  bitAlignment: BitAlignment;
  cfaPattern: CfaPattern;
  testPattern: TestPattern;
  pixelValues: PixelValues;
  graySteps: number;
  checkerSize: number;
  noiseSeed: number;
  rowAlignment: number;
  frameAlignment: number;
  fileOffset: number;
  offsetFill: number;
  rowPaddingFill: number;
  framePaddingFill: number;
  frameCount: number;
}

interface Layout<Bytes extends number | bigint> {
  maxValue: number;
  rowPayload: Bytes;
  rowStride: Bytes;
  rowPadding: Bytes;
  frameData: Bytes;
  frameStride: Bytes;
  framePadding: Bytes;
  totalSize: Bytes;
}

export type FrameLayout = Layout<number>;
export type LocalLayout = Layout<bigint>;

export interface GenerationProgress {
  stage: "preparing" | "offset" | "pixels" | "framePadding" | "finalizing";
  bytesWritten: number;
  totalBytes: number;
  currentFrame: number;
  frameCount: number;
  elapsedMs: number;
}

export interface GenerationResult {
  outputPath: string;
  totalBytes: number;
  elapsedMs: number;
}

export type Language = "zh-CN" | "en-US";
export type ThemeId =
  | "deep-sea"
  | "obsidian-violet"
  | "deep-space"
  | "glacier"
  | "mist-violet"
  | "clear-sky";
export type FontSize = "standard" | "comfortable" | "large";
