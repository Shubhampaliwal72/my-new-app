import { useEffect, useState } from 'react';
import { setupStatus, type SetupStatus } from './preferences';

export function useLocalPreferences() {
  const [preferences, setPreferences] = useState<SetupStatus | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    const read = () => { void setupStatus().then(value => { if (active) { setPreferences(value); setError(false); } }).catch(() => { if (active) setError(true); }); };
    read(); window.addEventListener('lymora-preferences-changed', read);
    return () => { active = false; window.removeEventListener('lymora-preferences-changed', read); };
  }, []);
  return { preferences, setPreferences, error };
}
