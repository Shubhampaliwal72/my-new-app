import { useLayoutEffect, useState } from 'react';
import { electronBridge } from '../../integrations/electron/bridge';
import { CONFIG } from '../../config/env';

export type ThemeMode = 'dark' | 'light';

/** One owner for the existing preference and both CSS/Tailwind theme selectors. */
export function useTheme() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('lan_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch { /* Storage can be unavailable in a browser session. */ }
    return CONFIG.defaultTheme;
  });

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = themeMode;
    document.documentElement.classList.toggle('dark', themeMode === 'dark');
    void electronBridge.setTitleBarTheme?.(themeMode).catch(() => { /* Browser and older hosts retain their own window frame. */ });
    try {
      localStorage.setItem('lan_theme', themeMode);
    } catch { /* Theme switching still works without persisted storage. */ }
  }, [themeMode]);

  return { themeMode, setThemeMode, isLight: themeMode === 'light' };
}
