use clap::ValueEnum;
use serde::{Deserialize, Serialize};

#[derive(Debug)]
pub struct ConfigError {
    pub parameters: &'static [&'static str],
    pub message: String,
}

impl ConfigError {
    fn new(parameters: &'static [&'static str], message: impl Into<String>) -> Self {
        Self {
            parameters,
            message: message.into(),
        }
    }
}

impl std::fmt::Display for ConfigError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.parameters.join(", "), self.message)
    }
}

impl std::error::Error for ConfigError {}

const MAX_DIMENSION: u32 = 1_000_000;
const MAX_FRAME_COUNT: u32 = 1_000_000;
const MAX_ROW_ALIGNMENT: u32 = 1_048_576;
const MAX_FRAME_ALIGNMENT: u32 = 1_073_741_824;
const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, ValueEnum)]
#[serde(rename_all = "camelCase")]
pub enum StorageFormat {
    Unpacked8,
    Unpacked16,
    Mipi10,
    Mipi12,
    Mipi14,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, ValueEnum)]
#[serde(rename_all = "camelCase")]
pub enum Endianness {
    Little,
    Big,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, ValueEnum)]
#[serde(rename_all = "camelCase")]
pub enum BitAlignment {
    Lsb,
    Msb,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, ValueEnum)]
#[serde(rename_all = "camelCase")]
pub enum CfaPattern {
    Mono,
    Rggb,
    Grbg,
    Gbrg,
    Bggr,
    QuadRggb,
    QuadGrbg,
    QuadGbrg,
    QuadBggr,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, ValueEnum)]
#[serde(rename_all = "camelCase")]
pub enum TestPattern {
    Fixed,
    HorizontalGradient,
    VerticalGradient,
    GraySteps,
    ColorBars,
    ColorGradient,
    RgbGradient,
    Checkerboard,
    RandomNoise,
    Black,
    White,
}

impl TestPattern {
    fn requires_color_cfa(self) -> bool {
        matches!(
            self,
            Self::ColorBars | Self::ColorGradient | Self::RgbGradient
        )
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PixelValues {
    pub mono: u16,
    pub r: u16,
    pub gr: u16,
    pub gb: u16,
    pub b: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawConfig {
    pub width: u32,
    pub height: u32,
    pub bit_depth: u8,
    pub storage_format: StorageFormat,
    pub endianness: Endianness,
    pub bit_alignment: BitAlignment,
    pub cfa_pattern: CfaPattern,
    pub test_pattern: TestPattern,
    pub pixel_values: PixelValues,
    pub gray_steps: u16,
    pub checker_size: u32,
    pub noise_seed: u64,
    pub row_alignment: u32,
    pub frame_alignment: u32,
    pub file_offset: u64,
    pub offset_fill: u8,
    pub row_padding_fill: u8,
    pub frame_padding_fill: u8,
    pub frame_count: u32,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameLayout {
    pub max_value: u16,
    pub row_payload: u64,
    pub row_stride: u64,
    pub row_padding: u64,
    pub frame_data: u64,
    pub frame_stride: u64,
    pub frame_padding: u64,
    pub total_size: u64,
}

impl RawConfig {
    pub fn validate(&self) -> Result<FrameLayout, String> {
        self.validate_detailed().map_err(|error| error.message)
    }

    pub fn validate_detailed(&self) -> Result<FrameLayout, ConfigError> {
        self.validate_limits()?;
        self.validate_storage()?;
        self.validate_pattern()?;
        let max_value = self.validate_pixels()?;
        self.layout(max_value)
    }

    fn validate_limits(&self) -> Result<(), ConfigError> {
        if self.width == 0 || self.height == 0 {
            return Err(ConfigError::new(
                &["--width", "--height"],
                "图像宽度和高度必须大于 0",
            ));
        }
        if self.width > MAX_DIMENSION || self.height > MAX_DIMENSION {
            return Err(ConfigError::new(
                &["--width", "--height"],
                format!("图像宽度和高度不能超过 {MAX_DIMENSION}"),
            ));
        }
        if self.frame_count == 0 {
            return Err(ConfigError::new(&["--frame-count"], "帧数量必须大于 0"));
        }
        if self.frame_count > MAX_FRAME_COUNT {
            return Err(ConfigError::new(
                &["--frame-count"],
                format!("帧数量不能超过 {MAX_FRAME_COUNT}"),
            ));
        }
        if self.row_alignment == 0 || self.frame_alignment == 0 {
            return Err(ConfigError::new(
                &["--row-alignment", "--frame-alignment"],
                "行对齐和帧对齐必须大于 0",
            ));
        }
        if self.row_alignment > MAX_ROW_ALIGNMENT {
            return Err(ConfigError::new(
                &["--row-alignment"],
                format!("行对齐不能超过 {MAX_ROW_ALIGNMENT} 字节"),
            ));
        }
        if self.frame_alignment > MAX_FRAME_ALIGNMENT {
            return Err(ConfigError::new(
                &["--frame-alignment"],
                format!("帧对齐不能超过 {MAX_FRAME_ALIGNMENT} 字节"),
            ));
        }
        if self.file_offset > MAX_SAFE_INTEGER {
            return Err(ConfigError::new(
                &["--file-offset"],
                "文件起始偏移超过前端可精确表示的范围",
            ));
        }
        if self.test_pattern == TestPattern::RandomNoise && self.noise_seed > MAX_SAFE_INTEGER {
            return Err(ConfigError::new(
                &["--noise-seed"],
                "随机种子超过前端可精确表示的范围",
            ));
        }
        Ok(())
    }

    fn validate_storage(&self) -> Result<(), ConfigError> {
        if !(8..=16).contains(&self.bit_depth) {
            return Err(ConfigError::new(
                &["--bit-depth"],
                "位深必须在 8 到 16 bit 之间",
            ));
        }

        match self.storage_format {
            StorageFormat::Unpacked8 if self.bit_depth != 8 => {
                return Err(ConfigError::new(
                    &["--storage-format", "--bit-depth"],
                    "Unpacked8 仅支持 8 bit",
                ));
            }
            StorageFormat::Unpacked16 => {}
            StorageFormat::Mipi10 if self.bit_depth != 10 => {
                return Err(ConfigError::new(
                    &["--storage-format", "--bit-depth"],
                    "MIPI10 仅支持 10 bit",
                ));
            }
            StorageFormat::Mipi12 if self.bit_depth != 12 => {
                return Err(ConfigError::new(
                    &["--storage-format", "--bit-depth"],
                    "MIPI12 仅支持 12 bit",
                ));
            }
            StorageFormat::Mipi14 if self.bit_depth != 14 => {
                return Err(ConfigError::new(
                    &["--storage-format", "--bit-depth"],
                    "MIPI14 仅支持 14 bit",
                ));
            }
            _ => {}
        }

        match self.storage_format {
            StorageFormat::Mipi10 | StorageFormat::Mipi14 if !self.width.is_multiple_of(4) => {
                return Err(ConfigError::new(
                    &["--width", "--storage-format"],
                    "MIPI10/MIPI14 的宽度必须是 4 的倍数",
                ));
            }
            StorageFormat::Mipi12 if !self.width.is_multiple_of(2) => {
                return Err(ConfigError::new(
                    &["--width", "--storage-format"],
                    "MIPI12 的宽度必须是 2 的倍数",
                ));
            }
            _ => {}
        }

        Ok(())
    }

    fn validate_pattern(&self) -> Result<(), ConfigError> {
        if self.cfa_pattern == CfaPattern::Mono && self.test_pattern.requires_color_cfa() {
            return Err(ConfigError::new(
                &["--cfa-pattern", "--test-pattern"],
                "Mono CFA 不支持彩色测试图案",
            ));
        }
        if self.test_pattern == TestPattern::GraySteps && !(2..=256).contains(&self.gray_steps) {
            return Err(ConfigError::new(
                &["--gray-steps"],
                "灰阶数量必须在 2 到 256 之间",
            ));
        }
        if self.test_pattern == TestPattern::Checkerboard && self.checker_size == 0 {
            return Err(ConfigError::new(
                &["--checker-size"],
                "棋盘格单元尺寸必须大于 0",
            ));
        }

        Ok(())
    }

    fn validate_pixels(&self) -> Result<u16, ConfigError> {
        let max_value = if self.bit_depth == 16 {
            u16::MAX
        } else {
            ((1u32 << self.bit_depth) - 1) as u16
        };
        for (name, flags, value) in [
            ("Mono", &["--mono"], self.pixel_values.mono),
            ("R", &["--r"], self.pixel_values.r),
            ("Gr", &["--gr"], self.pixel_values.gr),
            ("Gb", &["--gb"], self.pixel_values.gb),
            ("B", &["--b"], self.pixel_values.b),
        ] {
            if value > max_value {
                return Err(ConfigError::new(
                    flags,
                    format!("{name} 像素值超过当前位深的最大值 {max_value}"),
                ));
            }
        }

        Ok(max_value)
    }

    fn layout(&self, max_value: u16) -> Result<FrameLayout, ConfigError> {
        let row_payload = match self.storage_format {
            StorageFormat::Unpacked8 => self.width as u64,
            StorageFormat::Unpacked16 => checked_mul(self.width as u64, 2, "行字节数溢出")?,
            StorageFormat::Mipi10 => checked_mul(self.width as u64 / 4, 5, "行字节数溢出")?,
            StorageFormat::Mipi12 => checked_mul(self.width as u64 / 2, 3, "行字节数溢出")?,
            StorageFormat::Mipi14 => checked_mul(self.width as u64 / 4, 7, "行字节数溢出")?,
        };
        let row_stride = align_up(row_payload, self.row_alignment as u64)?;
        let frame_data = checked_mul(row_stride, self.height as u64, "单帧大小溢出")?;
        let frame_stride = align_up(frame_data, self.frame_alignment as u64)?;
        let frames_size = checked_mul(frame_stride, self.frame_count as u64, "多帧大小溢出")?;
        let total_size = self.file_offset.checked_add(frames_size).ok_or_else(|| {
            ConfigError::new(
                &["--file-offset", "--frame-count", "--frame-alignment"],
                "文件总大小溢出 64-bit 范围",
            )
        })?;

        Ok(FrameLayout {
            max_value,
            row_payload,
            row_stride,
            row_padding: row_stride - row_payload,
            frame_data,
            frame_stride,
            frame_padding: frame_stride - frame_data,
            total_size,
        })
    }
}

fn checked_mul(left: u64, right: u64, message: &str) -> Result<u64, ConfigError> {
    left.checked_mul(right).ok_or_else(|| {
        ConfigError::new(
            &[
                "--width",
                "--height",
                "--row-alignment",
                "--frame-alignment",
                "--frame-count",
            ],
            message,
        )
    })
}

fn align_up(value: u64, alignment: u64) -> Result<u64, ConfigError> {
    let remainder = value % alignment;
    if remainder == 0 {
        Ok(value)
    } else {
        value.checked_add(alignment - remainder).ok_or_else(|| {
            ConfigError::new(
                &["--row-alignment", "--frame-alignment"],
                "对齐计算溢出 64-bit 范围",
            )
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base_config() -> RawConfig {
        RawConfig {
            width: 1920,
            height: 1080,
            bit_depth: 10,
            storage_format: StorageFormat::Mipi10,
            endianness: Endianness::Little,
            bit_alignment: BitAlignment::Lsb,
            cfa_pattern: CfaPattern::Rggb,
            test_pattern: TestPattern::Fixed,
            pixel_values: PixelValues {
                mono: 512,
                r: 1023,
                gr: 512,
                gb: 512,
                b: 0,
            },
            gray_steps: 16,
            checker_size: 64,
            noise_seed: 1,
            row_alignment: 64,
            frame_alignment: 4096,
            file_offset: 128,
            offset_fill: 0,
            row_padding_fill: 0,
            frame_padding_fill: 0,
            frame_count: 2,
        }
    }

    #[test]
    fn calculates_aligned_layout() {
        let layout = base_config().validate().unwrap();
        assert_eq!(layout.row_payload, 2400);
        assert_eq!(layout.row_stride, 2432);
        assert_eq!(layout.frame_data, 2_626_560);
        assert_eq!(layout.frame_stride, 2_629_632);
        assert_eq!(layout.total_size, 5_259_392);
    }

    #[test]
    fn rejects_invalid_mipi_width() {
        let mut config = base_config();
        config.width = 1919;
        assert!(config.validate().unwrap_err().contains("4 的倍数"));
    }

    #[test]
    fn rejects_color_patterns_for_mono_cfa() {
        for test_pattern in [
            TestPattern::ColorBars,
            TestPattern::ColorGradient,
            TestPattern::RgbGradient,
        ] {
            let mut config = base_config();
            config.cfa_pattern = CfaPattern::Mono;
            config.test_pattern = test_pattern;
            assert!(config.validate().unwrap_err().contains("Mono CFA"));
        }
    }

    #[test]
    fn rejects_values_above_frontend_resource_limits() {
        let mut config = base_config();
        config.width = MAX_DIMENSION + 1;
        assert!(config.validate().unwrap_err().contains("宽度和高度"));

        let mut config = base_config();
        config.frame_count = MAX_FRAME_COUNT + 1;
        assert!(config.validate().unwrap_err().contains("帧数量"));

        let mut config = base_config();
        config.row_alignment = MAX_ROW_ALIGNMENT + 1;
        assert!(config.validate().unwrap_err().contains("行对齐"));

        let mut config = base_config();
        config.frame_alignment = MAX_FRAME_ALIGNMENT + 1;
        assert!(config.validate().unwrap_err().contains("帧对齐"));

        let mut config = base_config();
        config.file_offset = MAX_SAFE_INTEGER + 1;
        assert!(config.validate().unwrap_err().contains("文件起始偏移"));

        let mut config = base_config();
        config.test_pattern = TestPattern::RandomNoise;
        config.noise_seed = MAX_SAFE_INTEGER + 1;
        assert!(config.validate().unwrap_err().contains("随机种子"));
    }
}
