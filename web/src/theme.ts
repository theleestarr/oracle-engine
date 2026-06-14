export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "oracle-theme";

export type RingPalette = {
  canvasBg: string;
  ringStroke: string;
  text: string;
  labelInk: string;
  leaderLine: string;
  sectorDivider: string;
  zoomBadgeBg: string;
  zoomBadgeText: string;
};

const PALETTES: Record<ThemeMode, RingPalette> = {
  light: {
    canvasBg: "#ffffff",
    ringStroke: "#000000",
    text: "#000000",
    labelInk: "#111111",
    leaderLine: "#111111",
    sectorDivider: "rgba(0, 0, 0, 0.12)",
    zoomBadgeBg: "rgba(0, 0, 0, 0.72)",
    zoomBadgeText: "#ffffff",
  },
  dark: {
    canvasBg: "#0d0f12",
    ringStroke: "#e8eaed",
    text: "#e8eaed",
    labelInk: "#e8eaed",
    leaderLine: "#c8ccd0",
    sectorDivider: "rgba(255, 255, 255, 0.12)",
    zoomBadgeBg: "rgba(255, 255, 255, 0.12)",
    zoomBadgeText: "#e8eaed",
  },
};

let currentTheme: ThemeMode = "light";
const listeners = new Set<(theme: ThemeMode) => void>();

export function getTheme(): ThemeMode {
  return currentTheme;
}

export function getRingPalette(theme: ThemeMode = currentTheme): RingPalette {
  return PALETTES[theme];
}

export function setTheme(theme: ThemeMode): void {
  currentTheme = theme;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  for (const fn of listeners) fn(theme);
}

export function toggleTheme(): ThemeMode {
  setTheme(currentTheme === "dark" ? "light" : "dark");
  return currentTheme;
}

export function initTheme(): ThemeMode {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === "dark" || saved === "light") {
    currentTheme = saved;
  } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
    currentTheme = "dark";
  }
  document.documentElement.dataset.theme = currentTheme;
  return currentTheme;
}

export function onThemeChange(fn: (theme: ThemeMode) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function themeToggleLabel(theme: ThemeMode = currentTheme): string {
  return theme === "dark" ? "Light mode" : "Dark mode";
}

export function bindThemeToggle(button: HTMLButtonElement): void {
  const sync = () => {
    button.textContent = themeToggleLabel();
    button.setAttribute(
      "aria-pressed",
      getTheme() === "dark" ? "true" : "false"
    );
  };
  sync();
  button.addEventListener("click", () => {
    toggleTheme();
    sync();
  });
  onThemeChange(sync);
}
