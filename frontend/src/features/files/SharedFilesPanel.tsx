import { Download, FolderUp } from "lucide-react";
import type { SharedFile } from '../../types/messenger';
import type { usePreferences } from '../settings/usePreferences';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'> & { sharedFiles: SharedFile[] };

export default function SharedFilesPanel({ isLight, sharedFiles }: Props) {
  return (<main className="flex-1 h-full overflow-y-auto p-6 sm:p-8 relative">
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className={`text-base font-bold font-sans tracking-tight ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
            Shared Media &amp; Files
          </h2>
          <p className={`text-xs font-sans mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            High-speed direct TCP binary transfer with LAN peers.
          </p>
        </div>
      </div>

      {sharedFiles.length === 0 ? (
        <div className={`p-12 text-center rounded-3xl border space-y-3.5 backdrop-blur-2xl shadow-xl ${isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/30'
          }`}>
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-teal-500/20 to-emerald-400/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/20 shadow-lg shadow-emerald-500/10">
            <FolderUp className="w-8 h-8 text-emerald-400" />
          </div>
          <p className={`text-sm font-semibold font-sans ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
            No files shared yet
          </p>
          <p className={`text-xs font-sans max-w-sm mx-auto ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            Select a peer in Chats and click the attachment clip to transfer files directly at LAN gigabit speeds.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {sharedFiles.map((file) => (
            <div
              key={file.id}
              className={`p-4 rounded-2xl border flex items-center justify-between backdrop-blur-xl transition-all ${isLight ? 'bg-white/75 border-slate-200/80 shadow-xs hover:bg-white' : 'bg-slate-900/60 border-white/10 hover:border-white/20'
                }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-teal-500/20 to-emerald-400/20 text-emerald-400 flex items-center justify-center border border-emerald-500/20">
                  <Download className="w-5 h-5" />
                </div>
                <div>
                  <span className={`text-xs font-semibold font-sans block ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    {file.name}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {file.size} · From {file.sender} ({file.senderIp})
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  </main>);
}
