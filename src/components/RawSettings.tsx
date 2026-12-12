import type { ReactNode } from "react";
import {
  bitDepthsFor,
  cfaLabel,
  channelsFor,
  hexByte,
  maxValue,
  storageLabel,
  testPatternGroupsFor,
  withBitDepth,
  withCfaPattern,
  withStorageFormat,
} from "../config";
import type { RawForm } from "../hooks/useRawForm";
import type { Translate } from "../i18n";
import {
  type BitAlignment,
  CFA_PATTERNS,
  type Endianness,
  type Language,
  STORAGE_FORMATS,
} from "../types";
import { CfaPreview } from "./CfaPreview";
import { NumberField, SelectField } from "./FormControls";
import { LayoutSummary } from "./LayoutSummary";

interface SettingsProps {
  form: RawForm;
  t: Translate;
}

interface CardProps {
  name: "image" | "pattern" | "file" | "storage" | "summary";
  t: Translate;
  children: ReactNode;
}

function Card({ name, t, children }: CardProps) {
  return (
    <section className={`card ${name}-card`}>
      <div className="card-heading">
        <div>
          <h2>{t(`section.${name}`)}</h2>
          <p>{t(`section.${name}Hint`)}</p>
        </div>
        <span className="heading-line" />
      </div>
      <div className="card-content">{children}</div>
    </section>
  );
}

function ImageSettings({ form, t }: SettingsProps) {
  const { editor, number, update } = form;
  return (
    <Card name="image" t={t}>
      <div className="card-split">
        <div className="form-grid compact">
          <NumberField id="width" {...number("width")} suffix="px" />
          <NumberField id="height" {...number("height")} suffix="px" />
          <SelectField
            id="cfa"
            label={t("field.cfa")}
            value={editor.cfaPattern}
            onChange={(value) => update((current) => withCfaPattern(current, value))}
            options={CFA_PATTERNS.map((value) => ({ value, label: cfaLabel(value) }))}
            className="span-2"
          />
        </div>
        <CfaPreview
          pattern={editor.cfaPattern}
          values={editor.pixelValues}
          maxValue={maxValue(editor.bitDepth)}
        />
      </div>
    </Card>
  );
}

const fills = [
  ["offset-fill", "offsetFill"],
  ["row-fill", "rowPaddingFill"],
  ["frame-fill", "framePaddingFill"],
] as const;

function PatternSettings({ form, t }: SettingsProps) {
  const { editor, number, pixel, update } = form;
  const { cfaPattern, testPattern } = editor;
  const maxPixelValue = maxValue(editor.bitDepth);
  const patternGroups = testPatternGroupsFor(cfaPattern).map((group) => ({
    label: t(`patternGroup.${group.id}`),
    options: group.patterns.map((value) => ({ value, label: t(`pattern.${value}`) })),
  }));
  return (
    <Card name="pattern" t={t}>
      <div className="pattern-top">
        <div
          className={`pattern-banner pattern-${testPattern}`}
          role="img"
          aria-label={t(`pattern.${testPattern}`)}
        />
        <div className="pattern-controls">
          <SelectField
            id="pattern"
            label={t("field.pattern")}
            value={testPattern}
            onChange={(value) => update((current) => ({ ...current, testPattern: value }))}
            optionGroups={patternGroups}
            error={form.errorFor("testPattern")}
          />
          {testPattern === "graySteps" && (
            <NumberField id="gray-steps" {...number("graySteps")} />
          )}
          {testPattern === "checkerboard" && (
            <NumberField id="checker-size" {...number("checkerSize")} suffix="px" />
          )}
          {testPattern === "randomNoise" && (
            <NumberField id="noise-seed" {...number("noiseSeed")} />
          )}
        </div>
      </div>
      {testPattern === "fixed" && (
        <div className={`channel-grid ${cfaPattern === "mono" ? "mono" : ""}`}>
          {channelsFor(cfaPattern).map((key) => (
            <NumberField
              key={key}
              id={`pixel-${key}`}
              {...pixel(key)}
              suffix={`/ ${maxPixelValue}`}
            />
          ))}
        </div>
      )}
      <div className="fill-grid">
        {fills.map(([id, key]) => (
          <div key={id} className="fill-field">
            <NumberField id={id} {...number(key)} />
            <code>{form.errorFor(key) ? "—" : hexByte(editor[key])}</code>
          </div>
        ))}
      </div>
    </Card>
  );
}

function StorageSettings({ form, t }: SettingsProps) {
  const { editor, update } = form;
  const { storageFormat, bitDepth } = editor;
  const unpacked16 = storageFormat === "unpacked16";
  const note = storageFormat.startsWith("mipi") ? "mipiLayout" : storageFormat;
  return (
    <Card name="storage" t={t}>
      <div className="storage-grid">
        <SelectField
          id="storage"
          label={t("field.storage")}
          value={storageFormat}
          onChange={(value) => update((current) => withStorageFormat(current, value))}
          options={STORAGE_FORMATS.map((value) => ({ value, label: storageLabel(value) }))}
        />
        <SelectField
          id="bit-depth"
          label={t("field.bitDepth")}
          value={bitDepth}
          onChange={(value) => update((current) => withBitDepth(current, value))}
          options={bitDepthsFor(storageFormat).map((value) => ({
            value,
            label: `${value} bit`,
          }))}
          error={form.errorFor("bitDepth")}
          disabled={!unpacked16}
        />
        <SelectField<Endianness>
          id="endian"
          label={t("field.endian")}
          value={editor.endianness}
          onChange={(value) => update((current) => ({ ...current, endianness: value }))}
          options={[
            { value: "little", label: t("endian.little") },
            { value: "big", label: t("endian.big") },
          ]}
          disabled={!unpacked16}
        />
        <SelectField<BitAlignment>
          id="bit-align"
          label={t("field.bitAlignment")}
          value={editor.bitAlignment}
          onChange={(value) => update((current) => ({ ...current, bitAlignment: value }))}
          options={[
            { value: "lsb", label: t("align.lsb") },
            { value: "msb", label: t("align.msb") },
          ]}
          disabled={!unpacked16 || bitDepth === 16}
        />
      </div>
      <div className="format-note">
        <span className="status-orb" />
        {t(`note.${note}`)}
      </div>
    </Card>
  );
}

function FileSettings({ form, t }: SettingsProps) {
  const { number } = form;
  return (
    <Card name="file" t={t}>
      <div className="file-grid">
        <NumberField id="frames" {...number("frameCount")} />
        <NumberField id="offset" {...number("fileOffset")} suffix="B" />
        <NumberField id="row-align" {...number("rowAlignment")} suffix="B" />
        <NumberField id="frame-align" {...number("frameAlignment")} suffix="B" />
      </div>
    </Card>
  );
}

export function RawSettings({ form, t, language }: SettingsProps & { language: Language }) {
  return (
    <div className="workspace-grid">
      <ImageSettings form={form} t={t} />
      <PatternSettings form={form} t={t} />
      <StorageSettings form={form} t={t} />
      <FileSettings form={form} t={t} />
      <Card name="summary" t={t}>
        <LayoutSummary
          config={form.effectiveConfig}
          layout={form.layout}
          t={t}
          locale={language}
        />
      </Card>
    </div>
  );
}
