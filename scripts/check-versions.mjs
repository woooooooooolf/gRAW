import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { version } = JSON.parse(read("package.json"));
const lockfile = JSON.parse(read("package-lock.json"));
const manifest = read("src-tauri/Cargo.toml")
  .split(/^\[package\]\s*$/m)[1]
  ?.split(/^\[/m)[0];
const cargoVersion = manifest?.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
const cargoLockVersion = read("src-tauri/Cargo.lock").match(
  /^name = "graw"\r?\nversion = "([^"]+)"/m,
)?.[1];
const tag = process.argv[2];

assert.match(version, /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/);
for (const [name, actual] of [
  ["Cargo.toml", cargoVersion],
  ["Cargo.lock", cargoLockVersion],
  ["tauri.conf.json", JSON.parse(read("src-tauri/tauri.conf.json")).version],
  ["package-lock.json", lockfile.version],
  ["package-lock.json root package", lockfile.packages[""].version],
]) {
  assert.equal(actual, version, `${name} must match package.json (${version})`);
}
if (tag !== undefined)
  assert.equal(tag, `v${version}`, "Release tag must match the application version.");
console.log(`Verified gRAW v${version}`);
