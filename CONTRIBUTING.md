# 开发与构建指南

本仓库是 gRAW 的源码。以下说明供需要自行构建、修改或本地使用本工具的人参考。

## 前置依赖

- Node.js 22.12.0 或更高版本，npm
- Stable Rust 工具链（含 `rustfmt` 和 `clippy`）
- Windows 10/11 x64，Microsoft C++ Build Tools（Tauri 构建需要）
- WebView2 运行时

## 本地开发

```powershell
npm ci
npm run tauri dev
```

## 质量检查

改动涉及代码时，请确保以下检查通过：

- `npm run versions:check`：核对前端、锁文件、Tauri 和 Rust 的版本号
- `npm run release:check`：核对发布说明格式
- `npm run lint`：检查前端 TypeScript、React Hooks 和格式，`npm run format` 仅格式化源文件
- `npm run test:licenses` 检查组件完整性、平台筛选、重复版本和 CI 摘要
- `npm run test:frontend`：前端回归测试
- `npm run build` 自动生成第三方组件清单，执行前端类型检查和生产构建
- `npm run licenses:check` 在构建后重新读取依赖并比对清单，缺失或不一致会失败，不会改写文件
- `npm run test:ui`：构建前端后用本机 Edge 无头验证交互，原生接口由测试替身提供。可设置 `GRAW_BROWSER` 指向其他 Chromium 可执行文件
- `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`：Rust 格式检查
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings`：严格 Rust 代码检查
- `cargo test --manifest-path src-tauri/Cargo.toml`：Rust 测试
- `npm run tauri build -- --no-bundle`：构建实际 Windows Release EXE
- `npm run test:cli`：对 Release EXE 运行命令行端到端测试（可用 GRAW_EXE 指定其他构建路径）

## 第三方组件清单

`src/generated/licenses.ts` 是本地构建产物，Git 忽略该文件。`npm run dev` 和 `npm run build` 启动前会自动生成它，Tauri 也通过这两个入口启动前端。新检出的工作区如需先在编辑器中使用类型信息，请在 `npm ci` 后执行 `npm run licenses`。

生成脚本按 `package-lock.json` 核对 Windows x64 适用的 npm 包及安装版本，包括适用的原生可选包。Rust 组件来自 `cargo metadata --locked` 的 Windows x64 依赖图。两个生态均需有记录，缺失、空白、`UNKNOWN` 或同一组件版本的冲突许可证都会导致失败。安装不完整时请检查 npm 日志并重新执行 `npm ci`。

CI 使用同一脚本分别读取当前依赖和基准依赖。PR 以目标分支提交为基准，普通分支推送以推送前的提交为基准。新分支、强制推送、标签及手动运行仅显示当前统计。基准目录单独执行 `npm ci --ignore-scripts`。如需本地比较，可将 `LICENSE_BASE_DIR` 指向已安装依赖的基准工作区，运行 `npm run licenses -- --summary`。

Dependabot 每周按 npm、Cargo、GitHub Actions 三组提交常规次版本和补丁更新。主版本升级单独处理，安全更新沿用现有策略。审核时请查看 CI 摘要中的组件增减、版本与许可证变化。

## 桌面回归验收

- 在新建的测试目录放置 `sample.txt.raw`，保持 `sample.txt` 不存在。GUI 输入 `sample.txt` 应显示最终文件名，选择保留后对比旧文件哈希，明确替换后校验新文件。直接选择已有的 `.raw` 文件只需原生窗口确认一次。
- 用多帧随机噪声验证取消和关窗。写入中取消或正常关窗后，原文件应保留，目录中不留本次 `.part`。进入提交后等待完成。锁定目标后验证普通写入失败不会破坏旧文件。
- 检查中英文三档字号，固定值超限、切换图案和清空失焦。用 Tab、Shift+Tab 和 Escape 检查“关于”及许可证列表。真实 WebView2 和文件选择器需单独验证。
- 与上个版本同机、同盘、交替运行固定值、渐变、噪声、行末填充和小图多帧样例。比较输出字节、耗时分布、内存和取消响应。`npm run test:cli` 还会对照前端布局与 EXE 的 `--dry-run` 结果。

## 发布流程

推送 `v*` 标签会自动触发 GitHub Actions 发布工作流：构建便携版、生成 SHA-256 校验文件并创建 GitHub Release。发布说明取自仓库根目录的 `RELEASE_NOTES.md`，发版前请更新其中的内容。

用 `npm run versions:check -- v0.8.1` 核对对应标签，执行时替换为待发布版本。“关于”中的版本由 `package.json` 注入，CLI 版本来自 Cargo。发布前还应确认 CI 通过。

### 发布产物约束

- 文件名统一为 `名称-版本-平台-架构.后缀`，版本使用发布标签（如 `v0.8.1`）。当前 Windows x64 的示例为 `gRAW-v0.8.1-windows-x64.exe`。
- 直接发布可执行文件，不额外打包为 ZIP、7z、tar 等压缩包。
- 校验文件必须在完整产物文件名后追加 `.sha256`，例如 `gRAW-v0.8.1-windows-x64.exe.sha256`；内容为 SHA-256 值、两个空格及对应产物文件名。
- 每个平台和架构仅上传两个文件：程序文件及其对应的 `.sha256` 文件。后续增加平台时也必须遵循此约束，不上传安装包、调试符号或额外校验汇总文件。
- GitHub 自动提供的源码归档不属于工作流上传的构建产物。

### 发布说明约束

- 正文使用简体中文，关键名称及缩写（如 gRAW、Windows、RAW、CLI）保留英文，不提供其他语言版本。
- 不添加主标题、简介、下载章节或其他段落；GitHub Release 的名称仍由工作流设置为 `gRAW <版本>`。
- 仅按顺序使用 `## Changed`、`## Fixed`、`## Docs` 三个小标题，各节使用 Markdown 无序列表列出本次版本的修改点，不重复罗列全部既有功能。
- `Changed` 记录功能和行为变更，`Fixed` 记录问题修复，`Docs` 记录文档变更。某节没有修改时保留该节并写 `- 暂无。`。
- 发版前执行 `npm run release:check` 检查结构，并人工确认正文为简体中文、内容与待发布版本一致。CI 和发布工作流也会执行该检查；检查失败会阻止继续发布。

发布说明模板：

```markdown
## Changed

- 描述本次功能或行为变更。

## Fixed

- 描述本次问题修复；无修改时写“暂无。”。

## Docs

- 描述本次文档变更。
```

这些约束适用于后续发布；修改工作流不会追溯修改已发布的 Release 或其附件。迭代时请同步维护本指南、发布工作流和 `RELEASE_NOTES.md`。

## 代码约定

- 前端：TypeScript strict 模式，React 函数组件。保持表单编辑值与当次有效配置分离，预览和生成共用同一有效快照。`src/generated/` 由脚本维护。
- 后端：Rust，RAW 相关逻辑集中在 `src-tauri/src/raw/`。
- 提交信息参考仓库既有风格（中文，带类型前缀，如 `功能：`、`修复：`、`文档：`、`构建：`）。

## 问题反馈

使用中遇到的问题可以提交 Issue，中文或英文均可。
