import assert from "node:assert/strict";
import test from "node:test";
import {
  CONFIG_LIMITS,
  DEFAULT_CONFIG,
  defaultFileName,
  evaluateConfig,
  validateConfig,
  withCfaPattern,
  withStorageFormat,
} from "../src/config.ts";

test("only the current fixed CFA's channels constrain the generated image", () => {
  const config = {
    ...DEFAULT_CONFIG,
    pixelValues: { mono: 42, r: 1024, gr: 3, gb: 4, b: 5 },
  };
  assert.equal(validateConfig(config)["pixelValues.r"], "pixelRange");
  assert.equal(evaluateConfig(config).layout, null);
  const mono = evaluateConfig(withCfaPattern(config, "mono"));
  assert.ok(mono.layout);
  assert.deepEqual(mono.effectiveConfig.pixelValues, { mono: 42, r: 0, gr: 0, gb: 0, b: 0 });
  const black = evaluateConfig({ ...config, testPattern: "black" });
  assert.deepEqual(black.errors, {});
  assert.ok(black.layout);
  assert.deepEqual(black.effectiveConfig.pixelValues, { mono: 0, r: 0, gr: 0, gb: 0, b: 0 });
  assert.equal(config.pixelValues.r, 1024);
  assert.equal(validateConfig(config)["pixelValues.r"], "pixelRange");
});

test("switching patterns strips inactive values before Rust deserializes the request", () => {
  const config = {
    ...DEFAULT_CONFIG,
    testPattern: "white",
    graySteps: 65536,
    checkerSize: 2 ** 32,
    noiseSeed: Number.POSITIVE_INFINITY,
    pixelValues: { ...DEFAULT_CONFIG.pixelValues, mono: 65536 },
  };
  const { effectiveConfig, layout, errors } = evaluateConfig(config);
  assert.deepEqual(errors, {});
  assert.ok(layout);
  assert.deepEqual(JSON.parse(JSON.stringify(effectiveConfig)), effectiveConfig);
  assert.equal(effectiveConfig.graySteps, 2);
  assert.equal(effectiveConfig.checkerSize, 1);
  assert.equal(effectiveConfig.noiseSeed, 0);
  assert.equal(effectiveConfig.pixelValues.mono, 0);
  for (const [testPattern, field] of [
    ["graySteps", "graySteps"],
    ["checkerboard", "checkerSize"],
    ["randomNoise", "noiseSeed"],
  ]) {
    const active = evaluateConfig({ ...config, testPattern });
    assert.equal(active.layout, null);
    assert.ok(active.errors[field]);
    assert.equal(active.effectiveConfig[field], config[field]);
  }
  const fixed = evaluateConfig({ ...config, testPattern: "fixed" });
  assert.ok(fixed.layout);
  assert.equal(fixed.effectiveConfig.pixelValues.mono, 0);
  assert.equal(fixed.effectiveConfig.pixelValues.r, DEFAULT_CONFIG.pixelValues.r);
});

test("range errors take precedence over alignment and report the actual limits", () => {
  const { errors, layout } = evaluateConfig({
    ...DEFAULT_CONFIG,
    width: CONFIG_LIMITS.dimension + 1,
    rowPaddingFill: 256,
  });
  assert.equal(layout, null);
  assert.equal(errors.width.code, "positiveInteger");
  assert.equal(errors.width.min, 1);
  assert.equal(errors.width.max, CONFIG_LIMITS.dimension);
  assert.equal(errors.rowPaddingFill.min, 0);
  assert.equal(errors.rowPaddingFill.max, 255);
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, width: 3 }).width, "widthMultiple4");
  const mipi12 = withStorageFormat(DEFAULT_CONFIG, "mipi12");
  assert.equal(validateConfig({ ...mipi12, width: 3 }).width, "widthMultiple2");
});

test("a valid snapshot retains maximum active values and exact layout beyond 2^53", () => {
  const config = {
    ...DEFAULT_CONFIG,
    width: 4,
    height: 2,
    frameCount: 2,
    rowAlignment: 8,
    frameAlignment: 32,
    testPattern: "randomNoise",
    noiseSeed: CONFIG_LIMITS.noiseSeed,
    fileOffset: CONFIG_LIMITS.fileOffset,
  };
  const { errors, layout, effectiveConfig } = evaluateConfig(config);
  assert.deepEqual(errors, {});
  assert.equal(effectiveConfig.noiseSeed, CONFIG_LIMITS.noiseSeed);
  assert.equal(layout.totalSize, 9_007_199_254_740_991n + 64n);
  assert.equal(layout.rowPayload, 5n);
  assert.equal(layout.rowPadding, 3n);
  assert.equal(layout.framePadding, 16n);
});

test("default filenames retain the desktop labels", () => {
  assert.equal(defaultFileName(DEFAULT_CONFIG), "gRAW_1920x1080_RGGB_10bit_MIPI10.raw");
  const quad = withCfaPattern(withStorageFormat(DEFAULT_CONFIG, "unpacked16"), "quadGbrg");
  assert.equal(defaultFileName(quad), "gRAW_1920x1080_Quad GBRG_10bit_Unpacked16.raw");
  const mono = withCfaPattern(withStorageFormat(DEFAULT_CONFIG, "unpacked8"), "mono");
  assert.equal(defaultFileName(mono), "gRAW_1920x1080_Mono_8bit_Unpacked8.raw");
});

test("the effective configuration preserves active values without changing the editor", () => {
  const editor = {
    ...DEFAULT_CONFIG,
    storageFormat: "unpacked16",
    bitDepth: 16,
    endianness: "big",
    cfaPattern: "quadGrbg",
    pixelValues: { mono: 3, r: 1, gr: 257, gb: 32768, b: 65535 },
    graySteps: 129,
    checkerSize: CONFIG_LIMITS.checkerSize,
    noiseSeed: 0,
    fileOffset: 5,
    offsetFill: 255,
    rowAlignment: 7,
    rowPaddingFill: 35,
    frameAlignment: 4096,
    framePaddingFill: 222,
  };
  const original = structuredClone(editor);
  const { effectiveConfig, errors } = evaluateConfig(editor);
  assert.deepEqual(errors, {});
  assert.deepEqual(effectiveConfig, {
    ...editor,
    pixelValues: { ...editor.pixelValues, mono: 0 },
    graySteps: 2,
    checkerSize: 1,
    noiseSeed: 0,
  });
  for (const [testPattern, key] of [
    ["graySteps", "graySteps"],
    ["checkerboard", "checkerSize"],
    ["randomNoise", "noiseSeed"],
  ]) {
    const result = evaluateConfig({ ...editor, testPattern });
    assert.deepEqual(result.errors, {});
    assert.equal(result.effectiveConfig[key], editor[key]);
  }
  assert.deepEqual(editor, original);
});
