import { type CSSProperties, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { defaultFileName, formatBytes, formatDuration, formatInteger } from "./config";
import type { Translate } from "./i18n";
import type { FrameLayout, GenerationProgress, GenerationResult } from "./types";
import { AboutDialog } from "./components/AboutDialog";
import { HeaderToolbar } from "./components/HeaderToolbar";
import { RawSettings } from "./components/RawSettings";
import { usePreferences } from "./hooks/usePreferences";
import { useRawForm } from "./hooks/useRawForm";
import { useViewportScale } from "./hooks/useViewportScale";
import "./App.css";

const GENERATION_CANCELLED_ERROR = "generation_cancelled";
type RunState = "idle" | "generating" | "completed" | "cancelled" | "failed";

export default function App() {
  const [aboutOpen, setAboutOpen] = useState(false);
  const viewportScale = useViewportScale();
  const preferences = usePreferences();
  const { t, language } = preferences;
  const [selectingOutput, setSelectingOutput] = useState(false);
  const [runState, setRunState] = useState<RunState>("idle");
  const [progress, setProgress] = useState<GenerationProgress | null>(null);
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [runtimeError, setRuntimeError] = useState("");
  const form = useRawForm(t, resetRunFeedback);
  const { effectiveConfig: config, layout, firstErrorMessage } = form;
  const valid = layout !== null;
  const busy = runState === "generating";
  const interactionLocked = selectingOutput || busy;

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<GenerationProgress>("generation-progress", (event) => {
      if (!disposed) setProgress(event.payload);
    })
      .then((dispose) => {
        if (disposed) dispose();
        else unlisten = dispose;
      })
      .catch((error) => {
        if (!disposed) setRuntimeError(String(error));
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  function resetRunFeedback() {
    if (runState !== "generating") {
      setRunState("idle");
      setProgress(null);
    }
    setRuntimeError("");
    setResult(null);
  }

  async function generate() {
    if (!valid || interactionLocked) return;
    setSelectingOutput(true);
    setRunState("idle");
    setRuntimeError("");
    setResult(null);
    setProgress(null);
    try {
      await invoke<FrameLayout>("calculate_layout", { config });
      let outputPath = await save({
        title: t("dialog.saveTitle"),
        defaultPath: defaultFileName(config),
        filters: [{ name: t("dialog.rawFiles"), extensions: ["raw"] }],
      });
      if (!outputPath) return;
      if (!outputPath.toLowerCase().endsWith(".raw")) outputPath += ".raw";

      setProgress({
        stage: "preparing",
        bytesWritten: 0,
        totalBytes: Number(layout?.totalSize ?? 0n),
        currentFrame: 0,
        frameCount: config.frameCount,
        elapsedMs: 0,
      });
      setRunState("generating");
      const generated = await invoke<GenerationResult>("generate_raw", {
        request: { outputPath, config },
      });
      setResult(generated);
      setRunState("completed");
    } catch (error) {
      const message = String(error);
      if (message === GENERATION_CANCELLED_ERROR) setRunState("cancelled");
      else {
        setRuntimeError(message);
        setRunState("failed");
      }
    } finally {
      setSelectingOutput(false);
    }
  }

  async function cancel() {
    try {
      await invoke("cancel_generation");
    } catch (error) {
      setRuntimeError(String(error));
    }
  }

  async function revealOutput(outputPath: string) {
    try {
      await revealItemInDir(outputPath);
    } catch (error) {
      setRuntimeError(String(error));
    }
  }

  const statusText =
    runState === "generating"
      ? t("status.generating")
      : runState === "completed"
        ? t("status.completed")
        : runState === "cancelled"
          ? t("status.cancelled")
          : runState === "failed"
            ? t("status.failed")
            : valid
              ? t("status.ready")
              : t("status.invalid");

  return (
    <div
      className="viewport-stage"
      style={{ "--viewport-scale": viewportScale } as CSSProperties}
    >
      <div className="app-shell">
        <HeaderToolbar
          {...preferences}
          aboutOpen={aboutOpen}
          onAbout={() => setAboutOpen(true)}
        />
        <main
          className="workspace"
          aria-busy={interactionLocked}
          inert={interactionLocked}
        >
          <RawSettings form={form} t={t} language={language} />
        </main>
      <footer className={`statusbar state-${runState}`}>
        <div className="status-copy">
          <span
            className={`status-orb ${
              !valid || runtimeError || runState === "failed" ? "error" : ""
            }`}
          />
          <div>
            <strong>{statusText}</strong>
            <small>
              {runtimeError ||
                (firstErrorMessage ?? progressDetail(progress, t, language))}
            </small>
          </div>
        </div>
        {busy && progress && <Progress progress={progress} t={t} locale={language} />}
        <div className="status-actions">
          {result && runState === "completed" && (
            <button className="secondary-button" onClick={() => void revealOutput(result.outputPath)}>
              {t("action.reveal")}
            </button>
          )}
          {busy ? (
            <button className="cancel-button" onClick={cancel}>{t("action.cancel")}</button>
          ) : (
            <button className="generate-button" disabled={!valid || selectingOutput} onClick={generate}>
              <span className="generate-icon">◇</span>{t("action.generate")}
            </button>
          )}
        </div>
      </footer>

        <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} t={t} />
      </div>
    </div>
  );
}

function Progress({ progress, t, locale }: {
  progress: GenerationProgress;
  t: Translate;
  locale: string;
}) {
  const percent = progress.totalBytes > 0
    ? Math.min(100, progress.bytesWritten / progress.totalBytes * 100)
    : 0;
  const speed = progress.elapsedMs > 0 ? progress.bytesWritten / (progress.elapsedMs / 1000) : 0;
  const remaining = speed > 0 ? (progress.totalBytes - progress.bytesWritten) / speed * 1000 : 0;
  return <div className="progress-area"><div className="progress-track"><i style={{ width: `${percent}%` }} /></div>
    <div className="progress-meta"><strong>{percent.toFixed(1)}%</strong>
      <span>{t(`stage.${progress.stage}`)}</span>
      <span>{t("progress.frame")} {progress.currentFrame}/{progress.frameCount}</span>
      <span>{formatBytes(progress.bytesWritten, locale)} · {formatBytes(speed, locale)}/s</span>
      <span>{t("progress.remaining")} {formatDuration(remaining)}</span></div></div>;
}

function progressDetail(progress: GenerationProgress | null, t: Translate, locale: string) {
  if (!progress) return "";
  return `${t(`stage.${progress.stage}`)} · ${formatInteger(progress.bytesWritten, locale)} B`;
}
