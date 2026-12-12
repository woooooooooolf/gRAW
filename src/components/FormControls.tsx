import type { ReactNode } from "react";
import { normalizeUnsignedInteger } from "../input";

interface ControlProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  className?: string;
}

function Field({
  id,
  label,
  error,
  hint,
  className = "",
  children,
}: ControlProps & { children: ReactNode }) {
  return (
    <div className={`field ${error ? "field-error" : ""} ${className}`}>
      <label htmlFor={id} title={label}>
        {label}
      </label>
      {children}
      {(error || hint) && (
        <span id={`${id}-message`} className={error ? "field-message error" : "field-message"}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

function accessibilityProps({ id, error, hint }: ControlProps, longValue?: string) {
  return {
    id,
    "aria-invalid": Boolean(error),
    "aria-describedby": error || hint ? `${id}-message` : undefined,
    title: error || hint || longValue,
  };
}

interface NumberFieldProps extends ControlProps {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  suffix?: string;
}

export function NumberField({ value, onChange, onBlur, suffix, ...field }: NumberFieldProps) {
  return (
    <Field {...field}>
      <div className="input-shell">
        <input
          {...accessibilityProps(field, value.length > 10 ? value : undefined)}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={value}
          onBlur={onBlur}
          onChange={(event) => {
            const raw = event.currentTarget.value;
            if (/^\d*$/.test(raw)) onChange(normalizeUnsignedInteger(raw));
          }}
        />
        {suffix && <span className="input-suffix">{suffix}</span>}
      </div>
    </Field>
  );
}

interface SelectOption<T> {
  value: T;
  label: string;
}

interface SelectOptionGroup<T> {
  label: string;
  options: SelectOption<T>[];
}

interface SelectFieldProps<T> extends ControlProps {
  value: T;
  onChange: (value: T) => void;
  options?: SelectOption<T>[];
  optionGroups?: SelectOptionGroup<T>[];
  disabled?: boolean;
}

function renderOption<T extends string | number>({ value, label }: SelectOption<T>) {
  return (
    <option key={value} value={value}>
      {label}
    </option>
  );
}

export function SelectField<T extends string | number>({
  value,
  onChange,
  options = [],
  optionGroups = [],
  disabled,
  ...field
}: SelectFieldProps<T>) {
  function select(raw: string) {
    const choices = optionGroups.length
      ? optionGroups.flatMap((group) => group.options)
      : options;
    const choice = choices.find((option) => String(option.value) === raw);
    if (choice) onChange(choice.value);
  }

  return (
    <Field {...field}>
      <div className="select-shell">
        <select
          {...accessibilityProps(field)}
          value={value}
          disabled={disabled}
          onChange={(event) => select(event.currentTarget.value)}
        >
          {optionGroups.length > 0
            ? optionGroups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.options.map(renderOption)}
                </optgroup>
              ))
            : options.map(renderOption)}
        </select>
        <span className="select-chevron">⌄</span>
      </div>
    </Field>
  );
}
