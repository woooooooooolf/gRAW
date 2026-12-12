import { formatBytes, formatDuration, formatInteger } from "../config";
import { describeError, type GenerationController } from "../hooks/useGeneration";
import type { Translate } from "../i18n";
import type { GenerationProgress, Language, LocalLayout, RawConfig } from "../types";
import "./GenerationStatus.css";

interface StatusProps {
  generation: GenerationController;
  config: RawConfig;
  layout: LocalLayout | null;
  error?: string;
  t: Translate;
  language: Language;
}

export function GenerationStatus({
  generation,
  config,
  layout,
  error,
  t,
  language,
}: StatusProps) {
  const { state, interactionLocked } = generation;
  const active = "id" in state;
  const failed = state.phase === "failed";
  const invalid = !layout || Boolean(error);
  let status = invalid ? t("status.invalid") : t("status.ready");
  let detail = error ?? "";

  if (active) {
    status = state.phase === "writing" ? t("status.generating") : t(`status.${state.phase}`);
    const p = state.progress;
    detail = p
      ? `${t(`stage.${p.stage}`)} · ${formatInteger(p.bytesWritten, language)} B`
      : t("stage.preparing");
  } else if (failed) {
    status = t("status.failed");
    detail = describeError(state.error, t);
  } else if (!invalid && state.phase === "completed") {
    status = t("status.completed");
    detail = `${formatInteger(layout.totalSize, language)} B · ${formatDuration(state.result.elapsedMs)}`;
  } else if (!invalid && state.phase === "cancelled") {
    status = t("status.cancelled");
  }

  return (
    <footer className={`statusbar state-${state.phase}`}>
      <div className="status-copy">
        <span className={`status-orb ${failed || invalid ? "error" : ""}`} />
        <div>
          <strong role="status" title={status}>
            {status}
          </strong>
          {failed ? (
            <button
              type="button"
              className="status-detail"
              title={detail}
              aria-label={`${t("action.details")} · ${detail}`}
              onClick={() => void generation.showError(detail)}
            >
              <small>{detail}</small>
            </button>
          ) : (
            <small title={detail}>{detail}</small>
          )}
        </div>
      </div>
      {active && state.progress && (
        <Progress progress={state.progress} t={t} locale={language} />
      )}
      <div className="status-actions">
        {state.phase === "completed" && (
          <button
            type="button"
            className="secondary-button"
            onClick={() => void generation.reveal(state.result.outputPath)}
          >
            {t("action.reveal")}
          </button>
        )}
        {active ? (
          <button
            type="button"
            className="cancel-button"
            disabled={state.phase !== "writing" || !state.progress}
            onClick={() => void generation.cancel()}
          >
            {t("action.cancel")}
          </button>
        ) : (
          <button
            type="button"
            className="generate-button"
            disabled={invalid || interactionLocked}
            onClick={() => void generation.generate(config)}
          >
            <span className="generate-icon" aria-hidden="true">
              ◇
            </span>
            {t("action.generate")}
          </button>
        )}
      </div>
    </footer>
  );
}

function Progress({
  progress,
  t,
  locale,
}: {
  progress: GenerationProgress;
  t: Translate;
  locale: Language;
}) {
  const { bytesWritten, totalBytes, elapsedMs } = progress;
  const percent = totalBytes > 0 ? Math.min(100, (bytesWritten / totalBytes) * 100) : 0;
  const speed = elapsedMs > 0 ? bytesWritten / (elapsedMs / 1000) : 0;
  const remaining = speed > 0 ? ((totalBytes - bytesWritten) / speed) * 1000 : 0;
  return (
    <div className="progress-area">
      <div
        className="progress-track"
        role="progressbar"
        aria-label={t("status.generating")}
        aria-valuenow={Math.round(percent)}
      >
        <i style={{ width: `${percent}%` }} />
      </div>
      <div className="progress-meta">
        <strong>{percent.toFixed(1)}%</strong>
        <span>{t(`stage.${progress.stage}`)}</span>
        <span>
          {t("progress.frame")} {progress.currentFrame}/{progress.frameCount}
        </span>
        <span>
          {formatBytes(bytesWritten, locale)} · {formatBytes(speed, locale)}/s
        </span>
        <span>
          {t("progress.remaining")} {formatDuration(remaining)}
        </span>
      </div>
    </div>
  );
}
