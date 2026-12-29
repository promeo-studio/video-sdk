import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { StudioLocale } from "@prompthon/promeo-studio-core";
import { english, chinese } from "./messages.js";
export interface LocaleProps {
  locale?: StudioLocale;
  defaultLocale?: StudioLocale;
  onLocaleChange?: (locale: StudioLocale) => void;
}
type I18n = {
  locale: StudioLocale;
  setLocale: (value: StudioLocale) => void;
  t: (
    message: string | number,
    values?: Record<string, string | number>,
  ) => string;
};
const Context = createContext<I18n | null>(null);
export function systemLocale(
  language = typeof navigator === "undefined" ? "en" : navigator.language,
): StudioLocale {
  return language.toLowerCase().startsWith("zh") ? "zh-CN" : "en";
}
export function translate(
  message: string | number,
  locale: StudioLocale,
  values: Record<string, string | number> = {},
) {
  const input = String(message),
    translated = (locale === "en" ? english : chinese)[input] ?? input;
  return translated.replace(/\{(\w+)\}/g, (all, key) =>
    key in values ? String(values[key]) : all,
  );
}
export function I18nProvider({
  children,
  locale,
  defaultLocale,
  onLocaleChange,
}: LocaleProps & { children: React.ReactNode }) {
  const parent = useContext(Context),
    [chosen, setChosen] = useState<StudioLocale>(() => {
      try {
        const saved = localStorage.getItem("prompthon-video-ui-locale");
        if (saved === "en" || saved === "zh-CN") return saved;
      } catch {}
      return defaultLocale ?? systemLocale();
    });
  const inherited = Boolean(
      parent && !locale && !defaultLocale && !onLocaleChange,
    ),
    current = locale ?? chosen;
  const value = useMemo<I18n>(
    () => ({
      locale: current,
      setLocale: (next) => {
        setChosen(next);
        onLocaleChange?.(next);
        try {
          localStorage.setItem("prompthon-video-ui-locale", next);
        } catch {}
      },
      t: (message, values) => translate(message, current, values),
    }),
    [current, onLocaleChange],
  );
  return (
    <Context.Provider value={inherited ? parent : value}>
      {children}
    </Context.Provider>
  );
}
const fallback: I18n = {
  locale: "en",
  setLocale: () => {},
  t: (message) => String(message),
};
export function useI18n() {
  return useContext(Context) ?? fallback;
}
export function LocaleSwitcher() {
  const { locale, setLocale, t } = useI18n();
  return (
    <button
      type="button"
      aria-label={t("Switch interface language")}
      title={t("Switch interface language")}
      onClick={() => setLocale(locale === "en" ? "zh-CN" : "en")}
    >
      {locale === "en" ? "中文" : "English"}
    </button>
  );
}
