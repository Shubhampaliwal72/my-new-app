import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import { electronBridge } from '../../integrations/electron/bridge';
import { useAppUpdates } from './useAppUpdates';
import UpdatesPanel from './UpdatesPanel';

export default function UpdateIndicator() {
  const state = useAppUpdates();
  const [open, setOpen] = useState(false);
  useEffect(() => electronBridge.onOpenUpdates?.(() => setOpen(true)), []);
  const visible = !!state.version && ['available', 'downloading', 'downloaded', 'error', 'installing'].includes(state.phase);
  const label = state.phase === 'downloading' ? 'Updating ' + Math.floor(state.percent) + '%' : state.phase === 'downloaded' ? 'Update ready' : 'Update available';
  return <>{visible && <button className="ui-button app-update-indicator" onClick={() => setOpen(true)} aria-label={label}>{state.phase === 'downloading' ? <RefreshCw size={15} className="animate-spin"/> : <Download size={15}/>}<span>{label}</span></button>}
    {open && <Dialog title="Lymora updates" description="A newer version, on your terms." onClose={() => setOpen(false)}><UpdatesPanel/></Dialog>}
  </>;
}
