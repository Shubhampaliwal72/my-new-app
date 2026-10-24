import { useCallback, useEffect, useState } from "react";
import type { ProcessMetrics as ProcessMetricsData } from "../../integrations/electron/bridge";
import { electronBridge } from "../../integrations/electron/bridge";
import type { usePreferences } from '../settings/usePreferences';

type Options = Pick<ReturnType<typeof usePreferences>, 'activeTab'>;

export function useProcessMetrics({ activeTab }: Options) {
  const [processMetrics, setProcessMetrics] = useState<ProcessMetricsData | null>(null);

  const [isLoadingMetrics, setIsLoadingMetrics] = useState<boolean>(false);

  const [isWindowHidden, setIsWindowHidden] = useState<boolean>(false);

  useEffect(() => {
    const handleVisibility = () => {
      setIsWindowHidden(document.hidden || document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    const handleBlur = () => {
      if (document.hidden) setIsWindowHidden(true);
    };
    const handleFocus = () => setIsWindowHidden(false);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  const fetchProcessMetrics = useCallback(async () => {
    setIsLoadingMetrics(true);
    try {
      if (typeof window !== 'undefined' && electronBridge?.getProcessMetrics) {
        const data = await electronBridge.getProcessMetrics();
        if (data) {
          setProcessMetrics(data);
          setIsLoadingMetrics(false);
          return;
        }
      }

      // Electron process metrics are unavailable in a browser. Never fabricate readings.
      setProcessMetrics(null);
    } catch {
    } finally {
      setIsLoadingMetrics(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'diagnostics') {
      fetchProcessMetrics();
      const interval = setInterval(fetchProcessMetrics, 4000);
      return () => clearInterval(interval);
    }
  }, [activeTab, fetchProcessMetrics]);
  return { processMetrics, isLoadingMetrics, isWindowHidden, fetchProcessMetrics };
}
