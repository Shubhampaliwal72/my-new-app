import { useState } from 'react';
import PreferenceFields from './PreferenceFields';
import { updatePreferences } from './preferences';
import { useLocalPreferences } from './useLocalPreferences';
import { errorMessage } from '../../types/guards';

export default function PreferencesSettings() {
  const { preferences, setPreferences, error: readError } = useLocalPreferences();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  if (!preferences) return <p role={readError ? 'alert' : 'status'}>{readError ? 'Could not read preferences. Reopen Settings to retry.' : 'Loading preferences…'}</p>;
  return <section aria-label="App preferences"><PreferenceFields value={preferences} startupSupported={preferences.startupSupported === true} disabled={busy} onError={setError} change={patch => {
    setBusy(true); setError('');
    void updatePreferences(patch).then(setPreferences).catch(failure => setError(errorMessage(failure))).finally(() => setBusy(false));
  }} />{error && <p role="alert" className="ui-error">{error}</p>}</section>;
}
