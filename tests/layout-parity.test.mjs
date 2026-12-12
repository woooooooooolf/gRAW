import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import test from "node:test";
import {
  BIT_DEPTHS,
  DEFAULT_CONFIG,
  evaluateConfig,
  withBitDepth,
  withStorageFormat,
} from "../src/config.ts";

const exe = resolve(process.env.GRAW_EXE || "src-tauri/target/release/graw.exe");

// The CLI prints decimal u64s. Compare as strings so the test itself cannot
// round large values through Number before comparing with the GUI's bigint.
function dryRun(config, layout) {
  const options = {
    width: config.width,
    height: config.height,
    "storage-format": config.storageFormat,
    "bit-depth": config.bitDepth,
    "cfa-pattern": config.cfaPattern,
    "test-pattern": config.testPattern,
    "frame-count": config.frameCount,
    "row-alignment": config.rowAlignment,
    "frame-alignment": config.frameAlignment,
    "file-offset": config.fileOffset,
  };
  if (config.storageFormat === "unpacked16") {
    options.endianness = config.endianness;
    options["bit-alignment"] = config.bitAlignment;
  }
  if (config.fileOffset) options["offset-fill"] = config.offsetFill;
  if (layout.rowPadding) options["row-padding-fill"] = config.rowPaddingFill;
  if (layout.framePadding) options["frame-padding-fill"] = config.framePaddingFill;
  const args = Object.entries(options).flatMap(([name, value]) => [`--${name}`, String(value)]);
  const result = spawnSync(exe, ["--dry-run", ...args], {
    windowsHide: true,
    encoding: "utf8",
    timeout: 20_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return Object.fromEntries(
    result.stdout
      .trim()
      .split(/\r?\n/)
      .map((line) => line.split(": ")),
  );
}

for (const [format, depths] of Object.entries({
  unpacked8: [8],
  unpacked16: BIT_DEPTHS,
  mipi10: [10],
  mipi12: [12],
  mipi14: [14],
})) {
  test(`exact desktop/CLI layout parity for ${format}`, () => {
    for (const depth of depths) {
      for (const [width, height, frameCount, rowAlignment, frameAlignment, fileOffset] of [
        [4, 1, 1, 1, 1, 0],
        [28, 3, 4, 11, 97, 9],
        [1920, 1080, 500, 64, 4096, 128],
        [1_000_000, 1_000_000, 1_000_000, 1_048_576, 1_073_741_824, Number.MAX_SAFE_INTEGER],
      ]) {
        const { effectiveConfig, layout, errors } = evaluateConfig({
          ...withBitDepth(withStorageFormat(DEFAULT_CONFIG, format), depth),
          width,
          height,
          frameCount,
          rowAlignment,
          frameAlignment,
          fileOffset,
          testPattern: "white",
          cfaPattern: "mono",
        });
        assert.deepEqual(errors, {});
        assert.ok(layout);
        assert.deepEqual(dryRun(effectiveConfig, layout), {
          "row-payload": String(layout.rowPayload),
          "row-stride": String(layout.rowStride),
          "row-padding": String(layout.rowPadding),
          "frame-data": String(layout.frameData),
          "frame-stride": String(layout.frameStride),
          "frame-padding": String(layout.framePadding),
          "total-size": String(layout.totalSize),
        });
      }
    }
  });
}
