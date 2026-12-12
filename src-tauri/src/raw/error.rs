use std::{fmt, io, path::PathBuf};

use super::model::ConfigError;

#[derive(Debug)]
pub enum GenerationError {
    InvalidConfig(ConfigError),
    Cancelled,
    AlreadyExists,
    Output(OutputError),
}

#[derive(Debug)]
pub enum OutputError {
    MissingDirectory,
    IsDirectory,
    Access(io::Error),
    CheckSpace(io::Error),
    InsufficientSpace { required: u64, available: u64 },
    Create(io::Error),
    WritePixels(io::Error),
    WritePadding(io::Error),
    Flush(io::Error),
    Sync(io::Error),
    Commit(io::Error),
    Cleanup(PathBuf, io::Error),
}

impl GenerationError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::InvalidConfig(_) => "invalidConfig",
            Self::Cancelled => "generation_cancelled",
            Self::AlreadyExists => "alreadyExists",
            Self::Output(error) => match error {
                OutputError::MissingDirectory => "missingDirectory",
                OutputError::IsDirectory => "outputIsDirectory",
                OutputError::Access(_) => "outputAccess",
                OutputError::CheckSpace(_) => "checkSpace",
                OutputError::InsufficientSpace { .. } => "insufficientSpace",
                OutputError::Create(_) => "createTemporary",
                OutputError::WritePixels(_) => "writePixels",
                OutputError::WritePadding(_) => "writePadding",
                OutputError::Flush(_) => "flushOutput",
                OutputError::Sync(_) => "syncOutput",
                OutputError::Commit(_) => "commitOutput",
                OutputError::Cleanup(..) => "cleanupOutput",
            },
        }
    }

    /// Keep the localized GUI message separate from system-provided diagnostics.
    pub fn detail(&self) -> Option<String> {
        let Self::Output(error) = self else {
            return None;
        };
        match error {
            OutputError::MissingDirectory | OutputError::IsDirectory => None,
            OutputError::InsufficientSpace {
                required,
                available,
            } => Some(format!("{required} / {available}")),
            OutputError::Cleanup(path, error) => Some(format!("{} ({error})", path.display())),
            OutputError::Access(error)
            | OutputError::CheckSpace(error)
            | OutputError::Create(error)
            | OutputError::WritePixels(error)
            | OutputError::WritePadding(error)
            | OutputError::Flush(error)
            | OutputError::Sync(error)
            | OutputError::Commit(error) => Some(error.to_string()),
        }
    }
}

impl fmt::Display for GenerationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidConfig(error) => f.write_str(&error.message),
            Self::Cancelled => f.write_str("generation_cancelled"),
            Self::AlreadyExists => f.write_str("输出文件已存在"),
            Self::Output(error) => error.fmt(f),
        }
    }
}

impl fmt::Display for OutputError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::MissingDirectory => f.write_str("输出目录不存在"),
            Self::IsDirectory => f.write_str("输出路径不能是目录"),
            Self::Access(error) => write!(f, "无法访问输出路径：{error}"),
            Self::CheckSpace(error) => write!(f, "无法检查目标磁盘剩余空间：{error}"),
            Self::InsufficientSpace {
                required,
                available,
            } => {
                write!(
                    f,
                    "目标磁盘空间不足：需要 {required} 字节，可用 {available} 字节"
                )
            }
            Self::Create(error) => write!(f, "无法创建临时输出文件：{error}"),
            Self::WritePixels(error) => write!(f, "写入像素数据失败：{error}"),
            Self::WritePadding(error) => write!(f, "写入填充数据失败：{error}"),
            Self::Flush(error) => write!(f, "刷新输出文件失败：{error}"),
            Self::Sync(error) => write!(f, "同步输出文件失败：{error}"),
            Self::Commit(error) => write!(f, "无法完成输出文件：{error}"),
            Self::Cleanup(path, error) => {
                write!(f, "无法清理临时输出文件 {}：{error}", path.display())
            }
        }
    }
}

impl std::error::Error for GenerationError {}

impl From<OutputError> for GenerationError {
    fn from(error: OutputError) -> Self {
        Self::Output(error)
    }
}
