use super::{GenerationError, RawConfig, generate_for_gui, generate_to_path};
use crate::raw::model::{
    BitAlignment, CfaPattern, Endianness, PixelValues, StorageFormat, TestPattern,
};
use crate::raw::output::sidecar_path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use std::{fs, path::PathBuf};

fn test_config() -> RawConfig {
    RawConfig {
        width: 4,
        height: 2,
        bit_depth: 10,
        storage_format: StorageFormat::Mipi10,
        endianness: Endianness::Little,
        bit_alignment: BitAlignment::Lsb,
        cfa_pattern: CfaPattern::Mono,
        test_pattern: TestPattern::White,
        pixel_values: PixelValues {
            mono: 0,
            r: 0,
            gr: 0,
            gb: 0,
            b: 0,
        },
        gray_steps: 2,
        checker_size: 1,
        noise_seed: 0,
        row_alignment: 8,
        frame_alignment: 32,
        file_offset: 4,
        offset_fill: 0xa5,
        row_padding_fill: 0xcc,
        frame_padding_fill: 0x5a,
        frame_count: 2,
    }
}

fn test_path(label: &str) -> PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    std::env::temp_dir().join(format!("graw-test-{label}-{stamp}.raw"))
}

#[test]
fn writes_expected_layout_and_fill_bytes() {
    let path = test_path("layout");
    let result = generate_to_path(test_config(), &path, &AtomicBool::new(false), |_| {}).unwrap();
    let bytes = fs::read(&path).unwrap();
    assert_eq!(result.total_bytes, 68);
    assert_eq!(bytes.len(), 68);
    assert_eq!(&bytes[0..4], &[0xa5; 4]);
    assert_eq!(&bytes[9..12], &[0xcc; 3]);
    assert_eq!(&bytes[20..36], &[0x5a; 16]);
    fs::remove_file(path).unwrap();
}

#[test]
fn skips_stale_temporary_files() {
    let path = test_path("stale-part");
    let stale_path = sidecar_path(&path, 0, "part");
    fs::write(&stale_path, b"stale").unwrap();

    generate_to_path(test_config(), &path, &AtomicBool::new(false), |_| {}).unwrap();

    assert!(path.is_file());
    assert_eq!(fs::read(&stale_path).unwrap(), b"stale");
    assert!(!sidecar_path(&path, 1, "part").exists());
    fs::remove_file(path).unwrap();
    fs::remove_file(stale_path).unwrap();
}

#[test]
fn replaces_existing_output_without_leaving_sidecars() {
    let path = test_path("replace");
    fs::write(&path, b"old output").unwrap();

    generate_to_path(test_config(), &path, &AtomicBool::new(false), |_| {}).unwrap();

    assert_eq!(fs::metadata(&path).unwrap().len(), 68);
    assert!(!sidecar_path(&path, 0, "part").exists());
    assert!(!sidecar_path(&path, 0, "backup").exists());
    fs::remove_file(path).unwrap();
}

#[test]
fn cancellation_during_generation_preserves_existing_output() {
    let path = test_path("cancel-existing");
    fs::write(&path, b"original").unwrap();
    let cancelled = AtomicBool::new(false);
    let result = generate_to_path(test_config(), &path, &cancelled, |progress| {
        if progress.bytes_written > 0 {
            cancelled.store(true, Ordering::Relaxed);
        }
    });
    assert!(matches!(result, Err(GenerationError::Cancelled)));
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert!(!sidecar_path(&path, 0, "part").exists());
    assert!(!sidecar_path(&path, 0, "backup").exists());
    fs::remove_file(path).unwrap();
}

#[test]
fn cancellation_removes_partial_output() {
    let path = test_path("cancel");
    let error = generate_to_path(test_config(), &path, &AtomicBool::new(true), |_| {}).unwrap_err();

    assert!(matches!(error, GenerationError::Cancelled));
    assert!(!path.exists());
    assert!(!sidecar_path(&path, 0, "part").exists());
}

#[test]
fn never_overwrites_a_stale_backup() {
    let path = test_path("stale-backup");
    let backup = sidecar_path(&path, 0, "backup");
    fs::write(&path, b"original").unwrap();
    fs::write(&backup, b"recovery").unwrap();
    generate_to_path(test_config(), &path, &AtomicBool::new(false), |_| {}).unwrap();
    assert_eq!(fs::metadata(&path).unwrap().len(), 68);
    assert_eq!(fs::read(&backup).unwrap(), b"recovery");
    fs::remove_file(path).unwrap();
    fs::remove_file(backup).unwrap();
}

#[test]
fn protected_target_is_checked_before_writing() {
    let path = test_path("protected");
    fs::write(&path, b"original").unwrap();
    let result = generate_for_gui(
        test_config(),
        &path,
        &AtomicBool::new(false),
        false,
        || panic!("must not enter commit"),
        |_| panic!("must not begin writing"),
    );
    assert!(matches!(result, Err(GenerationError::AlreadyExists)));
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert!(!sidecar_path(&path, 0, "part").exists());
    fs::remove_file(path).unwrap();
}

#[test]
fn protected_target_appearing_during_commit_is_not_overwritten() {
    let path = test_path("racing-output");
    let result = generate_for_gui(
        test_config(),
        &path,
        &AtomicBool::new(false),
        false,
        || true,
        |progress| {
            if progress.stage == "finalizing" {
                fs::write(&path, b"racing writer").unwrap();
            }
        },
    );
    assert!(matches!(result, Err(GenerationError::AlreadyExists)));
    assert_eq!(fs::read(&path).unwrap(), b"racing writer");
    assert!(!sidecar_path(&path, 0, "part").exists());
    fs::remove_file(path).unwrap();
}

#[test]
fn gui_commit_boundary_cannot_be_cancelled_once_accepted() {
    let path = test_path("commit-boundary");
    fs::write(&path, b"original").unwrap();
    let cancel = AtomicBool::new(false);
    let rejected = generate_for_gui(
        test_config(),
        &path,
        &cancel,
        true,
        || false,
        |progress| assert_ne!(progress.stage, "finalizing"),
    );
    assert!(matches!(rejected, Err(GenerationError::Cancelled)));
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert!(!sidecar_path(&path, 0, "part").exists());

    generate_for_gui(
        test_config(),
        &path,
        &cancel,
        true,
        || true,
        |progress| {
            if progress.stage == "finalizing" {
                cancel.store(true, Ordering::Relaxed);
            }
        },
    )
    .unwrap();
    assert!(cancel.load(Ordering::Relaxed));
    assert_eq!(fs::metadata(&path).unwrap().len(), 68);
    fs::remove_file(path).unwrap();
}

#[test]
fn gui_throttles_small_frames_but_reports_the_last_frame() {
    let mut config = test_config();
    config.height = 1;
    config.file_offset = 0;
    config.frame_count = 100_000;
    config.row_alignment = 1;
    config.frame_alignment = 1;
    let path = test_path("throttled");
    let mut events = Vec::new();
    let result = generate_for_gui(
        config,
        &path,
        &AtomicBool::new(false),
        false,
        || true,
        |progress| events.push(progress),
    )
    .unwrap();
    assert_eq!(result.total_bytes, 500_000);
    assert_eq!(events.first().unwrap().stage, "preparing");
    let last_frame = &events[events.len() - 2];
    assert_eq!(last_frame.stage, "pixels");
    assert_eq!(last_frame.current_frame, 100_000);
    assert_eq!(last_frame.bytes_written, result.total_bytes);
    assert_eq!(events.last().unwrap().stage, "finalizing");
    assert!(
        events
            .windows(2)
            .all(|pair| pair[0].current_frame <= pair[1].current_frame
                && pair[0].bytes_written <= pair[1].bytes_written)
    );
    // Only preparation, last frame and finalization bypass the time gate.
    assert!(events.len() as u64 <= 3 + result.elapsed_ms / 80);
    fs::remove_file(path).unwrap();
}

#[test]
fn cli_still_reports_frame_boundaries() {
    let path = test_path("cli-progress");
    let mut frame_ends = Vec::new();
    generate_to_path(test_config(), &path, &AtomicBool::new(false), |progress| {
        if progress.stage == "pixels" {
            frame_ends.push((progress.current_frame, progress.bytes_written));
        }
    })
    .unwrap();
    assert!(frame_ends.contains(&(1, 36)));
    assert!(frame_ends.contains(&(2, 68)));
    fs::remove_file(path).unwrap();
}

#[test]
fn unwind_also_cleans_the_partial_output() {
    let path = test_path("unwind");
    let result = std::panic::catch_unwind(|| {
        generate_to_path(test_config(), &path, &AtomicBool::new(false), |_| {
            panic!("simulated progress callback failure");
        })
    });
    assert!(result.is_err());
    assert!(!sidecar_path(&path, 0, "part").exists());
    assert!(!path.exists());
}

#[cfg(windows)]
#[test]
fn locked_target_is_preserved_on_commit_failure() {
    use std::os::windows::fs::OpenOptionsExt;
    let path = test_path("locked");
    fs::write(&path, b"original").unwrap();
    let lock = fs::OpenOptions::new()
        .read(true)
        .share_mode(0)
        .open(&path)
        .unwrap();
    let error =
        generate_to_path(test_config(), &path, &AtomicBool::new(false), |_| {}).unwrap_err();
    drop(lock);
    assert_eq!(error.code(), "commitOutput");
    assert!(error.detail().is_some());
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert!(!sidecar_path(&path, 0, "part").exists());
    fs::remove_file(path).unwrap();
}

#[cfg(windows)]
#[test]
fn long_unicode_paths_are_supported_without_verbatim_input() {
    let parent = test_path("long")
        .join("长路径".repeat(38))
        .join("目录".repeat(55));
    fs::create_dir_all(&parent).unwrap();
    let path = parent.join("测试 图像.raw");
    assert!(path.to_string_lossy().encode_utf16().count() >= 260);
    generate_for_gui(
        test_config(),
        &path,
        &AtomicBool::new(false),
        false,
        || true,
        |_| {},
    )
    .unwrap();
    assert_eq!(fs::metadata(&path).unwrap().len(), 68);
    fs::remove_file(path).unwrap();
    fs::remove_dir(&parent).unwrap();
    fs::remove_dir(parent.parent().unwrap()).unwrap();
    fs::remove_dir(parent.parent().unwrap().parent().unwrap()).unwrap();
}

#[test]
fn repeated_padding_and_multi_chunk_fills_are_byte_exact() {
    let mut config = test_config();
    config.file_offset = (1 << 20) + 13;
    config.frame_alignment = (1 << 21) + 1;
    let path = test_path("large-padding");
    generate_to_path(config, &path, &AtomicBool::new(false), |_| {}).unwrap();
    let bytes = fs::read(&path).unwrap();
    fs::remove_file(path).unwrap();

    let (offset, frames) = bytes.split_at((1 << 20) + 13);
    assert!(offset.iter().all(|&byte| byte == 0xa5));
    assert_eq!(frames.len(), 2 * ((1 << 21) + 1));
    for frame in frames.as_chunks::<{ (1 << 21) + 1 }>().0 {
        for row in frame[..16].as_chunks::<8>().0 {
            assert_eq!(row[..5], [0xff; 5]);
            assert_eq!(row[5..], [0xcc; 3]);
        }
        assert!(frame[16..].iter().all(|&byte| byte == 0x5a));
    }
}

#[cfg(windows)]
#[test]
fn read_only_target_remains_intact() {
    let path = test_path("read-only");
    fs::write(&path, b"original").unwrap();
    let original = fs::metadata(&path).unwrap().permissions();
    let mut read_only = original.clone();
    read_only.set_readonly(true);
    fs::set_permissions(&path, read_only).unwrap();

    let result = generate_to_path(test_config(), &path, &AtomicBool::new(false), |_| {});
    fs::set_permissions(&path, original).unwrap();
    assert_eq!(result.unwrap_err().code(), "commitOutput");
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert!(!sidecar_path(&path, 0, "part").exists());
    fs::remove_file(path).unwrap();
}
