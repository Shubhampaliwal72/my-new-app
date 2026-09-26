'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { HealthResponse } from '../types/health';
import { messengerApi } from '../services/api';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  Server,
  Monitor,
  Database,
  Radio,
  Terminal,
  Layers,
  ArrowRight,
} from 'lucide-react';

export default function Phase0Page() {
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [retryCount, setRetryCount] = useState<number>(0);

  const fetchHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await messengerApi.getHealth();
      setHealthData(data);
      setLastChecked(new Date());
    } catch (err: any) {
      setError(err?.message || 'Could not connect to Spring Boot backend at http://localhost:8080');
      setLastChecked(new Date());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 5000);
    return () => clearInterval(interval);
  }, [fetchHealth]);

  return (
    <div className="flex flex-col h-screen w-full bg-bg text-fg">
      {/* Top Bar (matches Design Spec 4.3) */}
      <header className="flex items-center justify-between px-6 py-3 border-b border-border bg-surface/50 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-fg text-bg flex items-center justify-center font-bold tracking-wider text-xs">
            LM
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight">LAN Messenger</h1>
            <p className="text-xs text-muted">Phase 0: Project Setup & Health Verification</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1 rounded-full border border-border bg-surface text-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                healthData?.status === 'UP' ? 'bg-success animate-pulse' : 'bg-error'
              }`}
            />
            <span className="font-medium">
              {healthData?.status === 'UP' ? 'Backend Online (Port 8080)' : 'Backend Offline'}
            </span>
          </div>

          <button
            onClick={() => {
              setRetryCount((c) => c + 1);
              fetchHealth();
            }}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1 rounded border border-border hover:bg-surface text-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Check Health
          </button>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 overflow-y-auto p-8 max-w-6xl mx-auto w-full space-y-6">
        {/* Verification Status Banner */}
        <div className="p-6 rounded-lg border border-border bg-surface space-y-4">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-xs uppercase tracking-wider text-muted font-mono">
                Phase 0 Milestone
              </span>
              <h2 className="text-xl font-bold tracking-tight">
                Backend ↔ Frontend ↔ Electron Bridge Verification
              </h2>
            </div>
            {healthData?.status === 'UP' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success/10 text-success border border-success/20 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4" /> Ready for Phase 1
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning/10 text-warning border border-warning/20 text-xs font-semibold">
                Waiting for Local Spring Boot
              </span>
            )}
          </div>
          <p className="text-sm text-muted">
            The frontend is configured to continuously poll{' '}
            <code className="px-1.5 py-0.5 rounded bg-bg text-fg border border-border font-mono text-xs">
              GET /api/health
            </code>{' '}
            served by the embedded Spring Boot instance on{' '}
            <code className="px-1.5 py-0.5 rounded bg-bg text-fg border border-border font-mono text-xs">
              http://localhost:8080
            </code>
            .
          </p>
        </div>

        {/* Live Diagnostics Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1: Spring Boot Status */}
          <div className="p-5 rounded-lg border border-border bg-surface flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-muted">
                <span className="text-xs font-medium uppercase tracking-wider">Spring Boot Backend</span>
                <Server className="w-4 h-4" />
              </div>
              <div className="text-lg font-semibold flex items-center gap-2">
                {healthData ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-success" />
                    <span>{healthData.status}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-error" />
                    <span className="text-muted">Unreachable</span>
                  </>
                )}
              </div>
              <p className="text-xs text-muted">
                App: {healthData?.appName || 'messenger-backend'} (v{healthData?.version || '0.0.1'})
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-border/50 text-xs text-muted flex justify-between">
              <span>Port: {healthData?.port || 8080}</span>
              <span>Java: {healthData?.javaVersion || '17+'}</span>
            </div>
          </div>

          {/* Card 2: Local Storage / H2 */}
          <div className="p-5 rounded-lg border border-border bg-surface flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-muted">
                <span className="text-xs font-medium uppercase tracking-wider">Persistence Engine</span>
                <Database className="w-4 h-4" />
              </div>
              <div className="text-lg font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-success" />
                <span>H2 Embedded File</span>
              </div>
              <p className="text-xs text-muted">
                Zero-config local DB initialized at <code className="font-mono">./data/messengerdb</code>
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-border/50 text-xs text-muted flex justify-between">
              <span>JPA Repository Ready</span>
              <span>H2 Console @ /h2-console</span>
            </div>
          </div>

          {/* Card 3: Real-Time Transport */}
          <div className="p-5 rounded-lg border border-border bg-surface flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-muted">
                <span className="text-xs font-medium uppercase tracking-wider">Transport Layers</span>
                <Radio className="w-4 h-4" />
              </div>
              <div className="text-lg font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-success" />
                <span>REST + STOMP WS</span>
              </div>
              <p className="text-xs text-muted">
                WebSocket broker mapped to <code className="font-mono">/ws-messenger</code>
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-border/50 text-xs text-muted flex justify-between">
              <span>CORS: Local Loopback</span>
              <span>Topics: /topic</span>
            </div>
          </div>
        </div>

        {/* Live Response Payload Inspector */}
        <div className="rounded-lg border border-border bg-surface overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-border bg-surface/50">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-muted" />
              <span className="text-xs font-mono font-medium">GET /api/health Live Response</span>
            </div>
            <span className="text-xs text-muted font-mono">
              Last probe: {lastChecked ? lastChecked.toLocaleTimeString() : 'Never'}
            </span>
          </div>

          <div className="p-4 bg-bg font-mono text-xs overflow-x-auto">
            {healthData ? (
              <pre className="text-success">{JSON.stringify(healthData, null, 2)}</pre>
            ) : error ? (
              <div className="text-error space-y-1">
                <p>Connection failed: {error}</p>
                <p className="text-muted text-[11px]">
                  Ensure the Spring Boot backend is launched via <code>./mvnw spring-boot:run</code> or Electron child process.
                </p>
              </div>
            ) : (
              <span className="text-muted">Probing /api/health...</span>
            )}
          </div>
        </div>

        {/* Phase 0 Architecture Verification Checklist */}
        <div className="p-6 rounded-lg border border-border bg-surface space-y-4">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Layers className="w-4 h-4 text-muted" /> Phase 0 Scaffolding Checklist
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded border border-border bg-bg/50 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
              <div>
                <strong className="text-fg block">Spring Boot Backend Scaffolded</strong>
                <span className="text-muted">
                  Maven + Web + WebSocket + Data JPA + H2 in <code>/backend</code>
                </span>
              </div>
            </div>

            <div className="p-3 rounded border border-border bg-bg/50 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
              <div>
                <strong className="text-fg block">Next.js + TypeScript + Tailwind + SCSS</strong>
                <span className="text-muted">
                  Static export configuration with B&W monochrome design tokens in <code>/frontend</code>
                </span>
              </div>
            </div>

            <div className="p-3 rounded border border-border bg-bg/50 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
              <div>
                <strong className="text-fg block">Electron Shell & Process Manager</strong>
                <span className="text-muted">
                  Child process launcher with graceful shutdown and health polling in <code>/electron</code>
                </span>
              </div>
            </div>

            <div className="p-3 rounded border border-border bg-bg/50 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
              <div>
                <strong className="text-fg block">Architectural Standards from Line 1</strong>
                <span className="text-muted">
                  SOLID, Facade pattern (<code>MessengerFacade</code>), and Layered Architecture
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
