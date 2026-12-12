import { useEffect, useMemo, useState } from "react";
import { normalizeFontSize } from "../fontSize";
import { createTranslator } from "../i18n";
import type { Language, ThemeId } from "../types";

export const LANGUAGES: readonly Language[] = ["zh-CN", "en-US"];

export const THEME_OPTIONS: readonly {
  value: ThemeId;
  label: string;
  tone: "dark" | "light";
  background: string;
  surface: string;
  accent: string;
}[] = [
  {
    value: "deep-sea",
    label: "theme.deepSea",
    tone: "dark",
    background: "#071417",
    surface: "#143138",
    accent: "#32d6d2",
  },
  {
    value: "obsidian-violet",
    label: "theme.obsidianViolet",
    tone: "dark",
    background: "#100d16",
    surface: "#2a2037",
    accent: "#b58cff",
  },
  {
    value: "deep-space",
    label: "theme.deepSpace",
    tone: "dark",
    background: "#070c1b",
    surface: "#14264a",
    accent: "#5597ff",
  },
  {
    value: "glacier",
    label: "theme.glacier",
    tone: "light",
    background: "#eaf6f6",
    surface: "#ffffff",
    accent: "#008d95",
  },
  {
    value: "mist-violet",
    label: "theme.mistViolet",
    tone: "light",
    background: "#f4eff8",
    surface: "#fffaff",
    accent: "#8552b4",
  },
  {
    value: "clear-sky",
    label: "theme.clearSky",
    tone: "light",
    background: "#edf5fc",
    surface: "#ffffff",
    accent: "#2874c7",
  },
];

function loadTheme(stored: string | null): ThemeId {
  const theme = THEME_OPTIONS.find((option) => option.value === stored);
  if (theme) return theme.value;

  // Migrate the previous separate color scheme and palette settings.
  const scheme = localStorage.getItem("graw-theme") ?? "system";
  const palette = localStorage.getItem("graw-palette") ?? "cyan";
  const light =
    scheme === "light" ||
    (scheme === "system" && window.matchMedia("(prefers-color-scheme: light)").matches);
  if (palette === "violet") return light ? "mist-violet" : "obsidian-violet";
  if (palette === "blue") return light ? "clear-sky" : "deep-space";
  return light ? "glacier" : "deep-sea";
}

function usePreference<T extends string>(key: string, normalize: (value: string | null) => T) {
  const [value, setValue] = useState(() => normalize(localStorage.getItem(key)));
  useEffect(() => localStorage.setItem(key, value), [key, value]);
  return [value, setValue] as const;
}

export function usePreferences() {
  const [language, onLanguageChange] = usePreference(
    "graw-language",
    (stored) => LANGUAGES.find((value) => value === stored) ?? "zh-CN",
  );
  const [theme, onThemeChange] = usePreference("graw-theme-v2", loadTheme);
  const [fontSize, onFontSizeChange] = usePreference("graw-font-size", normalizeFontSize);
  const t = useMemo(() => createTranslator(language), [language]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.fontSize = fontSize;
    document.title = `gRAW · ${t("app.subtitle")}`;
  }, [fontSize, language, theme, t]);

  return { language, onLanguageChange, theme, onThemeChange, fontSize, onFontSizeChange, t };
}
