import { Moon, RefreshCw, Sun } from 'lucide-react';
import Brand from '../Brand';
import type { usePeers } from '../../features/contacts/usePeers';
import type { usePreferences } from '../../features/settings/usePreferences';
type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setThemeMode'> & Pick<ReturnType<typeof usePeers>, 'handleRefreshDiscovery' | 'isRefreshing'>;
export default function AppHeader({ isLight, setThemeMode, handleRefreshDiscovery, isRefreshing }: Props) {
  return (
    <header className="ui-app-header">
      <div className="ui-brand">
        <Brand />
      </div>
      <div className="ui-actions">
        <button
          className="ui-button"
          onClick={handleRefreshDiscovery}
          disabled={isRefreshing}
          aria-label="Scan local network for devices"
        >
          <RefreshCw size={15} className={isRefreshing ? 'animate-spin' : ''} />
          {isRefreshing ? 'Finding devices…' : 'Find devices'}
        </button>
        <button
          className="ui-icon-button"
          onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
          aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        >
          {isLight ? <Moon size={18} /> : <Sun size={18} />}
        </button>
      </div>
    </header>
  );
}
