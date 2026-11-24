import { Download, Loader2, RefreshCw } from 'lucide-react';
import { updateAction, useAppUpdates } from './useAppUpdates';

export default function UpdatesPanel() {
  const state = useAppUpdates();
  const busy = ['checking', 'downloading', 'installing'].includes(state.phase);
  const download = !!state.version && ['available', 'error'].includes(state.phase);
  return <section className="app-updates" aria-label="Application updates">
    <div className="app-update-heading"><RefreshCw size={18}/><h3>Application updates</h3></div>
    <p className="ui-muted">Installed version {state.currentVersion}{state.version ? ' · Available ' + state.version : ''}</p>
    <p role={state.phase === 'error' ? 'alert' : 'status'}>{state.message}</p>
    {state.releaseNotes.length > 0 && <div className="app-update-notes"><h4>Release notes</h4><ul>{state.releaseNotes.map((note, index) => <li key={`${index}-${note.slice(0, 32)}`}>{note}</li>)}</ul></div>}
    {state.phase === 'downloading' && <div className="app-update-progress"><progress max={100} value={state.percent} aria-label="Update download progress"/><span>{Math.floor(state.percent)}%</span></div>}
    <div className="ui-actions">
      {state.phase === 'downloaded' ? <button className="ui-button ui-primary" onClick={() => void updateAction('install')}>Restart and install</button>
        : download ? <button className="ui-button ui-primary" onClick={() => void updateAction('download')}><Download size={16}/>{state.phase === 'error' ? 'Retry download' : 'Download update'}</button>
        : <button className="ui-button" disabled={busy || state.phase === 'unsupported'} onClick={() => void updateAction('check')}>{busy && <Loader2 size={16} className="animate-spin"/>}{state.phase === 'checking' ? 'Checking...' : state.phase === 'downloading' ? 'Downloading...' : state.phase === 'installing' ? 'Installing...' : 'Check for updates'}</button>}
    </div>
    <small className="ui-muted">Internet is needed only to check and download updates. Restart is always your choice. LAN messaging works without internet.</small>
  </section>;
}
