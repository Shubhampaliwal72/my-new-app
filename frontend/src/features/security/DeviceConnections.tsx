import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { errorMessage } from '../../types/guards';
import { securityStatus, type SecurityStatus } from './api';

type Connections = {
  status: SecurityStatus | null;
  busy: boolean;
  error: string;
  refresh: () => Promise<void>;
  action: (operation: () => Promise<unknown>) => Promise<void>;
};
const Context = createContext<Connections | null>(null);

export function useDeviceConnections() {
  const connections = useContext(Context);
  if (!connections) throw new Error('Device connections provider is missing.');
  return connections;
}

// One status feed serves chat connection prompts and Settings; no per-chat polling.
export default function DeviceConnections({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false), mounted = useRef(false);
  const refresh = useCallback(async () => {
    const value = await securityStatus();
    if (mounted.current && Array.isArray(value?.contacts) && Array.isArray(value?.sessions)) setStatus(value);
  }, []);
  useEffect(() => {
    mounted.current = true;
    let loading = false;
    const poll = async () => {
      if (loading || document.visibilityState === 'hidden') return;
      loading = true;
      try { await refresh(); } catch { /* Offline startup must not fabricate connection state. */ }
      finally { loading = false; }
    };
    void poll();
    const timer = window.setInterval(poll, 2500);
    document.addEventListener('visibilitychange', poll);
    return () => { mounted.current = false; clearInterval(timer); document.removeEventListener('visibilitychange', poll); };
  }, [refresh]);
  const action = useCallback(async (operation: () => Promise<unknown>) => {
    if (active.current) return;
    active.current = true; setBusy(true); setError('');
    try { await operation(); await refresh(); }
    catch (failure) { if (mounted.current) setError(errorMessage(failure, 'Could not connect. Please try again.')); }
    finally { active.current = false; if (mounted.current) setBusy(false); }
  }, [refresh]);
  return <Context.Provider value={{ status, busy, error, refresh, action }}>{children}</Context.Provider>;
}
