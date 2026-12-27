import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { npmComponents, validateComponents } from "../scripts/license-data.mjs";
import { licenseSummary } from "../scripts/license-summary.mjs";

const npm = { ecosystem: "npm", name: "@org/dep", version: "1.0.0", license: "MIT" };
const cargo = { ecosystem: "Cargo", name: "dep", version: "1.0.0", license: "Apache-2.0" };

function installation(t, packages) {
  const root = mkdtempSync(join(tmpdir(), "graw-licenses-"));
  t.after(() => {
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    assert.ok(basename(root).startsWith("graw-licenses-"));
    rmSync(root, { recursive: true, force: true });
  });
  writeFileSync(
    join(root, "package-lock.json"),
    JSON.stringify({ packages: { "": {}, ...packages } }),
  );
  return root;
}

function install(root, path, pkg) {
  mkdirSync(join(root, path), { recursive: true });
  writeFileSync(join(root, path, "package.json"), JSON.stringify(pkg));
}

test("Windows x64 inventory includes nested and scoped packages, excluding other platforms", (t) => {
  const path = "node_modules/@org/dep";
  const nested = `${path}/node_modules/native`;
  const root = installation(t, {
    [path]: { version: npm.version },
    [nested]: { version: "2.0.0", optional: true, cpu: ["x64"], os: ["win32"] },
    "node_modules/linux": { os: ["linux"] },
    "node_modules/other": { os: ["!win32"] },
    "node_modules/arm": { cpu: ["arm64"] },
  });
  install(root, path, npm);
  assert.throws(() => npmComponents(root), /Missing native@2.0.0/);
  install(root, nested, { name: "native", version: "2.0.0", license: { type: "ISC" } });
  assert.deepEqual(
    npmComponents(root).map((pkg) => [pkg.name, pkg.license]),
    [
      [npm.name, "MIT"],
      ["native", "ISC"],
    ],
  );
});

test("a changed npm name, version, license or malformed manifest cannot pass", (t) => {
  const path = "node_modules/@org/dep";
  const root = installation(t, { [path]: { version: npm.version, license: npm.license } });
  for (const differing of [{ name: "wrong" }, { version: "0.1.0" }, { license: "ISC" }]) {
    install(root, path, { ...npm, ...differing });
    assert.throws(() => npmComponents(root), /Expected|License mismatch/);
  }
  writeFileSync(join(root, path, "package.json"), "{");
  assert.throws(() => npmComponents(root), SyntaxError);
});

test("both ecosystems and actual license values are mandatory", () => {
  assert.throws(() => validateComponents([npm]), /No Cargo/);
  assert.throws(() => validateComponents([cargo]), /No npm/);
  for (const license of [null, "", " ", " Unknown ", undefined]) {
    for (const pkg of [npm, cargo]) {
      assert.throws(
        () => validateComponents([{ ...pkg, license }, npm, cargo]),
        /unknown license/,
      );
    }
  }
});

test("identical records collapse, different versions survive and conflicts fail", () => {
  const newer = { ...cargo, version: "2.0.0" };
  assert.deepEqual(validateComponents([npm, newer, cargo, npm]), [cargo, newer, npm]);
  assert.throws(
    () => validateComponents([cargo, npm, { ...npm, license: "ISC" }]),
    /Conflicting/,
  );
});

test("summary distinguishes additions, removals, updates and license changes", () => {
  const current = [
    { ...npm, version: "2.0.0", license: "ISC" },
    { ...cargo, name: "added" },
  ];
  const result = licenseSummary(current, [npm, cargo]);
  assert.match(result, /npm 1 条，Cargo 1 条/);
  assert.match(result, /Cargo\/added.*新增/);
  assert.match(result, /Cargo\/dep.*移除/);
  assert.match(result, /npm\/@org\/dep.*版本更新、许可证变更.*1.0.0 · MIT.*2.0.0 · ISC/);
  assert.match(licenseSummary([{ ...cargo, license: "MIT" }], [cargo]), /许可证变更/);
  assert.doesNotMatch(licenseSummary([{ ...npm, version: "2" }], [npm]), /许可证变更/);
});

test("summaries retain coexisting versions and distinguish unchanged from missing baselines", () => {
  const newer = { ...cargo, version: "3.2.1" };
  assert.match(licenseSummary([cargo], [cargo, newer]), /移除版本.*3.2.1.*1.0.0/);
  assert.match(licenseSummary([cargo, newer], [cargo]), /新增版本/);
  assert.match(licenseSummary([cargo, npm], [npm, cargo]), /均无变化/);
  assert.match(licenseSummary([cargo, npm], null), /没有可比/);
});

test("package metadata cannot add Markdown rows or terminate a code span", () => {
  const result = licenseSummary([{ ...npm, license: "MIT\n| `extra`" }], []);
  assert.ok(result.includes("MIT \\| 'extra'"));
  assert.equal(result.split("\n").filter((line) => line.startsWith("| ")).length, 3);
});
