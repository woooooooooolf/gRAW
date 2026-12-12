import { Channel, invoke } from "@tauri-apps/api/core";
import { confirm, message, save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useState } from "react";
import { defaultFileName } from "../config";
import type { Translate } from "../i18n";
import type { GenerationProgress, GenerationResult, RawConfig } from "../types";

interface SaveTarget {
  outputPath: string;
  mode: "create" | "nativeConfirmed" | "confirmOverwrite";
}

interface TaskError {
  code: string;
  detail?: string;
}

type GenerationState =
  | { phase: "idle" | "selecting" | "cancelled" }
  | {
      phase: "writing" | "cancelling" | "committing";
      id: number;
      progress: GenerationProgress | null;
    }
  | { phase: "completed"; result: GenerationResult }
  | { phase: "failed"; error: TaskError };

function taskError(error: unknown): TaskError {
  if (typeof error === "object" && error && "code" in error && typeof error.code === "string") {
    return {
      code: error.code,
      detail: "detail" in error && typeof error.detail === "string" ? error.detail : undefined,
    };
  }
  return { code: "internal", detail: String(error) };
}

export function describeError(error: TaskError, t: Translate) {
  const key = `task.${error.code}`;
  const description = t(key);
  return [description === key ? t("task.internal") : description, error.detail]
    .filter(Boolean)
    .join("\n");
}

async function chooseOutput(config: RawConfig, t: Translate) {
  const selectedPath = await save({
    title: t("dialog.saveTitle"),
    defaultPath: defaultFileName(config),
    filters: [{ name: t("dialog.rawFiles"), extensions: ["raw"] }],
  });
  if (!selectedPath) return null;

  const target = await invoke<SaveTarget>("prepare_output", { selectedPath });
  if (target.mode === "confirmOverwrite") {
    const accepted = await confirm(`${t("dialog.overwrite")}\n\n${target.outputPath}`, {
      title: t("dialog.overwriteTitle"),
      kind: "warning",
      okLabel: t("action.replace"),
      cancelLabel: t("action.keep"),
    });
    if (!accepted) return null;
  }
  return {
    outputPath: target.outputPath,
    overwrite: target.mode === "nativeConfirmed" || target.mode === "confirmOverwrite",
  };
}

export function useGeneration(t: Translate) {
  const [state, setState] = useState<GenerationState>({ phase: "idle" });
  const interactionLocked = state.phase === "selecting" || "id" in state;

  function resetFeedback() {
    if (!interactionLocked && state.phase !== "idle") setState({ phase: "idle" });
  }

  async function generate(config: RawConfig) {
    if (interactionLocked) return;
    setState({ phase: "selecting" });
    try {
      // Keep byte-accurate bigint previews local. Rust independently checks the same snapshot.
      await invoke("calculate_layout", { config });
      const target = await chooseOutput(config, t);
      if (!target) {
        setState({ phase: "idle" });
        return;
      }

      const onProgress = new Channel<GenerationProgress>();
      const id = onProgress.id;
      onProgress.onmessage = (progress) => {
        setState((current) => {
          if (!("id" in current) || current.id !== id) return current;
          const phase = progress.stage === "finalizing" ? "committing" : current.phase;
          return { ...current, progress, phase };
        });
      };
      setState({ phase: "writing", id, progress: null });
      const result = await invoke<GenerationResult>("generate_raw", {
        request: { ...target, config },
        onProgress,
      });
      setState({ phase: "completed", result });
    } catch (cause) {
      const error = taskError(cause);
      setState(
        error.code === "generation_cancelled"
          ? { phase: "cancelled" }
          : { phase: "failed", error },
      );
    }
  }

  async function cancel() {
    if (state.phase !== "writing" || !state.progress) return;
    const requestId = state.id;
    try {
      const accepted = await invoke<boolean>("cancel_generation", { requestId });
      // Completion may arrive before the response to the cancellation request.
      if (accepted) {
        setState((current) =>
          current.phase === "writing" && current.id === requestId
            ? { ...current, phase: "cancelling" }
            : current,
        );
      }
    } catch (error) {
      await showError(describeError(taskError(error), t));
    }
  }

  async function showError(detail: string) {
    await message(detail, { title: t("dialog.errorTitle"), kind: "error" });
  }

  async function reveal(outputPath: string) {
    try {
      await revealItemInDir(outputPath);
    } catch (error) {
      await showError(describeError(taskError(error), t));
    }
  }

  return { state, interactionLocked, resetFeedback, generate, cancel, reveal, showError };
}

export type GenerationController = ReturnType<typeof useGeneration>;
