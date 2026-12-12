use std::{
    fs::{self, File, OpenOptions},
    io::{self, ErrorKind},
    path::{Path, PathBuf},
};

use super::error::{GenerationError, OutputError};

/// The temporary file is always a sibling of the destination. Drop the file
/// handle before the path guard, including when a progress callback unwinds.
pub(super) struct PendingOutput {
    file: File,
    temporary: TemporaryPath,
    destination: PathBuf,
    overwrite: bool,
}

impl PendingOutput {
    pub(super) fn create(
        destination: &Path,
        required: u64,
        overwrite: bool,
    ) -> Result<Self, GenerationError> {
        let destination = native_path(destination).map_err(OutputError::Access)?;
        let parent = destination.parent().ok_or(OutputError::MissingDirectory)?;
        if !parent.is_dir() {
            return Err(OutputError::MissingDirectory.into());
        }
        if destination.is_dir() {
            return Err(OutputError::IsDirectory.into());
        }
        if !overwrite {
            // Fail early for existing names (including dangling symlinks).
            // Only the no-replace move at commit time resolves the race.
            match fs::symlink_metadata(&destination) {
                Ok(_) => return Err(GenerationError::AlreadyExists),
                Err(error) if error.kind() == ErrorKind::NotFound => {}
                Err(error) => return Err(OutputError::Access(error).into()),
            }
        }
        let available = fs2::available_space(parent).map_err(OutputError::CheckSpace)?;
        if available < required {
            return Err(OutputError::InsufficientSpace {
                required,
                available,
            }
            .into());
        }

        let (file, temporary) = TemporaryPath::create(&destination).map_err(OutputError::Create)?;
        Ok(Self {
            file,
            temporary,
            destination,
            overwrite,
        })
    }

    pub(super) fn write_and_commit(
        mut self,
        write: impl FnOnce(&File) -> Result<(), GenerationError>,
    ) -> Result<(), GenerationError> {
        let written = write(&self.file);
        drop(self.file);
        let result = written.and_then(|()| {
            install(&self.temporary.path, &self.destination, self.overwrite).map_err(|error| {
                if !self.overwrite && error.kind() == ErrorKind::AlreadyExists {
                    GenerationError::AlreadyExists
                } else {
                    OutputError::Commit(error).into()
                }
            })
        });

        // Disarm before returning. A new job may reuse the same name immediately.
        self.temporary.armed = false;
        if result.is_err() {
            self.temporary.remove()?;
        }
        result
    }
}

struct TemporaryPath {
    path: PathBuf,
    armed: bool,
}

impl TemporaryPath {
    fn create(destination: &Path) -> io::Result<(File, Self)> {
        let mut options = OpenOptions::new();
        options.create_new(true).write(true);
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            // Deny competing writes and renames while we own the partial file.
            options.share_mode(0);
        }
        for attempt in 0..u32::MAX {
            let path = native_path(&sidecar_path(destination, attempt, "part"))?;
            match options.open(&path) {
                Ok(file) => return Ok((file, Self { path, armed: true })),
                Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
                Err(error) => return Err(error),
            }
        }
        Err(io::Error::from(ErrorKind::AlreadyExists))
    }

    fn remove(&self) -> Result<(), OutputError> {
        match fs::remove_file(&self.path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
            Err(error) => Err(OutputError::Cleanup(self.path.clone(), error)),
        }
    }
}

impl Drop for TemporaryPath {
    fn drop(&mut self) {
        if self.armed {
            // Unwinding is the only path without a caller to receive the error.
            let _ = self.remove();
        }
    }
}

pub(super) fn sidecar_path(output_path: &Path, attempt: u32, extension: &str) -> PathBuf {
    let suffix = format!(".graw.{}.{attempt}.{extension}", std::process::id());
    #[cfg(windows)]
    if let Some(name) = output_path.file_name() {
        use std::os::windows::ffi::OsStrExt;
        // Leave room for the suffix on volumes with a 255-unit component limit.
        if name.encode_wide().count() + suffix.len() > 255 {
            return output_path.with_file_name(suffix);
        }
    }
    let mut name = output_path.as_os_str().to_os_string();
    name.push(&suffix);
    PathBuf::from(name)
}

#[cfg(windows)]
fn native_path(path: &Path) -> io::Result<PathBuf> {
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use std::path::{Component, Prefix};

    // Resolve relative components before adding a verbatim prefix. absolute()
    // also rejects embedded NULs, including in verbatim paths.
    let absolute = std::path::absolute(path)?;
    let wide = absolute.as_os_str().encode_wide();
    if wide.clone().take(248).count() < 248 {
        return Ok(absolute);
    }
    let Some(Component::Prefix(prefix)) = absolute.components().next() else {
        return Ok(absolute);
    };
    let (prefix, skip) = match prefix.kind() {
        Prefix::Disk(_) => (r"\\?\", 0),
        Prefix::UNC(..) => (r"\\?\UNC\", 2),
        _ => return Ok(absolute),
    };
    let extended: Vec<_> = prefix.encode_utf16().chain(wide.skip(skip)).collect();
    Ok(OsString::from_wide(&extended).into())
}

#[cfg(windows)]
fn install(source: &Path, destination: &Path, overwrite: bool) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;

    const MOVEFILE_REPLACE_EXISTING: u32 = 1;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn MoveFileExW(source: *const u16, destination: *const u16, flags: u32) -> i32;
    }

    let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
    let source = wide(source);
    let destination = wide(destination);
    let flags = if overwrite {
        MOVEFILE_REPLACE_EXISTING
    } else {
        0
    };
    // SAFETY: both paths were validated by native_path(), are NUL-terminated
    // and stay alive for this synchronous call. No cross-volume copy fallback.
    if unsafe { MoveFileExW(source.as_ptr(), destination.as_ptr(), flags) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(not(windows))]
fn native_path(path: &Path) -> io::Result<PathBuf> {
    std::path::absolute(path)
}

#[cfg(not(windows))]
fn install(source: &Path, destination: &Path, overwrite: bool) -> io::Result<()> {
    if overwrite {
        fs::rename(source, destination)
    } else {
        fs::hard_link(source, destination)?;
        fs::remove_file(source)
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn preserves_extended_paths_and_prefixes_long_unc_names() {
        let unc = format!(r"\\server\share\{}\图像.raw", "folder\\".repeat(45));
        let extended = PathBuf::from(format!(r"\\?\UNC\{}", &unc[2..]));
        assert_eq!(native_path(Path::new(&unc)).unwrap(), extended);
        assert_eq!(native_path(&extended).unwrap(), extended);
        assert!(native_path(Path::new("test\0other")).is_err());
        assert!(native_path(Path::new("\\\\?\\C:\\test\0other")).is_err());
    }
}
