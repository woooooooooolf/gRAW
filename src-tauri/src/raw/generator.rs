use std::{
    fs::File,
    io::{BufWriter, Write},
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};

use serde::Serialize;

use super::{
    error::{GenerationError, OutputError},
    model::{FrameLayout, RawConfig},
    output::PendingOutput,
    packing::pack_row,
    patterns::pixel_value,
};

const BUFFER_SIZE: usize = 1024 * 1024;
const PROGRESS_INTERVAL: Duration = Duration::from_millis(80);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerationProgress {
    pub stage: &'static str,
    pub bytes_written: u64,
    pub total_bytes: u64,
    pub current_frame: u32,
    pub frame_count: u32,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerationResult {
    pub output_path: String,
    pub total_bytes: u64,
    pub elapsed_ms: u64,
}

pub fn generate_to_path(
    config: RawConfig,
    output_path: &Path,
    cancelled: &AtomicBool,
    on_progress: impl FnMut(GenerationProgress),
) -> Result<GenerationResult, GenerationError> {
    generate(
        config,
        output_path,
        cancelled,
        GenerationOptions {
            overwrite: true,
            notify_each_frame: true,
            begin_commit: || true,
        },
        on_progress,
    )
}

pub fn generate_for_gui(
    config: RawConfig,
    output_path: &Path,
    cancelled: &AtomicBool,
    overwrite: bool,
    begin_commit: impl FnOnce() -> bool,
    on_progress: impl FnMut(GenerationProgress),
) -> Result<GenerationResult, GenerationError> {
    generate(
        config,
        output_path,
        cancelled,
        GenerationOptions {
            overwrite,
            notify_each_frame: false,
            begin_commit,
        },
        on_progress,
    )
}

struct GenerationOptions<C> {
    overwrite: bool,
    notify_each_frame: bool,
    begin_commit: C,
}

fn generate(
    config: RawConfig,
    output_path: &Path,
    cancelled: &AtomicBool,
    options: GenerationOptions<impl FnOnce() -> bool>,
    on_progress: impl FnMut(GenerationProgress),
) -> Result<GenerationResult, GenerationError> {
    let layout = config
        .validate_detailed()
        .map_err(GenerationError::InvalidConfig)?;
    check_cancelled(cancelled)?;
    let output = PendingOutput::create(output_path, layout.total_size, options.overwrite)?;
    let started = Instant::now();
    let mut tracker = ProgressTracker {
        bytes_written: 0,
        total_bytes: layout.total_size,
        frame_count: config.frame_count,
        started,
        last_emit: started,
        on_progress,
    };
    output.write_and_commit(|file| {
        write_image(
            file,
            &config,
            layout,
            cancelled,
            &mut tracker,
            options.notify_each_frame,
        )?;
        check_cancelled(cancelled)?;
        // The GUI serializes this transition with cancel and close requests.
        if !(options.begin_commit)() {
            return Err(GenerationError::Cancelled);
        }
        tracker.emit("finalizing", config.frame_count, true);
        Ok(())
    })?;

    Ok(GenerationResult {
        output_path: output_path.to_string_lossy().into_owned(),
        total_bytes: layout.total_size,
        elapsed_ms: elapsed_ms(started),
    })
}

fn write_image(
    file: &File,
    config: &RawConfig,
    layout: FrameLayout,
    cancelled: &AtomicBool,
    tracker: &mut ProgressTracker<impl FnMut(GenerationProgress)>,
    notify_each_frame: bool,
) -> Result<(), GenerationError> {
    let mut writer = BufWriter::with_capacity(BUFFER_SIZE, file);
    tracker.emit("preparing", 0, true);
    write_fill(
        &mut writer,
        &fill_buffer(config.offset_fill, config.file_offset),
        config.file_offset,
        cancelled,
        tracker,
        "offset",
        0,
    )?;

    let mut pixels = vec![0u16; config.width as usize];
    let mut packed_row = Vec::with_capacity(layout.row_payload as usize);
    let row_fill = fill_buffer(config.row_padding_fill, layout.row_padding);
    let frame_fill = fill_buffer(config.frame_padding_fill, layout.frame_padding);
    for frame_index in 0..config.frame_count {
        let frame = frame_index + 1;
        check_cancelled(cancelled)?;
        for y in 0..config.height {
            for (x, value) in pixels.iter_mut().enumerate() {
                *value = pixel_value(config, frame_index, x as u32, y, layout.max_value);
            }
            pack_row(config, &pixels, &mut packed_row);
            writer
                .write_all(&packed_row)
                .map_err(OutputError::WritePixels)?;
            tracker.bytes_written += packed_row.len() as u64;
            tracker.emit("pixels", frame, false);

            write_fill(
                &mut writer,
                &row_fill,
                layout.row_padding,
                cancelled,
                tracker,
                "pixels",
                frame,
            )?;
            check_cancelled(cancelled)?;
        }
        write_fill(
            &mut writer,
            &frame_fill,
            layout.frame_padding,
            cancelled,
            tracker,
            "framePadding",
            frame,
        )?;
        if notify_each_frame || frame == config.frame_count {
            tracker.emit("pixels", frame, true);
        }
    }

    writer.flush().map_err(OutputError::Flush)?;
    file.sync_all().map_err(OutputError::Sync)?;
    Ok(())
}

fn fill_buffer(value: u8, length: u64) -> Vec<u8> {
    vec![value; length.min(BUFFER_SIZE as u64) as usize]
}

fn write_fill(
    writer: &mut BufWriter<&File>,
    buffer: &[u8],
    mut remaining: u64,
    cancelled: &AtomicBool,
    tracker: &mut ProgressTracker<impl FnMut(GenerationProgress)>,
    stage: &'static str,
    current_frame: u32,
) -> Result<(), GenerationError> {
    while remaining > 0 {
        check_cancelled(cancelled)?;
        let count = remaining.min(buffer.len() as u64) as usize;
        writer
            .write_all(&buffer[..count])
            .map_err(OutputError::WritePadding)?;
        remaining -= count as u64;
        tracker.bytes_written += count as u64;
        tracker.emit(stage, current_frame, false);
    }
    Ok(())
}

fn check_cancelled(cancelled: &AtomicBool) -> Result<(), GenerationError> {
    if cancelled.load(Ordering::Relaxed) {
        Err(GenerationError::Cancelled)
    } else {
        Ok(())
    }
}

struct ProgressTracker<F> {
    bytes_written: u64,
    total_bytes: u64,
    frame_count: u32,
    started: Instant,
    last_emit: Instant,
    on_progress: F,
}

impl<F: FnMut(GenerationProgress)> ProgressTracker<F> {
    fn emit(&mut self, stage: &'static str, current_frame: u32, force: bool) {
        if !force && self.last_emit.elapsed() < PROGRESS_INTERVAL {
            return;
        }
        self.last_emit = Instant::now();
        (self.on_progress)(GenerationProgress {
            stage,
            bytes_written: self.bytes_written,
            total_bytes: self.total_bytes,
            current_frame,
            frame_count: self.frame_count,
            elapsed_ms: elapsed_ms(self.started),
        });
    }
}

fn elapsed_ms(started: Instant) -> u64 {
    started.elapsed().as_millis().min(u64::MAX as u128) as u64
}
