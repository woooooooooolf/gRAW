import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { FONT_SIZES } from "../fontSize";
import { LANGUAGES, THEME_OPTIONS } from "../hooks/usePreferences";
import type { Translate } from "../i18n";
import type { FontSize, Language, ThemeId } from "../types";

type ToolbarPanel = "language" | "theme" | "font";

export function HeaderToolbar({
  language,
  onLanguageChange,
  theme,
  onThemeChange,
  fontSize,
  onFontSizeChange,
  aboutOpen,
  onAbout,
  t,
}: {
  language: Language;
  onLanguageChange: (value: Language) => void;
  theme: ThemeId;
  onThemeChange: (value: ThemeId) => void;
  fontSize: FontSize;
  onFontSizeChange: (value: FontSize) => void;
  aboutOpen: boolean;
  onAbout: () => void;
  t: Translate;
}) {
  const [panel, setPanel] = useState<ToolbarPanel | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function toggle(name: ToolbarPanel) {
    return (event: MouseEvent<HTMLButtonElement>) => {
      trigger.current = event.currentTarget;
      setPanel((current) => (current === name ? null : name));
    };
  }

  useEffect(() => {
    if (!panel) return;
    function closeOnOutside(event: PointerEvent | FocusEvent) {
      if (
        event.target instanceof Node &&
        !trigger.current?.parentElement?.contains(event.target)
      ) {
        setPanel(null);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      trigger.current?.focus();
      setPanel(null);
    }
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("focusin", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("focusin", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [panel]);

  function choose<T>(action: (value: T) => void, value: T) {
    action(value);
    trigger.current?.focus();
    setPanel(null);
  }

  return (
    <header className="topbar">
      <div className="toolbar">
        <ToolbarMenu
          label={t("header.language")}
          icon="language"
          open={panel === "language"}
          onToggle={toggle("language")}
        >
          <div className="simple-option-list">
            {LANGUAGES.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={language === value}
                className={language === value ? "selected" : ""}
                onClick={() => choose(onLanguageChange, value)}
              >
                <span>{value === "zh-CN" ? "中文" : "EN"}</span>
                <strong>{value === "zh-CN" ? "中文" : "English"}</strong>
              </button>
            ))}
          </div>
        </ToolbarMenu>

        <ToolbarMenu
          label={t("header.theme")}
          icon="theme"
          open={panel === "theme"}
          wide
          onToggle={toggle("theme")}
        >
          {(["dark", "light"] as const).map((tone) => (
            <div className="menu-section" key={tone}>
              <span className="menu-section-title">
                {t(tone === "dark" ? "theme.darkGroup" : "theme.lightGroup")}
              </span>
              <div className="theme-grid">
                {THEME_OPTIONS.filter((option) => option.tone === tone).map((option) => (
                  <button
                    type="button"
                    key={option.value}
                    aria-pressed={theme === option.value}
                    className={theme === option.value ? "selected" : ""}
                    onClick={() => choose(onThemeChange, option.value)}
                  >
                    <i
                      className="theme-swatch"
                      style={
                        {
                          "--swatch-bg": option.background,
                          "--swatch-surface": option.surface,
                          "--swatch-accent": option.accent,
                        } as CSSProperties
                      }
                    />
                    <span>{t(option.label)}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </ToolbarMenu>

        <ToolbarMenu
          label={t("header.fontSize")}
          icon="font"
          open={panel === "font"}
          onToggle={toggle("font")}
        >
          <div className="font-options">
            {FONT_SIZES.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={fontSize === value}
                className={fontSize === value ? "selected" : ""}
                onClick={() => choose(onFontSizeChange, value)}
              >
                <strong className={`font-sample ${value}`}>A</strong>
                <span>{t(`font.${value}`)}</span>
              </button>
            ))}
          </div>
        </ToolbarMenu>

        <button
          type="button"
          className={`toolbar-icon ${aboutOpen ? "active" : ""}`}
          title={t("header.about")}
          aria-label={t("header.about")}
          onClick={() => {
            setPanel(null);
            onAbout();
          }}
        >
          <ToolbarIcon kind="about" />
        </button>
      </div>
    </header>
  );
}

function ToolbarMenu({
  label,
  icon,
  open,
  wide = false,
  onToggle,
  children,
}: {
  label: string;
  icon: ToolbarPanel;
  open: boolean;
  wide?: boolean;
  onToggle: (event: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <div className="toolbar-menu">
      <button
        type="button"
        className={`toolbar-icon ${open ? "active" : ""}`}
        title={label}
        aria-label={label}
        aria-controls={open ? `toolbar-${icon}` : undefined}
        aria-expanded={open}
        onClick={onToggle}
      >
        <ToolbarIcon kind={icon} />
      </button>
      {open && (
        <div id={`toolbar-${icon}`} className={`toolbar-popover ${wide ? "wide" : ""}`}>
          {children}
        </div>
      )}
    </div>
  );
}

function ToolbarIcon({ kind }: { kind: ToolbarPanel | "about" }) {
  if (kind === "language") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8" />
        <path d="M4.5 12h15M12 4c2.4 2.3 3.5 5 3.5 8s-1.1 5.7-3.5 8c-2.4-2.3-3.5-5-3.5-8S9.6 6.3 12 4Z" />
      </svg>
    );
  }
  if (kind === "theme") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 4v16a8 8 0 0 0 0-16Z" className="icon-fill" />
      </svg>
    );
  }
  if (kind === "font") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m5 18 5-13h2l5 13M7 13h8M16 9h4M18 9v9" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 10v6M12 7.3v.2" />
    </svg>
  );
}
