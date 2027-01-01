import type { ThemeId } from "../types";

export function resolveThemeId(_value?: string | null): ThemeId {
  return "charcoal";
}

export function applyDocumentTheme(_themeId?: string | null): ThemeId {
  const resolved: ThemeId = "charcoal";
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", resolved);
    document.documentElement.classList.add("dark");
  }
  return resolved;
}
