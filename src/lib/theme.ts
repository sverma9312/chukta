import { useEffect, useState } from "react";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "chukta_theme";

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  const val = localStorage.getItem(STORAGE_KEY);
  if (val === "light" || val === "dark" || val === "system") return val;
  return "system";
}

export function applyTheme(pref: ThemePreference): ResolvedTheme {
  if (typeof document === "undefined") return "light";
  const resolved = pref === "system" ? getSystemTheme() : pref;
  const isDark = resolved === "dark";

  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.classList.toggle("light", !isDark);

  // Update mobile status bar theme-color
  const metaTheme = document.querySelector('meta[name="theme-color"]:not([media])');
  if (metaTheme) {
    metaTheme.setAttribute("content", isDark ? "#0F0E17" : "#F6F5F1");
  }

  return resolved;
}

// Global listeners for cross-component sync
type Listener = () => void;
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((l) => l());
}

export function useTheme() {
  const [pref, setPrefState] = useState<ThemePreference>(getStoredThemePreference);
  const [resolved, setResolvedState] = useState<ResolvedTheme>(() =>
    pref === "system" ? getSystemTheme() : pref,
  );

  useEffect(() => {
    const handleUpdate = () => {
      const currentPref = getStoredThemePreference();
      setPrefState(currentPref);
      setResolvedState(currentPref === "system" ? getSystemTheme() : currentPref);
    };

    listeners.add(handleUpdate);

    // Watch system changes when preference is "system"
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemChange = () => {
      if (getStoredThemePreference() === "system") {
        applyTheme("system");
        handleUpdate();
      }
    };
    media.addEventListener("change", handleSystemChange);

    return () => {
      listeners.delete(handleUpdate);
      media.removeEventListener("change", handleSystemChange);
    };
  }, []);

  const setTheme = (next: ThemePreference) => {
    localStorage.setItem(STORAGE_KEY, next);
    applyTheme(next);
    setPrefState(next);
    setResolvedState(next === "system" ? getSystemTheme() : next);
    notify();
  };

  const toggleTheme = () => {
    const next: ThemePreference = resolved === "dark" ? "light" : "dark";
    setTheme(next);
  };

  return {
    theme: resolved,
    preference: pref,
    setTheme,
    toggleTheme,
    isDark: resolved === "dark",
  };
}
