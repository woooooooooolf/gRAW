<div align="center">

# gRAW

**面向 Windows 的便携式 Bayer RAW 测试图像生成器。**

[English](./README.en.md) · **简体中文**

[![CI](https://github.com/woooooooooolf/gRAW/actions/workflows/ci.yml/badge.svg)](./.github/workflows/ci.yml)
![平台](https://img.shields.io/badge/%E5%B9%B3%E5%8F%B0-Windows%20x64-0078D4?style=flat-square&logo=windows11&logoColor=white)
![Release](https://img.shields.io/github/v/release/woooooooooolf/gRAW?style=flat-square)
[![许可证](https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF%E8%AF%81-MIT%20OR%20Apache--2.0-4C1?style=flat-square)](#许可证)
![Tauri](https://img.shields.io/badge/Tauri-2-FFC131?style=flat-square&logo=tauri&logoColor=111111)

</div>

gRAW 用于生成确定性的无文件头 RAW 测试图像，适合传感器图像链路开发、解码器验证、图像质量实验和自动化测试数据构造。它将精确的字节布局控制与紧凑的中英文桌面界面结合在一起。

<div align="center">
  <img src="./docs/images/graw-interface-zh.png" alt="gRAW 中文主界面的浅色与深色主题" width="100%" />
</div>

> [!IMPORTANT]
> gRAW 会严格按照配置写入像素载荷、对齐填充和可选的文件起始字节，但不会添加相机元数据、DNG/TIFF 文件头或色彩处理元数据。

## 功能亮点

- 支持 Mono、四种标准 2×2 Bayer 阵列和四种 Quad Bayer 阵列。
- 支持 Unpacked 8-bit、Unpacked 16-bit、MIPI RAW10、RAW12 和 RAW14。
- 在存储格式允许的范围内支持 8–16 bit 采样位深。
- Unpacked 16-bit 支持大小端以及 LSB/MSB 有效位对齐。
- 支持行对齐、帧对齐、文件起始偏移、各区域填充值和多帧输出。
- 黑白与彩色测试图案分组，并根据 CFA 自动过滤不兼容选项。
- 提供精确布局预览、预计文件大小、参数校验、生成进度和取消操作。
- 提供中英文界面、六套配色主题和三档阅读字号。
- 生成单文件 Windows 便携版，无需安装。

## 支持范围

### CFA 阵列

| 类型 | 选项 |
| --- | --- |
| 黑白 | `Mono` |
| Bayer 2×2 | `RGGB`、`GRBG`、`GBRG`、`BGGR` |
| Quad Bayer | `Quad RGGB`、`Quad GRBG`、`Quad GBRG`、`Quad BGGR` |

### 存储格式

| 格式 | 位深 | 宽度要求 | 字节顺序控制 |
| --- | ---: | --- | --- |
| Unpacked 8 | 8 bit | 无 | 不适用 |
| Unpacked 16 | 8–16 bit | 无 | 大小端、LSB/MSB 对齐 |
| MIPI RAW10 | 10 bit | 4 像素的倍数 | 由 MIPI 打包方式规定 |
| MIPI RAW12 | 12 bit | 2 像素的倍数 | 由 MIPI 打包方式规定 |
| MIPI RAW14 | 14 bit | 4 像素的倍数 | 由 MIPI 打包方式规定 |

### 测试图案

| 菜单分组 | 图案 | 可用 CFA |
| --- | --- | --- |
| 黑白测试图案 | 固定值填充、水平灰度渐变、垂直灰度渐变、灰阶阶梯、棋盘格、随机噪声、全黑、全白 | Mono 及全部彩色 CFA |
| 彩色测试图案 | 彩条、彩色渐变、RGB 渐变 | Bayer 与 Quad Bayer CFA |

当正在使用彩色图案并将 CFA 切换为 Mono 时，gRAW 会自动回退到兼容的“灰阶阶梯”。此回退只在界面编辑时执行。Rust 校验和 CLI 会拒绝直接传入的不兼容组合。

## 系统要求

### 运行便携版

- Windows 10 或 Windows 11，x64。
- 目标系统已安装 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。

### 开发环境

- Node.js 22.12.0 或更高版本及 npm。
- Stable Rust 工具链，并安装 `rustfmt` 和 `clippy`。
- Tauri 在 Windows 上所需的 Microsoft C++ Build Tools。
- WebView2 开发/运行时组件。

## 快速开始

### 使用便携版

1. 从项目发布产物中获取 `gRAW-v<版本>-windows-x64.exe` 及其 SHA-256 校验文件。
2. 直接运行该文件，无需安装。
3. 配置图像尺寸和 CFA 阵列。
4. 选择兼容的测试图案与存储格式。
5. 检查计算得到的布局和预计输出大小。
6. 选择输出路径并生成 RAW 文件。

> [!NOTE]
> 可执行文件未进行代码签名，Windows SmartScreen 首次运行时可能提示“未知发布者”，这是个人工具分发的常见情况。建议先核对随附的 `.sha256` 校验文件（校验命令见下文），确认一致后再选择“仍要运行”。

### 从源码运行

```powershell
npm ci
npm run tauri dev
```

`npm run dev` 和 `npm run build` 会自动为 **关于 → 开源组件** 生成 Windows x64 依赖清单，Tauri 开发和构建也会执行这一步。清单不纳入 Git。需要在启动前单独生成时，运行 `npm run licenses`。

## 构建与质量检查

| 命令 | 用途 |
| --- | --- |
| `npm run versions:check` | 核对前端、锁文件、Tauri 和 Cargo 的版本 |
| `npm run release:check` | 检查发布说明格式 |
| `npm run licenses:check` | 生成或构建后，核对清单与实际依赖及许可证，不改写文件 |
| `npm run test:licenses` | 测试许可证完整性检查和变更摘要 |
| `npm run lint` | 检查前端 TS/TSX 格式及 React Hooks 规则 |
| `npm run build` | 对 React 前端进行类型检查和生产构建 |
| `npm run test:frontend` | 执行输入、窗口缩放、字号、CFA 和界面回归测试 |
| `npm run test:ui` | 在构建后使用无头 Edge 验证界面交互，模拟原生接口。可用 `GRAW_BROWSER` 指定其他 Chromium 可执行文件 |
| `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` | 检查 Rust 代码格式 |
| `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings` | 严格检查 Rust 代码质量 |
| `cargo test --manifest-path src-tauri/Cargo.toml` | 执行 RAW 布局、打包、图案和生成器测试 |
| `npm run tauri build -- --no-bundle` | 构建 Windows 便携版程序 |
| `npm run test:cli` | 对构建的 Release EXE 执行字节回归与前端布局交叉验证 |

未打包的可执行文件生成在 `src-tauri/target/release/graw.exe`。每轮迭代的便携版采用 `gRAW-v<版本>-windows-x64.exe` 命名，并同步提供 `.sha256` 校验文件，可通过以下命令核对：

```powershell
Get-FileHash -Algorithm SHA256 .\gRAW-v<版本>-windows-x64.exe
```

将输出中的哈希值与 `.sha256` 文件中的内容比对即可确认文件完整性。

## 持续集成

[GitHub Actions 工作流](./.github/workflows/ci.yml)会在推送、拉取请求和手动触发时运行，并安装 Node.js 与 Rust 后检查：

- Windows x64 依赖与第三方组件清单的一致性，缺失或未知许可证会使检查失败。
- 前端测试和生产构建。
- Rust 格式与严格代码检查。
- Rust 单元测试、浏览器交互测试和基于 Windows 可执行文件的 CLI 端到端测试。

顶部徽章显示 CI 与最新发布状态。

PR 的 CI 摘要会对照目标分支列出组件的新增、移除、版本更新和许可证变化。Dependabot 按 npm、Cargo 和 GitHub Actions 分组提交常规次版本及补丁更新，主版本升级单独审核。

此外，[发布工作流](./.github/workflows/release.yml) 会在推送 `v*` 标签时自动构建便携版并创建 GitHub Release：每个平台和架构仅上传 `gRAW-v<版本>-windows-x64.exe` 及其同名 `.exe.sha256` 校验文件，不额外压缩。发布说明取自仓库根目录的 `RELEASE_NOTES.md`，使用简体中文，正文仅包含 `Changed`、`Fixed`、`Docs` 小标题及无序列表。完整约束见[发布流程](./CONTRIBUTING.md#发布流程)。

## 命令行调用

同一个 EXE 无参数时打开界面，有参数时直接执行命令行任务。CLI 要求所有影响当前输出的生成参数显式提供，支持 `--dry-run` 仅检查、直接覆盖已有输出、进度和取消。

参数清单、条件必填规则及 PowerShell/CMD/Python 的可靠等待方式见 [命令行使用指南](./docs/CLI.md)。Windows GUI 子系统程序的直接调用可能提前返回，自动化时请按指南等待进程退出并检查退出码。

## 输出模型

对于有效配置，gRAW 按以下关系计算文件大小：

```text
文件总大小 = 文件起始偏移 + 对齐后的帧跨度 × 帧数量
```

每行和每帧都会按照设定的对齐值进行填充。起始偏移、行末填充和帧末填充可以分别设置填充字节。程序在目标目录写入临时文件并同步，成功后再提交。GUI 补上 `.raw` 后若指向另一个已有文件，会针对最终文件名询问是否替换。若选择的是新目标，生成期间出现的同名文件会受到保护。CLI 按原样使用指定路径，直接覆盖已有文件。

写入中正常关闭 GUI 会请求取消并等待清理。进入最终提交后会等待提交完成。清理失败、强制结束进程或断电可能留下 `.part` 文件。点击底栏的生成错误可查看完整详情。

## 项目结构

```text
gRAW/
├─ .github/workflows/   GitHub Actions 持续集成
├─ scripts/             许可证数据生成、版本和发布说明校验
├─ src/                 React 与 TypeScript 前端
│  ├─ components/       界面组件
│  └─ generated/        自动生成的第三方许可证数据
├─ src-tauri/           Tauri 与 Rust 后端
│  └─ src/raw/          布局、图案、打包和文件生成
├─ tests/               前端、浏览器与 CLI 回归测试
└─ release/             本地便携版产物（Git 忽略）
```

## 许可证

gRAW 采用双许可证，使用者可以任选以下一种许可证：

- [Apache License, Version 2.0](./LICENSE-APACHE)
- [MIT License](./LICENSE-MIT)

对应的 SPDX 表达式为 `MIT OR Apache-2.0`。第三方组件许可证仍根据依赖关系生成，可在应用程序的“关于”对话框中查看。
