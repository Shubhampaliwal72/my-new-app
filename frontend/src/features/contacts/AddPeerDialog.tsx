import { X } from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import type { usePreferences } from '../settings/usePreferences';
import type { useManualPeer } from './useManualPeer';
type Props = Pick<ReturnType<typeof usePreferences>, 'setIsAddPeerOpen' | 'manualIp' | 'setManualIp' | 'manualPort' | 'setManualPort' | 'manualName' | 'setManualName'> & Pick<ReturnType<typeof useManualPeer>, 'handleAddManualPeer'>;
export default function AddPeerDialog({ setIsAddPeerOpen, manualIp, setManualIp, manualPort, setManualPort, manualName, setManualName, handleAddManualPeer }: Props) {
  return <Dialog title="Add a device" description="Connect over a reachable network. For routed or VPN connections, enter the other device’s address." onClose={() => setIsAddPeerOpen(false)}>
    <form onSubmit={handleAddManualPeer} className="ui-form">
      <label className="ui-field">Network address<input value={manualIp} onChange={event => setManualIp(event.target.value)} required placeholder="192.168.1.75" autoComplete="off" />
      </label>
      <label className="ui-field">Name <span className="ui-muted">(optional)</span>
        <input value={manualName} onChange={event => setManualName(event.target.value)} placeholder="Office computer" />
      </label>
      <details className="ui-advanced">
        <summary>Advanced</summary>
        <label className="ui-field">Messaging port<input type="number" min={1} max={65535} value={manualPort} onChange={event => setManualPort(event.target.value)} />
          <small>Keep the default unless the other device uses a custom port.</small>
        </label>
      </details>
      <div className="ui-actions ui-form-footer">
        <button type="button" className="ui-button" onClick={() => setIsAddPeerOpen(false)}>
          <X size={15} />Cancel</button>
        <button className="ui-button ui-primary" type="submit">Connect</button>
      </div>
    </form>
  </Dialog>;
}
