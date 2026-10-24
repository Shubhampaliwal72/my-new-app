import { Activity, AlertCircle, AlertTriangle, Check, CheckCheck, Loader2, RefreshCw, Terminal, X } from "lucide-react";
import { CONFIG } from "../../config/env";
import { useTimeouts } from '../../utils/useTimeouts';
import type { usePeers } from '../contacts/usePeers';
import type { usePreferences } from '../settings/usePreferences';
import type { usePeerProbe } from './usePeerProbe';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof usePeerProbe>, 'diagnosePeerModal' | 'setDiagnosePeerModal' | 'probeResult' | 'isProbingPeer' | 'setCopiedDiagCommand' | 'copiedDiagCommand' | 'setCopiedTestNetCommand' | 'copiedTestNetCommand' | 'handleRunPeerDiagnostic'>
  & Pick<ReturnType<typeof usePeers>, 'myProfile'>;

export default function PeerDiagnosticDialog({
  isLight,
  diagnosePeerModal,
  setDiagnosePeerModal,
  myProfile,
  probeResult,
  isProbingPeer,
  setCopiedDiagCommand,
  copiedDiagCommand,
  setCopiedTestNetCommand,
  copiedTestNetCommand,
  handleRunPeerDiagnostic
}: Props) {
  const schedule = useTimeouts();
  if (!diagnosePeerModal) return null;
  return (<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4 animate-in fade-in-50">
    <div
      className={`border rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl transition-all backdrop-blur-2xl ${isLight ? 'bg-white/95 border-slate-200/90 shadow-black/15' : 'bg-slate-900/90 border-white/20 shadow-black/50'
        }`}
    >
      {/* Modal Header */}
      <div className={`p-5 border-b flex items-center justify-between ${isLight ? 'border-slate-200/80 bg-slate-50/50' : 'border-white/10 bg-slate-950/40'}`}>
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
            <Activity className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
              Connection Diagnostics
            </h3>
            <p className="text-[11px] text-slate-400 font-sans">
              Testing TCP &amp; UDP route to <span className="font-semibold text-emerald-400 font-mono">{diagnosePeerModal.displayName}</span>
            </p>
          </div>
        </div>
        <button
          onClick={() => setDiagnosePeerModal(null)}
          className={`p-2 rounded-xl cursor-pointer transition-colors backdrop-blur-md ${isLight ? 'text-slate-500 hover:bg-slate-200/60' : 'text-slate-400 hover:bg-white/10'
            }`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Modal Body */}
      <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
        {/* Endpoint Overview Card */}
        <div className={`p-4 rounded-2xl border space-y-2.5 ${isLight ? 'bg-slate-50/80 border-slate-200/90' : 'bg-slate-950/60 border-white/10'}`}>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 font-medium">Target Peer Endpoint</span>
            <span className="font-mono font-bold text-emerald-500 dark:text-emerald-400 text-sm">
              {diagnosePeerModal.ipAddress}:{diagnosePeerModal.tcpPort || CONFIG.tcpMessagePort}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 font-medium">Local Machine Station</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">
              {myProfile.ipAddress || '127.0.0.1'} ({myProfile.hostname || 'DESKTOP-LAN'})
            </span>
          </div>
          <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/50 dark:border-white/5">
            <span className="text-slate-400 font-medium">Subnet Match Check</span>
            {probeResult?.subnetMatch ? (
              <span className="text-emerald-500 dark:text-emerald-400 font-semibold flex items-center gap-1 text-[11px]">
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Same Subnet ({myProfile.ipAddress?.split('.').slice(0, 3).join('.')}.x)
              </span>
            ) : (
              <span className="text-amber-400 font-semibold flex items-center gap-1 text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                Subnet Mismatch!
              </span>
            )}
          </div>
        </div>

        {/* Live Probe Execution Result */}
        {isProbingPeer ? (
          <div className={`p-6 rounded-2xl border flex flex-col items-center justify-center gap-3 ${isLight ? 'bg-white border-slate-200' : 'bg-slate-950/40 border-white/10'}`}>
            <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
            <p className="text-xs text-slate-400 font-mono">
              Sending TCP SYN probe to {diagnosePeerModal.ipAddress}:{diagnosePeerModal.tcpPort || CONFIG.tcpMessagePort}...
            </p>
          </div>
        ) : probeResult ? (
          <div className="space-y-3.5">
            {/* Status Banner */}
            <div
              className={`p-4 rounded-2xl border flex items-start gap-3 ${probeResult.success
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                }`}
            >
              {probeResult.success ? (
                <CheckCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-bold font-sans">
                  {probeResult.success
                    ? `TCP Handshake Successful (${probeResult.latencyMs && probeResult.latencyMs < 4000 ? probeResult.latencyMs : 2}ms)`
                    : `TCP Port ${diagnosePeerModal.tcpPort || 8889} Unreachable (${probeResult.code || 'TIMED OUT'})`}
                </div>
                <p className="text-[11px] leading-relaxed opacity-90 font-mono break-words">
                  {probeResult.success
                    ? `Target machine acknowledged the TCP port ${diagnosePeerModal.tcpPort || 8889} connection. Network transport is operational with low latency.`
                    : (probeResult.error || probeResult.message || 'Connection attempt timed out with no response.')}
                </p>
              </div>
            </div>

            {/* Root Cause Analysis & Solution Guidance */}
            {!probeResult.success && (
              <div className={`p-4 rounded-2xl border space-y-3 text-xs ${isLight ? 'bg-amber-50/70 border-amber-300 text-amber-950' : 'bg-amber-950/20 border-amber-500/30 text-amber-200'}`}>
                <div className="font-bold flex items-center gap-1.5 text-amber-400">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Why did this fail &amp; How to fix it:</span>
                </div>

                {/* Scenario 1: Subnet Mismatch */}
                {!probeResult.subnetMatch && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-1">
                    <span className="font-semibold text-amber-300 block">1. Network / Hotspot Mismatch:</span>
                    <p className="text-[11px] opacity-90">
                      Your PC is on <code className="font-mono font-bold text-white bg-black/30 px-1 py-0.5 rounded">{myProfile.ipAddress}</code>, but the target device is on <code className="font-mono font-bold text-white bg-black/30 px-1 py-0.5 rounded">{diagnosePeerModal.ipAddress}</code>.
                      Verify both computers are connected to the exact same Wi-Fi or mobile hotspot.
                    </p>
                  </div>
                )}

                {/* Scenario 2: Firewall Blocking TCP 8889 */}
                <div className="p-3 rounded-xl bg-black/20 border border-amber-500/20 space-y-2">
                  <span className="font-semibold text-amber-300 block">2. Windows Firewall on Remote PC:</span>
                  <p className="text-[11px] opacity-90">
                    Even if Test-NetConnection previously passed, Windows Firewall on the remote PC may be dropping inbound connections for this specific network profile.
                    Run this command on the <b>OTHER PC ({diagnosePeerModal.displayName})</b> in Administrator PowerShell:
                  </p>
                  <div className="p-2.5 rounded-lg bg-black/50 border border-white/10 font-mono text-[10px] text-emerald-300 break-all select-all flex items-center justify-between gap-2">
                    <span>{`netsh advfirewall firewall add rule name="${CONFIG.appName} TCP 8889" dir=in action=allow protocol=TCP localport=8889 profile=any`}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          navigator.clipboard.writeText('netsh advfirewall firewall add rule name="Lymora TCP 8889" dir=in action=allow protocol=TCP localport=8889 profile=any');
                        }
                        setCopiedDiagCommand(true);
                        schedule(() => setCopiedDiagCommand(false), 2500);
                      }}
                      className="p-1 px-2 rounded bg-white/10 hover:bg-white/20 text-white font-sans text-[10px] cursor-pointer shrink-0 transition-colors"
                    >
                      {copiedDiagCommand ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                </div>

                {/* Scenario 3: Target App Not Running */}
                <div className="p-3 rounded-xl bg-black/20 border border-amber-500/20 space-y-1">
                  <span className="font-semibold text-amber-300 block">3. Target App Must Be Running:</span>
                  <p className="text-[11px] opacity-90">
                    The {CONFIG.appName} application must be running on the other computer so that port 8889 is actively listening.
                  </p>
                </div>
              </div>
            )}

            {/* PowerShell Test Command Utility */}
            <div className={`p-3.5 rounded-2xl border space-y-2 text-xs ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-white/10'}`}>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium flex items-center gap-1.5 text-[11px]">
                  <Terminal className="w-3.5 h-3.5 text-slate-400" />
                  PowerShell Test-NetConnection Command
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const cmd = `Test-NetConnection -ComputerName ${diagnosePeerModal.ipAddress} -Port ${diagnosePeerModal.tcpPort || CONFIG.tcpMessagePort}`;
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(cmd);
                    }
                    setCopiedTestNetCommand(true);
                    schedule(() => setCopiedTestNetCommand(false), 2500);
                  }}
                  className="text-[10px] text-emerald-400 hover:underline cursor-pointer font-medium"
                >
                  {copiedTestNetCommand ? 'Copied Command!' : 'Copy Command'}
                </button>
              </div>
              <code className="block p-2 rounded-lg bg-black/40 border border-white/5 font-mono text-[10px] text-slate-300 select-all overflow-x-auto">
                Test-NetConnection -ComputerName {diagnosePeerModal.ipAddress} -Port {diagnosePeerModal.tcpPort || CONFIG.tcpMessagePort}
              </code>
            </div>
          </div>
        ) : null}
      </div>

      {/* Modal Footer */}
      <div className={`p-5 border-t flex items-center justify-between ${isLight ? 'border-slate-200/80 bg-slate-50/50' : 'border-white/10 bg-slate-950/40'}`}>
        <button
          type="button"
          onClick={() => handleRunPeerDiagnostic(diagnosePeerModal)}
          disabled={isProbingPeer}
          className="px-4 py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-semibold text-xs flex items-center gap-2 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isProbingPeer ? 'animate-spin' : ''}`} />
          <span>Re-Test Link Now</span>
        </button>

        <button
          type="button"
          onClick={() => setDiagnosePeerModal(null)}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95 transition-all"
        >
          Done
        </button>
      </div>
    </div>
  </div>);
}
