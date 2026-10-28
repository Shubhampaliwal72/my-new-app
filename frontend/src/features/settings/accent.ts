import type { ThemeMode } from './useTheme';

export const ACCENT_PRESETS = [
  { id: 'orange', label: 'Lymora orange (default)', color: '#F06423' },
  { id: 'indigo', label: 'Indigo', color: '#4F46E5' },
  { id: 'blue', label: 'Blue', color: '#2563EB' },
  { id: 'teal', label: 'Teal', color: '#0D9488' },
  { id: 'purple', label: 'Purple', color: '#9333EA' },
  { id: 'rose', label: 'Rose', color: '#E11D48' },
] as const;
export type AccentChoice = typeof ACCENT_PRESETS[number]['id'] | `#${string}`;
export const ACCENT_STORAGE_KEY = 'lan_accent';
export const ACCENT_TOKENS = [
  '--accent', '--accent-hover', '--accent-subtle', '--accent-text', '--accent-glow',
  '--button-primary', '--button-primary-hover', '--message-outgoing', '--focus-ring',
  '--avatar-bg', '--composer-send-bg', '--composer-send-hover',
] as const;

export function normalizeAccent(value: unknown): AccentChoice {
  if (typeof value !== 'string') return 'orange';
  if (ACCENT_PRESETS.some(preset => preset.id === value)) return value as AccentChoice;
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() as AccentChoice : 'orange';
}
export function accentSeed(choice: AccentChoice): string {
  const normalized = normalizeAccent(choice);
  return ACCENT_PRESETS.find(preset => preset.id === normalized)?.color ?? normalized;
}
function channels(hex: string): number[] { return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16)); }
function mix(color: string, target: string, amount: number): string {
  const a = channels(color), b = channels(target);
  return '#' + a.map((value, index) => Math.round(value + (b[index] - value) * amount).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function luminance(hex: string): number {
  const rgb = channels(hex).map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}
export function colorContrast(a: string, b: string): number {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}
function readable(color: string, backgrounds: string[], minimum: number, target: string): string {
  for (let step = 0; step <= 100; step++) {
    const candidate = mix(color, target, step / 100);
    if (backgrounds.every(background => colorContrast(candidate, background) >= minimum)) return candidate;
  }
  return target;
}

/** Only accent tokens change. Orange uses the original stylesheet without overrides. */
export function accentVariables(choice: AccentChoice, mode: ThemeMode): Partial<Record<typeof ACCENT_TOKENS[number], string>> {
  if (normalizeAccent(choice) === 'orange') return {};
  const seed = accentSeed(choice), dark = mode === 'dark';
  const subtle = mix(seed, dark ? '#101114' : '#FFFFFF', dark ? .82 : .92);
  const text = readable(seed, [subtle, dark ? '#272A30' : '#FFFFFF'], 5, dark ? '#FFFFFF' : '#000000');
  const primary = readable(seed, ['#FFFFFF'], 4.5, '#000000');
  const hover = mix(primary, '#000000', .12);
  return {
    '--accent': dark ? text : primary,
    '--accent-hover': dark ? mix(text, '#FFFFFF', .15) : hover,
    '--accent-subtle': subtle, '--accent-text': text, '--accent-glow': seed + '1C',
    '--button-primary': primary, '--button-primary-hover': hover,
    '--message-outgoing': readable(seed, ['#FFFFFF'], 6, '#000000'),
    '--focus-ring': text, '--avatar-bg': primary,
    '--composer-send-bg': primary, '--composer-send-hover': hover,
  };
}
