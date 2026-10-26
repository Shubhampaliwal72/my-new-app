import { useState, type FormEvent } from 'react';
import { UsersRound, Loader2 } from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import Presence from '../../components/ui/Presence';
import type { Peer } from '../../types/messenger';
import { errorMessage } from '../../types/guards';

export default function CreateGroupDialog({ peers, create, close }: { peers: Peer[]; create: (name: string, members: string[]) => Promise<void>; close: () => void }) {
  const [name, setName] = useState(''), [selected, setSelected] = useState<string[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy || !name.trim() || !selected.length) return;
    setBusy(true); setError('');
    try { await create(name.trim(), selected); close(); }
    catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  };
  return <Dialog title="Create a group" description="Bring people on your local network into one conversation. You are included automatically." busy={busy} onClose={close} footer={<><button className="ui-button" onClick={close} disabled={busy}>Cancel</button><button className="ui-button ui-primary" type="submit" form="create-group" disabled={busy || !name.trim() || !selected.length}>{busy ? <Loader2 size={16} className="animate-spin" /> : <UsersRound size={16} />}Create group</button></>}>
    <form id="create-group" className="ui-form" onSubmit={event => void submit(event)}>
      <label className="ui-field">Group name<input autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)} placeholder="For example, Design team" disabled={busy} required /></label>
      <fieldset className="group-member-picker" disabled={busy}><legend>Members <span className="ui-muted">({selected.length} selected · up to 31)</span></legend>
        {peers.length === 0 && <p className="ui-muted">Find or add another device before creating a group.</p>}
        {peers.map(peer => <label key={peer.id} className="group-pick-member"><input type="checkbox" checked={selected.includes(peer.id)} disabled={!selected.includes(peer.id) && selected.length >= 31} onChange={event => setSelected(previous => event.target.checked ? [...previous, peer.id] : previous.filter(id => id !== peer.id))} /><span><strong>{peer.displayName}</strong><Presence online={peer.status === 'ONLINE'} /></span></label>)}
      </fieldset>
      {error && <p role="alert" className="ui-error">{error}</p>}
      <p className="ui-muted">Offline members receive invitations when reachable during the retry window. You can resend failed invitations from the member list.</p>
    </form>
  </Dialog>;
}
