'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';

export type ThemeMode = 'dark' | 'light' | 'system';
export type CloseAction = 'minimize' | 'quit';

export interface ThemeSettings {
  themeMode: ThemeMode;
  accentColor: string;
  closeAction: CloseAction;
}

export const PRESET_ACCENT_COLORS = [
  { name: 'Monochrome', hex: '#F5F5F5', lightHex: '#18181B' },
  { name: 'Emerald', hex: '#10B981', lightHex: '#059669' },
  { name: 'Electric Blue', hex: '#3B82F6', lightHex: '#2563EB' },
  { name: 'Violet', hex: '#8B5CF6', lightHex: '#7C3AED' },
  { name: 'Amber', hex: '#F59E0B', lightHex: '#D97706' },
  { name: 'Crimson', hex: '#EF4444', lightHex: '#DC2626' },
];

interface ThemeContextType {
  settings: ThemeSettings;
  resolvedTheme: 'dark' | 'light';
  setThemeMode: (mode: ThemeMode) => void;
  setAccentColor: (hex: string) => void;
  setCloseAction: (action: CloseAction) => void;
}

const DEFAULT_SETTINGS: ThemeSettings = {
  themeMode: 'dark',
  accentColor: '#F5F5F5',
  closeAction: 'minimize',
};

const ThemeContext = createContext<ThemeContextType>({
  settings: DEFAULT_SETTINGS,
  resolvedTheme: 'dark',
  setThemeMode: () => {},
  setAccentColor: () => {},
  setCloseAction: () => {},
});

export const useTheme = () => useContext(ThemeContext);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<ThemeSettings>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('lan_messenger_theme_settings');
        if (saved) {
          const parsed = JSON.parse(saved);
          return {
            ...DEFAULT_SETTINGS,
            ...parsed,
          };
        }
      } catch (e) {
        console.error(e);
      }
    }
    return DEFAULT_SETTINGS;
  });

  const [systemIsDark, setSystemIsDark] = useState<boolean>(true);

  // Sync close action with Electron IPC on startup
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const electronAPI = (window as any).electronAPI;
      if (electronAPI?.setCloseAction) {
        electronAPI.setCloseAction(settings.closeAction || 'minimize');
      }
    }
  }, [settings.closeAction]);

  // Detect system color scheme
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemIsDark(mediaQuery.matches);

    const handler = (e: MediaQueryListEvent) => setSystemIsDark(e.matches);
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);

  const resolvedTheme: 'dark' | 'light' =
    settings.themeMode === 'system'
      ? systemIsDark
        ? 'dark'
        : 'light'
      : settings.themeMode;

  // Apply theme classes and CSS custom properties dynamically
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(resolvedTheme);
    root.setAttribute('data-theme', resolvedTheme);

    // Apply custom accent color
    const effectiveAccent =
      settings.accentColor === '#F5F5F5' && resolvedTheme === 'light'
        ? '#18181B'
        : settings.accentColor;

    root.style.setProperty('--accent', effectiveAccent);

    // Calculate readable text contrast for the accent background
    const isLightAccent = isColorLight(effectiveAccent);
    root.style.setProperty('--accent-fg', isLightAccent ? '#0A0A0A' : '#FFFFFF');

    // Save to localStorage
    try {
      localStorage.setItem('lan_messenger_theme_settings', JSON.stringify(settings));
    } catch (e) {
      console.error(e);
    }
  }, [settings, resolvedTheme]);

  const setThemeMode = (mode: ThemeMode) => {
    setSettings((prev) => ({ ...prev, themeMode: mode }));
  };

  const setAccentColor = (hex: string) => {
    setSettings((prev) => ({ ...prev, accentColor: hex }));
  };

  const setCloseAction = (action: CloseAction) => {
    setSettings((prev) => ({ ...prev, closeAction: action }));
    if (typeof window !== 'undefined') {
      const electronAPI = (window as any).electronAPI;
      if (electronAPI?.setCloseAction) {
        electronAPI.setCloseAction(action);
      }
    }
  };

  return (
    <ThemeContext.Provider
      value={{
        settings,
        resolvedTheme,
        setThemeMode,
        setAccentColor,
        setCloseAction,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

// Utility to determine if a HEX color is light or dark for high-contrast text
function isColorLight(hex: string): boolean {
  let c = hex.replace('#', '');
  if (c.length === 3) {
    c = c.split('').map((char) => char + char).join('');
  }
  const r = parseInt(c.substring(0, 2), 16) || 0;
  const g = parseInt(c.substring(2, 4), 16) || 0;
  const b = parseInt(c.substring(4, 6), 16) || 0;
  // Perceived brightness formula
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 160;
}
