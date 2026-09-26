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
  Wifi,
  Save,
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { useTheme, ThemeMode, PRESET_ACCENT_COLORS } from '../context/ThemeContext';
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
  const { settings, resolvedTheme, setThemeMode, setAccentColor } = useTheme();
  const [displayName, setDisplayName] = useState(myProfile?.displayName || '');
  const [savingName, setSavingName] = useState(false);
  const [nameSaveSuccess, setNameSaveSuccess] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  // Live health and diagnostics
  const [healthStatus, setHealthStatus] = useState<{
    ok: boolean;
    status: string;
    url: string;
    error?: string;
    localIp?: string;
  } | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  useEffect(() => {
    if (myProfile?.displayName) {
      setDisplayName(myProfile.displayName);
    }
  }, [myProfile?.displayName]);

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
        localIp: profile?.ipAddress || (health.details?.localIp as string) || '127.0.0.1',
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
      await messengerApi.updateProfile(clean);
      if (myProfile) {
        onProfileUpdated({ ...myProfile, displayName: clean });
      }
      setNameSaveSuccess(true);
      setTimeout(() => setNameSaveSuccess(false), 2000);
    } catch (err: any) {
      setNameError(err?.message || 'Failed to update profile name');
    } finally {
      setSavingName(false);
    }
  };

  const detectedIp = healthStatus?.localIp || myProfile?.ipAddress || 'Resolving...';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="bg-surface border border-border rounded-xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-surface shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-surface-hover border border-border flex items-center justify-center text-fg">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-fg">Preferences &amp; Settings</h3>
              <p className="text-[11px] text-muted">Appearance, Identity, and LAN Configuration</p>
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
            <div className="p-4 rounded-lg border border-border bg-bg/60 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-muted">
                <span>Live Interface Preview</span>
                <span className="capitalize">{resolvedTheme} Theme</span>
              </div>

              <div className="flex items-center gap-3 p-2.5 rounded-lg border border-border bg-surface">
                {/* Preview Avatar */}
                <div
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  className="w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 shadow-sm"
                >
                  JD
                </div>

                {/* Preview Message */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-fg">Jane Doe</span>
                    <span className="text-[10px] text-muted">Just now</span>
                  </div>
                  <p className="text-[11px] text-muted truncate">
                    Testing the custom accent color theme!
                  </p>
                </div>

                {/* Preview Button */}
                <button
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  className="px-3 py-1 rounded text-[11px] font-semibold shadow-sm shrink-0"
                >
                  Action
                </button>
              </div>
            </div>
          </div>

          {/* SECTION 3: Identity & Display Name */}
          <div className="space-y-3 pt-2 border-t border-border">
            <label className="text-xs font-semibold text-fg uppercase tracking-wider block">
              Your Station Identity
            </label>

            <form onSubmit={handleSaveName} className="space-y-2">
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
                  className="px-4 py-2 rounded-lg bg-fg text-bg font-semibold text-xs hover:opacity-90 transition-opacity cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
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

          {/* SECTION 4: Network & Socket Diagnostic Info */}
          <div className="space-y-2.5 pt-2 border-t border-border text-[11px]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-fg">
                <Radio className="w-3.5 h-3.5 text-success" />
                <span>Local Network Diagnostics</span>
              </div>
              <button
                onClick={runDiagnostics}
                disabled={isCheckingHealth}
                className="flex items-center gap-1 text-[11px] text-muted hover:text-fg transition-colors cursor-pointer"
                title="Refresh diagnostics"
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
                  Target: {healthStatus.url} · Origin: Electron file:// (CORS permitted)
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 p-3 rounded-lg border border-border bg-bg/50 font-mono text-[10px]">
              <div>
                <span className="text-muted block">Local IPv4 Interface:</span>
                <span className="text-fg font-semibold">{detectedIp}</span>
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
                <span className="text-muted block">Backend Engine Health:</span>
                <span className={`font-semibold ${healthStatus?.ok ? 'text-success' : 'text-error'}`}>
                  {healthStatus?.ok ? 'ONLINE (UP)' : 'DISCONNECTED'}
                </span>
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
