import { Check } from 'lucide-react';
import type { CSSProperties } from 'react';
import { ACCENT_PRESETS, accentSeed, colorContrast, normalizeAccent, type AccentChoice } from './accent';

type Props = { value: AccentChoice; onChange: (choice: AccentChoice) => void };
export default function AccentPicker({ value, onChange }: Props) {
  const custom = value.startsWith('#');
  return <section className="accent-settings" aria-labelledby="accent-title">
    <h3 id="accent-title">Accent color</h3>
    <div className="accent-options" role="group" aria-label="Accent color">
      {ACCENT_PRESETS.map(preset => <button key={preset.id} type="button" className="accent-swatch"
        aria-label={preset.label} aria-pressed={value === preset.id}
        data-tooltip={preset.label} data-tooltip-side="top" onClick={() => onChange(preset.id)}
        style={{ '--swatch': preset.color, '--swatch-fg': colorContrast(preset.color, '#FFFFFF') >= 3 ? '#FFFFFF' : '#000000' } as CSSProperties}>
        {value === preset.id && <Check size={16} aria-hidden="true" />}
      </button>)}
    </div>
    <label className="accent-custom" data-selected={custom}>
      <input type="color" value={accentSeed(value)} onChange={event => onChange(normalizeAccent(event.currentTarget.value))} aria-label="Custom accent color" />
      <span>Custom color<small>{custom ? value : 'Choose any color'}</small></span>
      {custom && <Check size={16} aria-hidden="true" />}
    </label>
    <p className="ui-muted accent-note">Colors adapt for readability in each theme. Orange is the default.</p>
  </section>;
}
