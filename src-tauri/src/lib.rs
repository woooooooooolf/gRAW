mod cli;
mod raw;
mod session;

pub use cli::run_cli;

use std::{
    fs,
    io::ErrorKind,
    path::Path,
    sync::{Arc, Mutex},
};

use raw::{FrameLayout, GenerationError, GenerationProgress, GenerationResult, RawConfig};
use serde::{Deserialize, Serialize};
use session::Session;
use tauri::{Manager, State, Window, WindowEvent, ipc::Channel};

type GenerationState = Arc<Mutex<Session>>;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GenerationRequest {
    output_path: String,
    overwrite: bool,
    config: RawConfig,
}

#[derive(Debug, Serialize)]
struct CommandError {
    code: &'static str,
    detail: Option<String>,
}

impl CommandError {
    fn new(code: &'static str) -> Self {
        Self { code, detail: None }
    }

    fn internal(error: impl ToString) -> Self {
        Self {
            code: "internal",
            detail: Some(error.to_string()),
        }
    }
}

impl From<GenerationError> for CommandError {
    fn from(error: GenerationError) -> Self {
        Self {
            code: error.code(),
            detail: error.detail(),
        }
    }
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
enum SaveMode {
    Create,
    NativeConfirmed,
    ConfirmOverwrite,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SaveTarget {
    output_path: String,
    mode: SaveMode,
}

// The native dialog can confirm only the exact path that it returned.
// Missing targets must still use a non-replacing commit if a file appears later.
fn inspect_target(mut selected_path: String) -> Result<SaveTarget, CommandError> {
    let appended = !selected_path.to_ascii_lowercase().ends_with(".raw");
    if appended {
        selected_path.push_str(".raw");
    }
    let mode = match fs::symlink_metadata(&selected_path) {
        Ok(metadata) if metadata.is_dir() => return Err(CommandError::new("outputIsDirectory")),
        Ok(_) if appended => SaveMode::ConfirmOverwrite,
        Ok(_) => SaveMode::NativeConfirmed,
        Err(error) if error.kind() == ErrorKind::NotFound => SaveMode::Create,
        Err(error) => {
            return Err(CommandError {
                code: "outputAccess",
                detail: Some(error.to_string()),
            });
        }
    };
    Ok(SaveTarget {
        output_path: selected_path,
        mode,
    })
}

#[tauri::command]
async fn prepare_output(selected_path: String) -> Result<SaveTarget, CommandError> {
    tauri::async_runtime::spawn_blocking(move || inspect_target(selected_path))
        .await
        .map_err(CommandError::internal)?
}

#[tauri::command]
fn calculate_layout(config: RawConfig) -> Result<FrameLayout, CommandError> {
    config
        .validate()
        .map_err(|_| CommandError::new("invalidConfig"))
}

#[tauri::command]
async fn generate_raw(
    window: Window,
    state: State<'_, GenerationState>,
    request: GenerationRequest,
    on_progress: Channel<GenerationProgress>,
) -> Result<GenerationResult, CommandError> {
    let cancellation = state
        .lock()
        .map_err(CommandError::internal)?
        .start(on_progress.id())
        .ok_or_else(|| CommandError::new("busy"))?;

    let worker = state.inner().clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        raw::generate_for_gui(
            request.config,
            Path::new(&request.output_path),
            &cancellation,
            request.overwrite,
            || {
                worker
                    .lock()
                    .is_ok_and(|mut session| session.begin_commit())
            },
            |progress| {
                let _ = on_progress.send(progress);
            },
        )
    })
    .await
    .map_err(CommandError::internal)
    .and_then(|result| result.map_err(CommandError::from));

    let close_pending = state.lock().map_err(CommandError::internal)?.finish();
    if close_pending {
        window.close().map_err(CommandError::internal)?;
    }
    result
}

#[tauri::command]
fn cancel_generation(
    state: State<'_, GenerationState>,
    request_id: u32,
) -> Result<bool, CommandError> {
    Ok(state
        .lock()
        .map_err(CommandError::internal)?
        .cancel(request_id))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(GenerationState::default())
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window
                    .state::<GenerationState>()
                    .lock()
                    .is_ok_and(|mut session| session.defer_close())
            {
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            calculate_layout,
            prepare_output,
            generate_raw,
            cancel_generation
        ])
        .run(tauri::generate_context!())
        .expect("error while running gRAW");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_exact_returned_path_can_have_native_confirmation() {
        let dir = std::env::temp_dir().join(format!(
            "graw-save-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        let inspect =
            |name: &str| inspect_target(dir.join(name).to_string_lossy().into_owned()).unwrap();

        assert_eq!(inspect("样本 1").mode, SaveMode::Create);
        assert!(inspect("样本 1").output_path.ends_with("样本 1.raw"));
        fs::write(dir.join("target.txt.raw"), b"original").unwrap();
        assert_eq!(inspect("target.txt").mode, SaveMode::ConfirmOverwrite);
        assert_eq!(inspect("target.txt.raw").mode, SaveMode::NativeConfirmed);
        assert!(inspect("UPPER.RAW").output_path.ends_with("UPPER.RAW"));
        assert_eq!(inspect("UPPER.RAW").mode, SaveMode::Create);
        fs::remove_file(dir.join("target.txt.raw")).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
