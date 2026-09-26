'use client';

import React, { useState } from 'react';
import { Wifi, ArrowRight, User, Check, Palette } from 'lucide-react';
import { messengerApi } from '../services/api';
import { useTheme, PRESET_ACCENT_COLORS } from '../context/ThemeContext';

interface OnboardingModalProps {
  isOpen: boolean;
  onComplete: (displayName: string) => void;
  defaultName?: string;
}

export default function OnboardingModal({
  isOpen,
  onComplete,
  defaultName = '',
}: OnboardingModalProps) {
  const [displayName, setDisplayName] = useState(defaultName || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { settings, setAccentColor } = useTheme();

  if (!isOpen) return null;

  const getInitials = (name: string) => {
    if (!name.trim()) return 'LM';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setError('Please choose a display name to continue.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await messengerApi.updateProfile(cleanName);
      localStorage.setItem('messenger_onboarded', 'true');
      onComplete(cleanName);
    } catch (err: any) {
      // Even if network call fails offline, save locally and let user in
      localStorage.setItem('messenger_onboarded', 'true');
      onComplete(cleanName);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="bg-surface border border-border rounded-2xl w-full max-w-md overflow-hidden shadow-2xl p-7 space-y-6">
        {/* Header Icon */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            className="w-16 h-16 rounded-2xl font-bold text-2xl flex items-center justify-center shadow-lg transition-colors"
          >
            {getInitials(displayName)}
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-fg">Welcome to LAN Messenger</h2>
            <p className="text-xs text-muted mt-1 leading-relaxed max-w-sm">
              Zero cloud infrastructure. Direct peer-to-peer TCP messaging and UDP discovery over your local Wi-Fi or Ethernet.
            </p>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-error/10 border border-error/20 text-error text-xs">
              {error}
            </div>
          )}

          {/* Name Input */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-fg">Your Display Name</label>
            <div className="relative flex items-center">
              <User className="w-4 h-4 text-muted absolute left-3 pointer-events-none" />
              <input
                type="text"
                autoFocus
                placeholder="e.g. Alice (Workstation), Bob, Alex..."
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                className="w-full pl-9 pr-3 py-2.5 bg-bg border border-border rounded-xl text-xs text-fg placeholder-muted focus:outline-none focus:border-fg transition-colors"
              />
            </div>
            <p className="text-[11px] text-muted">
              Peers on your local network will see this name during auto-discovery.
            </p>
          </div>

          {/* Accent Color Picker Preview */}
          <div className="space-y-2 pt-1">
            <label className="text-xs font-semibold text-fg flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-muted" />
              <span>Choose Theme Accent</span>
            </label>
            <div className="flex items-center gap-2">
              {PRESET_ACCENT_COLORS.map((preset) => {
                const isSelected = settings.accentColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => setAccentColor(preset.hex)}
                    style={{ backgroundColor: preset.hex }}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                      isSelected ? 'ring-2 ring-offset-2 ring-offset-surface ring-fg scale-105' : 'border border-border'
                    }`}
                  >
                    {isSelected && (
                      <Check
                        className="w-3.5 h-3.5"
                        style={{ color: preset.hex === '#F5F5F5' ? '#0A0A0A' : '#FFFFFF' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Submit Button */}
          <div className="pt-3">
            <button
              type="submit"
              disabled={loading || !displayName.trim()}
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              className="w-full py-2.5 rounded-xl font-semibold text-xs transition-opacity hover:opacity-95 cursor-pointer flex items-center justify-center gap-2 shadow-md disabled:opacity-50"
            >
              <span>{loading ? 'Initializing Station...' : 'Get Started'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>

        {/* Security / Offline Notice */}
        <div className="text-center pt-2 border-t border-border">
          <span className="text-[10px] text-muted flex items-center justify-center gap-1">
            <Wifi className="w-3 h-3 text-success" />
            <span>100% Local &amp; Private · Messages Never Leave Your LAN</span>
          </span>
        </div>
      </div>
    </div>
  );
}
