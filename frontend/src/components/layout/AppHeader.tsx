import { MessageSquare, Moon, RefreshCw, Search, Sun } from 'lucide-react';
import Brand from '../Brand';
import type { usePeers } from '../../features/contacts/usePeers';
import type { usePreferences } from '../../features/settings/usePreferences';
type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setThemeMode'> & Pick<ReturnType<typeof usePeers>, 'handleRefreshDiscovery' | 'isRefreshing'> & {onSearch?:()=>void};
export default function AppHeader({ isLight, setThemeMode, handleRefreshDiscovery, isRefreshing, onSearch }: Props) {
  return (
    <header className="ui-app-header">
      <div className="ui-brand">
        <Brand variant="mark" />
        <strong className="ui-brand-name">Lymora</strong>
        <span className="ui-brand-tagline">LAN Messenger</span>
      </div>
      <div className="ui-actions">
        <button
          className="ui-button"
          onClick={handleRefreshDiscovery}
          disabled={isRefreshing}
          aria-label="Scan local network for devices"
        >
          {isRefreshing ? <RefreshCw size={16} className="animate-spin" /> : <MessageSquare size={16} />}
          {isRefreshing ? 'Finding devices…' : 'Find devices'}
        </button>
        <button
          className="ui-icon-button"
          onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
          data-tooltip={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        >
          {isLight ? <Moon size={18} /> : <Sun size={18} />}
        </button>
        {onSearch&&<button className="ui-icon-button" aria-label="Search message history" data-tooltip-side="bottom" onClick={onSearch}><Search size={18}/></button>}
      </div>
    </header>
  );
}
