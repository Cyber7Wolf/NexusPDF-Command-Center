export type AppThemeId = 'velvet-dusk' | 'warm-noir' | 'silk-daylight';

export interface AppThemeMeta {
  id: AppThemeId;
  label: string;
  shortLabel: string;
  description: string;
  isDark: boolean;
  themeColor: string;
  swatchStart: string;
  swatchEnd: string;
}

export const APP_THEMES: AppThemeMeta[] = [
  {
    id: 'velvet-dusk',
    label: 'Velvet Dusk',
    shortLabel: 'Velvet',
    description: 'Deep zinc-obsidian canvas with electric violet & warm rose-coral',
    isDark: true,
    themeColor: '#09090B',
    swatchStart: '#8B5CF6',
    swatchEnd: '#F43F5E',
  },
  {
    id: 'warm-noir',
    label: 'Warm Noir',
    shortLabel: 'Noir',
    description: 'Zero-blue-light warm charcoal with champagne gold & terracotta',
    isDark: true,
    themeColor: '#141210',
    swatchStart: '#EAB308',
    swatchEnd: '#EA580C',
  },
  {
    id: 'silk-daylight',
    label: 'Silk Daylight',
    shortLabel: 'Silk',
    description: 'Crisp alabaster daylight with royal indigo & magenta',
    isDark: false,
    themeColor: '#F8F9FB',
    swatchStart: '#6366F1',
    swatchEnd: '#EC4899',
  },
];

const THEME_STORAGE_KEY = 'nexuspdf_theme_v1';
export const THEME_CHANGED_EVENT = 'nexuspdf:theme-changed';

export function getSavedTheme(): AppThemeId {
  if (typeof window === 'undefined') return 'velvet-dusk';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'velvet-dusk' || raw === 'warm-noir' || raw === 'silk-daylight') {
      return raw;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'velvet-dusk';
}

export function applyAppTheme(themeId: AppThemeId, persist = true): AppThemeMeta {
  const meta = APP_THEMES.find((t) => t.id === themeId) ?? APP_THEMES[0];

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', meta.id);
    if (meta.isDark) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', meta.themeColor);
    }
  }

  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, meta.id);
    } catch {
      // Ignore quota errors
    }
    window.dispatchEvent(new CustomEvent(THEME_CHANGED_EVENT, { detail: meta.id }));
  }

  return meta;
}
