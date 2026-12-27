<div align="center">

# gRAW

**A portable Bayer RAW test image generator for Windows.**

**English** · [简体中文](./README.md)

[![CI](https://github.com/woooooooooolf/gRAW/actions/workflows/ci.yml/badge.svg)](./.github/workflows/ci.yml)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-0078D4?style=flat-square&logo=windows11&logoColor=white)
![Release](https://img.shields.io/github/v/release/woooooooooolf/gRAW?style=flat-square)
[![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-4C1?style=flat-square)](#license)
![Tauri](https://img.shields.io/badge/Tauri-2-FFC131?style=flat-square&logo=tauri&logoColor=111111)

</div>

gRAW generates deterministic, headerless RAW test images for sensor-pipeline development, decoder validation, image-quality experiments, and automated test fixtures. It combines exact byte-layout controls with a compact bilingual desktop interface.

<div align="center">
  <img src="./docs/images/graw-interface-en.png" alt="gRAW main interface in light and dark themes" width="100%" />
</div>

> [!IMPORTANT]
> gRAW writes pixel payloads, alignment padding, and optional leading bytes exactly as configured. It does not add camera metadata, DNG/TIFF headers, or color-processing metadata.

## Highlights

- Mono, four standard 2×2 Bayer layouts, and four Quad Bayer layouts.
- Unpacked 8-bit, Unpacked 16-bit, MIPI RAW10, RAW12, and RAW14 output.
- 8–16-bit sample depths where supported by the selected storage format.
- Little-/big-endian Unpacked 16-bit output with LSB/MSB alignment controls.
- Configurable row alignment, frame alignment, file offset, fill bytes, and frame count.
- Monochrome and color test-pattern groups with CFA-aware filtering.
- Exact layout preview, estimated file size, validation feedback, progress, and cancellation.
- Chinese and English UI, six color themes, and three reading-size levels.
- Single-file portable Windows executable; no installer is required.

## Supported configurations

### CFA arrays

| Family | Options |
| --- | --- |
| Monochrome | `Mono` |
| Bayer 2×2 | `RGGB`, `GRBG`, `GBRG`, `BGGR` |
| Quad Bayer | `Quad RGGB`, `Quad GRBG`, `Quad GBRG`, `Quad BGGR` |

### Storage formats

| Format | Bit depth | Width constraint | Byte-order controls |
| --- | ---: | --- | --- |
| Unpacked 8 | 8 bit | None | Not applicable |
| Unpacked 16 | 8–16 bit | None | Little/big endian, LSB/MSB aligned |
| MIPI RAW10 | 10 bit | Multiple of 4 pixels | Defined by MIPI packing |
| MIPI RAW12 | 12 bit | Multiple of 2 pixels | Defined by MIPI packing |
| MIPI RAW14 | 14 bit | Multiple of 4 pixels | Defined by MIPI packing |

### Test patterns

| Menu group | Patterns | Availability |
| --- | --- | --- |
| Monochrome Test Patterns | Fixed Fill, Horizontal Gray Gradient, Vertical Gray Gradient, Gray Steps, Checkerboard, Random Noise, Black, White | Mono and all color CFAs |
| Color Test Patterns | Color Bars, Color Gradient, RGB Gradients | Bayer and Quad Bayer CFAs only |

When a color pattern is active and the CFA is changed to Mono, gRAW automatically selects Gray Steps as a compatible fallback. The GUI applies this fallback when editing. Rust validation and the CLI reject incompatible combinations supplied directly.

## System requirements

### Running the portable app

- Windows 10 or Windows 11, x64.
- [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) installed on the target system.

### Development

- Node.js 22.12.0 or newer and npm.
- Stable Rust toolchain with `rustfmt` and `clippy`.
- Microsoft C++ Build Tools required by Tauri on Windows.
- WebView2 development/runtime components.

## Quick start

### Use a portable build

1. Obtain a file named `gRAW-v<version>-windows-x64.exe` and its SHA-256 checksum file from the project release artifacts.
2. Launch the executable directly; installation is not required.
3. Configure image dimensions and CFA layout.
4. Select a compatible test pattern and storage format.
5. Review the calculated layout and estimated output size.
6. Choose an output path and generate the RAW file.

> [!NOTE]
> The executable is not code-signed, so Windows SmartScreen may show an "Unknown publisher" warning on first run — a common situation for personal tools. Verify the file against the shipped `.sha256` checksum (command below) before proceeding, then choose "More info → Run anyway" if needed.

### Run from source

```powershell
npm ci
npm run tauri dev
```

`npm run dev` and `npm run build` automatically generate the Windows x64 dependency list for **About → Open-source components**. Tauri development and builds use the same commands. Git ignores the generated file. Run `npm run licenses` to generate it separately.

## Build and quality checks

| Command | Purpose |
| --- | --- |
| `npm run versions:check` | Check package, lockfile, Tauri and Cargo versions |
| `npm run release:check` | Check the release note format |
| `npm run licenses:check` | After generation or build, verify component data and licenses against dependencies without rewriting the file |
| `npm run test:licenses` | Test license checks and change summaries |
| `npm run lint` | Check TypeScript/TSX formatting and React Hooks rules |
| `npm run build` | Type-check and build the React frontend |
| `npm run test:frontend` | Run input, viewport, typography, CFA, and interface regression tests |
| `npm run test:ui` | Exercise the built UI in headless Edge with simulated native APIs. Set `GRAW_BROWSER` to use a different Chromium binary |
| `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` | Verify Rust formatting |
| `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings` | Run strict Rust lint checks |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Run RAW layout, packing, pattern, and generator tests |
| `npm run tauri build -- --no-bundle` | Build the portable Windows executable |
| `npm run test:cli` | Run the built Release EXE and compare exact output bytes and layout with frontend calculations |

The unbundled executable is written to `src-tauri/target/release/graw.exe`. Iteration artifacts use the naming convention `gRAW-v<version>-windows-x64.exe` and ship with a `.sha256` checksum file. Verify the download with:

```powershell
Get-FileHash -Algorithm SHA256 .\gRAW-v<version>-windows-x64.exe
```

Compare the printed hash with the content of the `.sha256` file to confirm file integrity.

## Continuous integration

The [GitHub Actions workflow](./.github/workflows/ci.yml) runs on pushes, pull requests, and manual dispatch. It installs Node.js and Rust, then verifies:

- Windows x64 component data and license consistency. Missing or unknown licenses fail the check.
- Frontend tests and production build.
- Rust formatting and strict lint checks.
- Rust unit tests, browser interaction tests and CLI end-to-end tests against the Windows executable.

The badges above show the live CI and latest release status.

Each PR’s CI summary compares components with the target branch and lists additions, removals, version updates and license changes. Dependabot groups routine minor and patch updates by ecosystem (npm, Cargo and GitHub Actions). Major versions are reviewed separately.

In addition, the [release workflow](./.github/workflows/release.yml) builds the portable executable and creates a GitHub Release whenever a `v*` tag is pushed. Each platform and architecture ships only the executable (`gRAW-v<version>-windows-x64.exe` for Windows x64) and its matching `.exe.sha256` checksum file, without an additional archive. Release notes come from `RELEASE_NOTES.md` and use Simplified Chinese bullet lists under `Changed`, `Fixed`, and `Docs`, with no top-level heading or translations. See the [release policy](./CONTRIBUTING.md#发布流程).

## Command-line usage

The same EXE opens the GUI without arguments and runs a headless generation task when given arguments. Every parameter affecting the selected output must be explicit. The CLI supports `--dry-run`, replacement of existing output, progress, and cancellation.

See the [CLI guide](./docs/CLI.en.md) for parameters, conditional requirements, and reliable PowerShell/CMD/Python invocation. Direct invocation of a Windows GUI-subsystem executable may return early; automation must wait for completion and inspect the exit code.

## Output model

For a valid configuration, gRAW calculates the file size as:

```text
total size = file offset + aligned frame stride × frame count
```

Rows and frames are padded to their configured alignments. Offset, row-padding, and frame-padding regions each have an independently configurable fill byte. The generator writes and syncs a temporary file in the destination directory before committing it. If adding `.raw` changes the GUI destination to an existing file, gRAW asks before replacing it. For a new destination, gRAW refuses to replace a file that appears during generation. The CLI uses the exact path and replaces existing files without prompting.

Closing the GUI during a write requests cancellation and waits for cleanup. Once the final commit begins, the window waits for it to finish. Cleanup errors, forced termination or power loss can leave a `.part` file. Click a generation error in the status bar to see its full details.

## Project layout

```text
gRAW/
├─ .github/workflows/   GitHub Actions CI
├─ scripts/             License, version and release checks
├─ src/                 React and TypeScript frontend
│  ├─ components/       UI components
│  └─ generated/        Generated third-party license data
├─ src-tauri/           Tauri and Rust backend
│  └─ src/raw/          Layout, patterns, packing, and file generation
├─ tests/               Frontend, browser and CLI regression tests
└─ release/             Local portable release artifacts (Git-ignored)
```

## License

gRAW is dual-licensed under either of the following licenses, at your option:

- [Apache License, Version 2.0](./LICENSE-APACHE)
- [MIT License](./LICENSE-MIT)

The SPDX expression is `MIT OR Apache-2.0`. Third-party component licenses are generated from the dependency graph and remain available in the application's About dialog.
