/** Native Windows caption controls share the renderer's 54px application header. */
export function windowChromeOptions(platform: string, theme: unknown = 'dark') {
  if (theme !== 'light' && theme !== 'dark') throw new Error('Invalid title bar theme');
  if (platform !== 'win32') return { titleBarStyle: 'default' as const };
  return {
    titleBarStyle: 'hidden' as const,
    titleBarOverlay: {
      // Leave the header's bottom separator visible below the native controls.
      height: 53,
      color: theme === 'dark' ? '#1A1C20' : '#FFFFFF',
      symbolColor: theme === 'dark' ? '#F5F4F2' : '#252321',
    },
  };
}
