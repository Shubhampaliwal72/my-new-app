import { useState } from 'react';
import { Loader2, Monitor, Trash2, Users } from 'lucide-react';
import Dialog from '../../components/Dialog';
import { errorMessage } from '../../types/guards';
import type { usePreferences } from '../settings/usePreferences';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'> & Pick<ReturnType<typeof useConversations>, 'selectedPeer'> & Pick<ReturnType<typeof useMessageActions>, 'setIsClearChatModalOpen' | 'handleConfirmClearChat'>;
export default function ClearChatDialog({ selectedPeer, setIsClearChatModalOpen, handleConfirmClearChat }: Props) {
  const [scope, setScope] = useState<'me' | 'everyone'>('me');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!selectedPeer) return null;
  const close = () => setIsClearChatModalOpen(false);
  const confirm = async () => { setBusy(true); setError(''); try { await handleConfirmClearChat(scope); } catch (failure) { setError(errorMessage(failure, 'Could not clear this conversation. Try again.')); setBusy(false); } };
  return <Dialog title="Clear conversation?" description={selectedPeer.displayName} onClose={close} busy={busy} footer={<><button className="ui-button" onClick={close} disabled={busy}>Cancel</button><button className="ui-button ui-primary" onClick={confirm} disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}{busy ? 'Clearing…' : scope === 'me' ? 'Clear for me' : 'Clear for both devices'}</button></>}>
    <p className="ui-muted">Choose where to remove the messages. This cannot be undone.</p>
    <div className="ui-choice-list">
      <label className="ui-choice"><input type="radio" name="clear-scope" value="me" checked={scope === 'me'} onChange={() => setScope('me')} disabled={busy} /><Monitor size={20} /><span><strong>Only on this device</strong><small>{selectedPeer.displayName} keeps their copy.</small></span></label>
      <label className="ui-choice"><input type="radio" name="clear-scope" value="everyone" checked={scope === 'everyone'} onChange={() => setScope('everyone')} disabled={busy} /><Users size={20} /><span><strong>On both devices</strong><small>Also clears this conversation on {selectedPeer.displayName}'s device when connected.</small></span></label>
    </div>
    {error && <p role="alert" className="ui-error">{error}</p>}
  </Dialog>;
}
