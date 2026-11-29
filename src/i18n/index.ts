import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en";
import type { Lang } from "../../shared/types";
import hi from "./hi";

export const LANGUAGES: { code: Lang; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "hi", label: "हिन्दी", short: "हि" },
];

const STORAGE_KEY = "chukta.lang";

function initialLanguage(): Lang {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "en" || saved === "hi") return saved;
  return navigator.languages.some((l) => l.toLowerCase().startsWith("hi")) ? "hi" : "en";
}

/** True once the person has picked a language on this device. */
export function hasSavedLanguage(): boolean {
  return localStorage.getItem(STORAGE_KEY) !== null;
}

export function setLanguage(lang: Lang) {
  localStorage.setItem(STORAGE_KEY, lang);
  void i18n.changeLanguage(lang);
}

i18n.on("languageChanged", (lang) => {
  document.documentElement.lang = lang;
});

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, hi: { translation: hi } },
  lng: initialLanguage(),
  fallbackLng: "en",
  // React already escapes output.
  interpolation: { escapeValue: false },
});

document.documentElement.lang = i18n.language;

export default i18n;
