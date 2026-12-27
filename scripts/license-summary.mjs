// Group by package name so parallel versions of a crate remain visible.
function groups(components) {
  const result = new Map();
  for (const item of components) {
    const key = `${item.ecosystem}/${item.name}`;
    if (!result.has(key)) result.set(key, new Map());
    result.get(key).set(item.version, item.license);
  }
  return result;
}

function code(value) {
  const text = value.replaceAll("`", "'").replaceAll("|", "\\|").replace(/\s+/g, " ");
  return `\`${text}\``;
}

function describe(versions) {
  return (
    [...versions].map(([version, license]) => code(`${version} · ${license}`)).join("<br>") ||
    "—"
  );
}

export function licenseSummary(current, previous) {
  const npm = current.filter((item) => item.ecosystem === "npm").length;
  const lines = [
    "## 第三方许可证 · Windows x64",
    "",
    `共 ${current.length} 条记录，npm ${npm} 条，Cargo ${current.length - npm} 条。`,
    "",
  ];
  if (!previous) return [...lines, "本次运行没有可比的基准提交。", ""].join("\n");

  const before = groups(previous);
  const after = groups(current);
  const rows = [];
  for (const key of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const old = before.get(key) ?? new Map();
    const next = after.get(key) ?? new Map();
    const removed = [...old.keys()].some((v) => !next.has(v));
    const added = [...next.keys()].some((v) => !old.has(v));
    const changes = [];
    if (removed && added) changes.push("版本更新");
    else if (added) changes.push(old.size ? "新增版本" : "新增");
    else if (removed) changes.push(next.size ? "移除版本" : "移除");
    const oldLicenses = new Set(old.values());
    const newLicenses = new Set(next.values());
    if (
      old.size &&
      next.size &&
      ([...old].some(([v, license]) => next.has(v) && next.get(v) !== license) ||
        oldLicenses.size !== newLicenses.size ||
        [...oldLicenses].some((license) => !newLicenses.has(license)))
    )
      changes.push("许可证变更");
    if (changes.length) {
      rows.push(
        `| ${code(key)} | ${changes.join("、")} | ${describe(old)} | ${describe(next)} |`,
      );
    }
  }
  if (!rows.length) return [...lines, "组件、版本和许可证均无变化。", ""].join("\n");
  return [
    ...lines,
    "| 组件 | 变化 | 基准版本与许可证 | 当前版本与许可证 |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
  ].join("\n");
}
