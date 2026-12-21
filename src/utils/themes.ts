import type { ThemeId } from "../types";

export function resolveThemeId(value?: string | null): ThemeId {
  return value === "light" ? "light" : "charcoal";
}

export function applyDocumentTheme(themeId?: string | null): ThemeId {
  const resolved = resolveThemeId(themeId);
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", resolved);
    if (resolved === "light") {
      document.documentElement.classList.remove("dark");
    } else {
      document.documentElement.classList.add("dark");
    }
  }
  return resolved;
}
