'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Sun,
  Moon,
  Laptop,
  Check,
  Palette,
  User,
  Radio,
  Save,
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
  Network,
  RotateCcw,
  Minimize2,
  Power,
} from 'lucide-react';
import { useTheme, ThemeMode, CloseAction, PRESET_ACCENT_COLORS } from '../context/ThemeContext';
import { Peer } from '../types/messenger';
import { messengerApi, ApiError } from '../services/api';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  myProfile: Peer | null;
  onProfileUpdated: (updated: Peer) => void;
}

export default function SettingsModal({
  isOpen,
  onClose,
  myProfile,
  onProfileUpdated,
}: SettingsModalProps) {
  const { settings, resolvedTheme, setThemeMode, setAccentColor, setCloseAction } = useTheme();

  // 1. Display Name State
  const [displayName, setDisplayName] = useState(myProfile?.displayName || '');
  const [savingName, setSavingName] = useState(false);
  const [nameSaveSuccess, setNameSaveSuccess] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  // 2. Manual IP Override State
  const [overrideIpInput, setOverrideIpInput] = useState(myProfile?.manualIpOverride || '');
  const [savingIp, setSavingIp] = useState(false);
  const [ipSaveSuccess, setIpSaveSuccess] = useState(false);
  const [ipError, setIpError] = useState<string | null>(null);

  // 3. Live Health and Diagnostics State
  const [healthStatus, setHealthStatus] = useState<{
    ok: boolean;
    status: string;
    url: string;
    error?: string;
    localIp?: string;
    autoDetectedIp?: string;
    manualIpOverride?: string | null;
    hostname?: string;
  } | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  // Sync inputs with current profile
  useEffect(() => {
    if (myProfile?.displayName) {
      setDisplayName(myProfile.displayName);
    }
    setOverrideIpInput(myProfile?.manualIpOverride || '');
  }, [myProfile?.displayName, myProfile?.manualIpOverride]);

  const runDiagnostics = async () => {
    setIsCheckingHealth(true);
    try {
      const health = await messengerApi.getHealth();
      const profile = await messengerApi.getProfile().catch(() => null);
      if (profile) onProfileUpdated(profile);

      setHealthStatus({
        ok: health.status === 'UP',
        status: health.status,
        url: messengerApi.getBaseUrl(),
        localIp: profile?.ipAddress || (profile as any)?.autoDetectedIp || '127.0.0.1',
        autoDetectedIp: profile?.autoDetectedIp || profile?.ipAddress || '127.0.0.1',
        manualIpOverride: profile?.manualIpOverride ?? null,
        hostname: profile?.hostname || 'localhost',
      });
    } catch (err: any) {
      setHealthStatus({
        ok: false,
        status: 'DOWN',
        url: messengerApi.getBaseUrl(),
        error: err?.message || 'Cannot connect to backend service',
      });
    } finally {
      setIsCheckingHealth(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      runDiagnostics();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Handle Display Name Update
  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = displayName.trim();
    if (!clean) {
      setNameError('Display name cannot be empty');
      return;
    }

    setSavingName(true);
    setNameError(null);
    try {
      const currentOverride = myProfile?.manualIpOverride || null;
      await messengerApi.updateProfile(clean, currentOverride);
      const updated = await messengerApi.getProfile();
      onProfileUpdated(updated);
      setNameSaveSuccess(true);
      setTimeout(() => setNameSaveSuccess(false), 2000);
    } catch (err: any) {
      setNameError(err?.message || 'Failed to update profile name');
    } finally {
      setSavingName(false);
    }
  };

  // Handle Manual IP Override Update
  const handleApplyIpOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIp = overrideIpInput.trim();
    if (!cleanIp) {
      setIpError('Enter a valid IPv4 address (e.g. 172.20.10.x, 192.168.1.x) or click "Reset to Auto-Detect"');
      return;
    }

    // Basic IPv4 format validation
    const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
    if (!ipv4Regex.test(cleanIp)) {
      setIpError('Invalid IPv4 address format. Must be like 192.168.1.50 or 172.20.10.3');
      return;
    }

    setSavingIp(true);
    setIpError(null);
    try {
      await messengerApi.updateProfile(myProfile?.displayName || displayName.trim(), cleanIp);
      const updated = await messengerApi.getProfile();
      onProfileUpdated(updated);
      setIpSaveSuccess(true);
      setTimeout(() => setIpSaveSuccess(false), 2000);
      runDiagnostics();
    } catch (err: any) {
      setIpError(err?.message || 'Failed to apply manual IP override');
    } finally {
      setSavingIp(false);
    }
  };

  // Handle Reset IP Override to Auto-Detect
  const handleClearIpOverride = async () => {
    setSavingIp(true);
    setIpError(null);
    try {
      await messengerApi.updateProfile(myProfile?.displayName || displayName.trim(), '');
      const updated = await messengerApi.getProfile();
      onProfileUpdated(updated);
      setOverrideIpInput('');
      setIpSaveSuccess(true);
      setTimeout(() => setIpSaveSuccess(false), 2000);
      runDiagnostics();
    } catch (err: any) {
      setIpError(err?.message || 'Failed to reset IP override');
    } finally {
      setSavingIp(false);
    }
  };

  const detectedIp = healthStatus?.autoDetectedIp || myProfile?.autoDetectedIp || myProfile?.ipAddress || 'Resolving...';
  const activeIp = myProfile?.ipAddress || healthStatus?.localIp || detectedIp;
  const isOverrideActive = Boolean(myProfile?.manualIpOverride && myProfile.manualIpOverride.trim().length > 0);
  const hostname = myProfile?.hostname || healthStatus?.hostname || 'Resolving...';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="bg-surface border border-border rounded-xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-surface shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-surface-hover border border-border flex items-center justify-center text-fg">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-fg">Preferences &amp; Settings</h3>
              <p className="text-[11px] text-muted">Appearance, Station Identity, and Network Routing</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-muted hover:text-fg hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* SECTION 1: Appearance & Theme Mode */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-fg uppercase tracking-wider block">
              Theme Mode
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { mode: 'dark' as ThemeMode, label: 'Dark Mode', icon: Moon },
                { mode: 'light' as ThemeMode, label: 'Light Mode', icon: Sun },
                { mode: 'system' as ThemeMode, label: 'System Sync', icon: Laptop },
              ].map(({ mode, label, icon: Icon }) => {
                const isActive = settings.themeMode === mode;
                return (
                  <button
                    key={mode}
                    onClick={() => setThemeMode(mode)}
                    className={`flex flex-col items-center justify-center p-3 rounded-lg border text-xs font-medium gap-2 transition-all cursor-pointer ${
                      isActive
                        ? 'border-fg bg-surface-hover text-fg shadow-sm'
                        : 'border-border bg-surface text-muted hover:text-fg hover:border-muted'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SECTION 2: Accent Color & Live Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-fg uppercase tracking-wider block">
                Accent Color
              </label>
              <span className="text-[11px] text-muted font-mono uppercase">
                {settings.accentColor}
              </span>
            </div>

            {/* Presets + Custom Color */}
            <div className="flex items-center gap-2.5 flex-wrap">
              {PRESET_ACCENT_COLORS.map((preset) => {
                const isSelected = settings.accentColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.name}
                    onClick={() => setAccentColor(preset.hex)}
                    style={{ backgroundColor: preset.hex }}
                    title={preset.name}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer shadow-sm relative ${
                      isSelected ? 'ring-2 ring-offset-2 ring-offset-surface ring-fg scale-105' : 'border border-border'
                    }`}
                  >
                    {isSelected && (
                      <Check
                        className="w-4 h-4"
                        style={{
                          color: preset.hex === '#F5F5F5' ? '#0A0A0A' : '#FFFFFF',
                        }}
                      />
                    )}
                  </button>
                );
              })}

              {/* Custom Color Input */}
              <div className="relative flex items-center gap-1.5 ml-2">
                <input
                  type="color"
                  value={settings.accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="w-8 h-8 rounded-full border border-border cursor-pointer bg-transparent overflow-hidden"
                  title="Custom HEX Color Picker"
                />
                <span className="text-xs text-muted">Custom</span>
              </div>
            </div>

            {/* Live Interactive Preview Card */}
            <div className="p-3.5 rounded-lg border border-border bg-bg/60 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium text-muted">
                <span>Live Interface Preview</span>
                <span className="capitalize">{resolvedTheme} Theme</span>
              </div>

              <div className="flex items-center gap-3 p-2.5 rounded-lg border border-border bg-surface">
                <div
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  className="w-8 h-8 rounded-full font-bold text-xs flex items-center justify-center shrink-0 shadow-sm"
                >
                  LM
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-fg">Sample Peer</span>
                    <span className="text-[10px] text-muted">Active</span>
                  </div>
                  <p className="text-[11px] text-muted truncate">
                    Testing accent color palette
                  </p>
                </div>
                <button
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  className="px-2.5 py-1 rounded text-[11px] font-semibold shadow-sm shrink-0"
                >
                  Action
                </button>
              </div>
            </div>
          </div>

          {/* SECTION 2.5: Desktop Window Close Behavior */}
          <div className="space-y-3 pt-3 border-t border-border">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-fg uppercase tracking-wider block">
                Window Close Behavior
              </label>
              <span className="text-[10px] text-muted font-mono">Desktop Settings</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  action: 'minimize' as CloseAction,
                  label: 'Minimize to Tray',
                  description: 'Keep app and P2P engine active in background tray',
                  icon: Minimize2,
                },
                {
                  action: 'quit' as CloseAction,
                  label: 'Quit Application',
                  description: 'Stop engine and cleanly terminate all background processes',
                  icon: Power,
                },
              ].map(({ action, label, description, icon: Icon }) => {
                const isActive = (settings.closeAction || 'minimize') === action;
                return (
                  <button
                    key={action}
                    type="button"
                    onClick={() => setCloseAction(action)}
                    className={`flex flex-col items-start p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      isActive
                        ? 'border-fg bg-surface-hover text-fg shadow-sm'
                        : 'border-border bg-surface text-muted hover:text-fg hover:border-muted'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Icon className="w-3.5 h-3.5" />
                      <span className="text-xs font-semibold text-fg">{label}</span>
                      {isActive && <Check className="w-3 h-3 ml-auto text-success" />}
                    </div>
                    <p className="text-[10px] text-muted leading-relaxed">{description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SECTION 3: Identity & Network Controls */}
          <div className="space-y-4 pt-3 border-t border-border">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-fg uppercase tracking-wider block">
                Station Identity &amp; Network
              </label>
              <span className="text-[10px] text-muted font-mono">Node Configuration</span>
            </div>

            {/* 1. Display Name (User-Editable) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-fg">
                  Display Name <span className="text-muted font-normal text-[11px]">(User-Editable)</span>
                </label>
                <span className="text-[10px] text-muted">Broadcast to peers</span>
              </div>
              <form onSubmit={handleSaveName} className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <User className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Enter display name..."
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 bg-bg border border-border rounded-lg text-xs text-fg placeholder-muted focus:outline-none focus:border-fg transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingName || !displayName.trim()}
                    className="px-3.5 py-2 rounded-lg bg-fg text-bg font-semibold text-xs hover:opacity-90 transition-opacity cursor-pointer flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                  >
                    {nameSaveSuccess ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                        <span>Saved</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingName ? 'Saving...' : 'Update Name'}</span>
                      </>
                    )}
                  </button>
                </div>
                {nameError && (
                  <p className="text-[11px] text-error">{nameError}</p>
                )}
              </form>
            </div>

            {/* 2. Computer Hostname (Auto-Detected, Read-Only) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-fg">
                  Computer Hostname <span className="text-muted font-normal text-[11px]">(Auto-Detected, Read-Only)</span>
                </label>
                <span className="text-[10px] text-muted font-mono">System Host</span>
              </div>
              <div className="relative">
                <Laptop className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  readOnly
                  value={hostname}
                  className="w-full pl-8 pr-3 py-2 bg-bg/50 border border-border/80 rounded-lg text-xs text-muted font-mono cursor-not-allowed select-all"
                  title="Operating system machine hostname"
                />
              </div>
              <p className="text-[10px] text-muted">
                Operating system hostname resolved directly from the local host system environment.
              </p>
            </div>

            {/* 3. Local IP Address (Auto-Detected with Manual Override) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-fg flex items-center gap-2">
                  <span>Local IP Address</span>
                  {isOverrideActive ? (
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-accent/20 text-accent font-semibold border border-accent/30 font-mono">
                      Manual Override Active
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-success/20 text-success font-semibold border border-success/30 font-mono">
                      Auto-Detected (Active Route)
                    </span>
                  )}
                </label>
                {isOverrideActive && (
                  <button
                    type="button"
                    onClick={handleClearIpOverride}
                    disabled={savingIp}
                    className="flex items-center gap-1 text-[11px] text-accent hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset to Auto-Detect</span>
                  </button>
                )}
              </div>

              <form onSubmit={handleApplyIpOverride} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Network className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder={detectedIp ? `Auto-detected: ${detectedIp}` : 'e.g. 172.20.10.x, 192.168.1.x'}
                      value={overrideIpInput}
                      onChange={(e) => setOverrideIpInput(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 bg-bg border border-border rounded-lg text-xs text-fg font-mono placeholder-muted focus:outline-none focus:border-fg transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingIp || !overrideIpInput.trim()}
                    className="px-3.5 py-2 rounded-lg bg-surface border border-border text-fg font-semibold text-xs hover:bg-surface-hover transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                  >
                    {ipSaveSuccess ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                        <span>Applied</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingIp ? 'Applying...' : 'Apply Override'}</span>
                      </>
                    )}
                  </button>
                </div>
                {ipError && (
                  <p className="text-[11px] text-error">{ipError}</p>
                )}
              </form>

              <div className="p-2.5 rounded-lg bg-bg/50 border border-border text-[11px] text-muted space-y-1">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span>Current Active IP: <strong className="text-fg">{activeIp}</strong></span>
                  <span>Auto-Detected IP: <strong className="text-fg">{detectedIp}</strong></span>
                </div>
                <p className="text-[10px] leading-relaxed">
                  {isOverrideActive
                    ? `Manual override is active (${myProfile?.manualIpOverride}) and takes precedence over auto-detection. Discovered peers will receive this address.`
                    : `Active outbound network route is currently bound to ${detectedIp}. If your machine is multihomed or switches networks, auto-detection updates every 10s.`}
                </p>
              </div>
            </div>
          </div>

          {/* SECTION 4: Network & Socket Diagnostic Info */}
          <div className="space-y-2.5 pt-3 border-t border-border text-[11px]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-fg">
                <Radio className="w-3.5 h-3.5 text-success" />
                <span>Local Network Diagnostics</span>
              </div>
              <button
                onClick={runDiagnostics}
                disabled={isCheckingHealth}
                className="flex items-center gap-1 text-[11px] text-muted hover:text-fg transition-colors cursor-pointer"
                title="Refresh diagnostics and probe backend"
              >
                <RefreshCw className={`w-3 h-3 ${isCheckingHealth ? 'animate-spin' : ''}`} />
                <span>Probe Engine</span>
              </button>
            </div>

            {/* Error Banner if Backend is down */}
            {healthStatus && !healthStatus.ok && (
              <div className="p-3 rounded-lg bg-error/10 border border-error/30 text-error space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-xs">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Backend Connectivity Issue</span>
                </div>
                <p className="text-[11px] text-error/90 leading-relaxed font-sans">
                  {healthStatus.error}
                </p>
                <p className="text-[10px] text-muted">
                  Target: {healthStatus.url} · Port: 8080 · Origin: Electron file:// (Allowlisted)
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 p-3 rounded-lg border border-border bg-bg/50 font-mono text-[10px]">
              <div>
                <span className="text-muted block">Active Local IP:</span>
                <span className="text-fg font-semibold">{activeIp}</span>
              </div>
              <div>
                <span className="text-muted block">Auto-Detected IP:</span>
                <span className="text-fg font-medium">{detectedIp}</span>
              </div>
              <div>
                <span className="text-muted block">Manual Override:</span>
                <span className={`font-medium ${isOverrideActive ? 'text-accent' : 'text-muted'}`}>
                  {isOverrideActive ? myProfile?.manualIpOverride : 'None (Auto-Routed)'}
                </span>
              </div>
              <div>
                <span className="text-muted block">System Hostname:</span>
                <span className="text-fg font-medium">{hostname}</span>
              </div>
              <div>
                <span className="text-muted block">Direct TCP Port:</span>
                <span className="text-fg font-medium">{myProfile?.tcpPort || 8889}</span>
              </div>
              <div>
                <span className="text-muted block">UDP Discovery Port:</span>
                <span className="text-fg font-medium">8888 (Broadcast)</span>
              </div>
              <div>
                <span className="text-muted block">Engine Health:</span>
                <span className={`font-semibold ${healthStatus?.ok ? 'text-success' : 'text-error'}`}>
                  {healthStatus?.ok ? 'ONLINE (UP)' : 'DISCONNECTED'}
                </span>
              </div>
              <div>
                <span className="text-muted block">Re-check Interval:</span>
                <span className="text-fg font-medium">10s (Dynamic Route)</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border bg-surface shrink-0 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-fg text-bg font-semibold text-xs hover:opacity-90 transition-opacity cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
