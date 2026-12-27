import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const readJSON = (path) => JSON.parse(readFileSync(path, "utf8"));

function supports(targets, target) {
  if (!targets) return true;
  return (
    !targets.includes(`!${target}`) &&
    (targets.includes("any") ||
      targets.includes(target) ||
      targets.every((value) => value.startsWith("!")))
  );
}

// Include native optional packages for the Windows x64 build, even if npm
// silently skipped a failed download. An incomplete install must fail the build.
export function npmComponents(root) {
  const { packages } = readJSON(join(root, "package-lock.json"));
  const components = [];
  for (const [path, lock] of Object.entries(packages)) {
    if (!path || !supports(lock.os, "win32") || !supports(lock.cpu, "x64")) continue;
    if (
      !path.startsWith("node_modules/") ||
      path.includes("\\") ||
      path.split("/").includes("..")
    ) {
      throw new Error(`Invalid npm lock path: ${path}`);
    }
    const name = lock.name ?? path.split("node_modules/").at(-1);
    const manifest = join(root, path, "package.json");
    if (!existsSync(manifest)) throw new Error(`Missing ${name}@${lock.version}. Run npm ci.`);
    const pkg = readJSON(manifest);
    if (pkg.name !== name || pkg.version !== lock.version) {
      throw new Error(`Expected ${name}@${lock.version} in ${path}. Run npm ci.`);
    }
    const license = typeof pkg.license === "string" ? pkg.license : pkg.license?.type;
    if (typeof lock.license === "string" && license !== lock.license) {
      throw new Error(`License mismatch for ${name}@${pkg.version} in package-lock.json`);
    }
    const repository =
      typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
    components.push({
      ecosystem: "npm",
      name,
      version: pkg.version,
      license,
      homepage: pkg.homepage || repository || "",
    });
  }
  return components;
}

function cargoComponents(root) {
  const metadata = JSON.parse(
    execFileSync(
      "cargo",
      [
        "metadata",
        "--locked",
        "--format-version",
        "1",
        "--filter-platform",
        "x86_64-pc-windows-msvc",
        "--manifest-path",
        join(root, "src-tauri", "Cargo.toml"),
      ],
      { encoding: "utf8", cwd: root, maxBuffer: 64 * 1024 * 1024 },
    ),
  );
  return metadata.packages
    .filter((pkg) => pkg.source)
    .map((pkg) => ({
      ecosystem: "Cargo",
      name: pkg.name,
      version: pkg.version,
      license: pkg.license,
      homepage: pkg.homepage || pkg.repository || "",
    }));
}

export function validateComponents(records) {
  const entries = new Map();
  for (const item of records) {
    const { ecosystem, name, version, license } = item;
    const key = `${ecosystem}:${name}@${version}`;
    if (
      [name, version, license].some((field) => typeof field !== "string" || !field.trim()) ||
      /^unknown$/i.test(license.trim())
    ) {
      throw new Error(`Missing component metadata or unknown license: ${key}`);
    }
    if (entries.has(key) && entries.get(key).license !== license) {
      throw new Error(`Conflicting licenses for ${key}`);
    }
    entries.set(key, item);
  }
  const components = [...entries.values()];
  for (const ecosystem of ["npm", "Cargo"]) {
    if (!components.some((item) => item.ecosystem === ecosystem)) {
      throw new Error(`No ${ecosystem} components found`);
    }
  }
  return components.sort(
    (a, b) =>
      a.ecosystem.localeCompare(b.ecosystem, "en") ||
      a.name.localeCompare(b.name, "en") ||
      a.version.localeCompare(b.version, "en"),
  );
}

export function collectComponents(root) {
  return validateComponents([...npmComponents(root), ...cargoComponents(root)]);
}
