import { useMemo, useState } from "react";
import { type ConfigIssue, DEFAULT_CONFIG, evaluateConfig } from "../config";
import type { Translate } from "../i18n";
import type { PixelValues, RawConfig } from "../types";

type NumberKey = {
  [Key in keyof RawConfig]: RawConfig[Key] extends number ? Key : never;
}[keyof RawConfig];

const fieldNames: Record<string, string> = {
  testPattern: "pattern",
  rowPaddingFill: "rowFill",
  framePaddingFill: "frameFill",
};

function labelFor(field: string, t: Translate) {
  const name = fieldNames[field] ?? field.replace(/^pixelValues\./, "");
  return t(`field.${name}`);
}

function issueMessage(issue: ConfigIssue, t: Translate) {
  if ("min" in issue) {
    return t("error.integerRange")
      .replace("{min}", String(issue.min))
      .replace("{max}", String(issue.max));
  }
  return t(`error.${issue.code}`);
}

export function useRawForm(t: Translate, resetFeedback: () => void) {
  const [editor, setEditor] = useState(DEFAULT_CONFIG);
  // Only blank or oversized input needs text in addition to its numeric value.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const { effectiveConfig, errors, layout } = useMemo(() => evaluateConfig(editor), [editor]);
  const emptyField = Object.keys(drafts).find((key) => drafts[key] === "");

  function clearDraft(key: string) {
    setDrafts((current) => {
      if (current[key] === undefined) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function update(transform: (current: RawConfig) => RawConfig) {
    if (emptyField) clearDraft(emptyField);
    setEditor(transform);
    resetFeedback();
  }

  function errorFor(key: string) {
    if (drafts[key] === "") return t("error.required");
    if (errors[key]) return issueMessage(errors[key], t);
  }

  function firstError() {
    const key = emptyField ?? Object.keys(errors)[0];
    if (!key) return undefined;
    if (key === "totalSize") return errorFor(key);
    return `${labelFor(key, t)} · ${errorFor(key)}`;
  }

  function bindNumber(
    key: string,
    value: number,
    change: (current: RawConfig, next: number) => RawConfig,
  ) {
    const draft = drafts[key];
    // A format or bit-depth switch can clamp the numeric editor value.
    const showDraft = draft !== undefined && (draft === "" || Number(draft) === value);
    return {
      label: labelFor(key, t),
      value: showDraft ? draft : String(value),
      error: errorFor(key),
      onChange(text: string) {
        const next = Number(text);
        if (text === "" || !Number.isSafeInteger(next)) {
          setDrafts((current) => ({ ...current, [key]: text }));
        } else if (draft !== undefined) {
          clearDraft(key);
        }
        if (text !== "") setEditor((current) => change(current, next));
        resetFeedback();
      },
      onBlur() {
        // Removing the blank draft restores both the value and its validity.
        if (draft === "") clearDraft(key);
      },
    };
  }

  function number(key: NumberKey) {
    return bindNumber(key, editor[key], (current, value) => ({ ...current, [key]: value }));
  }

  function pixel(key: keyof PixelValues) {
    return bindNumber(`pixelValues.${key}`, editor.pixelValues[key], (current, value) => ({
      ...current,
      pixelValues: { ...current.pixelValues, [key]: value },
    }));
  }

  return {
    editor,
    effectiveConfig,
    update,
    number,
    pixel,
    errorFor,
    layout: emptyField ? null : layout,
    firstErrorMessage: firstError(),
  };
}

export type RawForm = ReturnType<typeof useRawForm>;
