import { useState } from 'react';
import { Check, Copy, Loader2 } from 'lucide-react';
import Dialog from '../../components/Dialog';
import { getInitials } from '../../components/IdentityCard';
import { errorMessage } from '../../types/guards';
import type { usePeers } from '../contacts/usePeers';
import type { usePreferences } from './usePreferences';
type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setIsProfileOpen'> & Pick<ReturnType<typeof usePeers>, 'myDisplayName' | 'myProfile' | 'isActuallyConnected' | 'setMyDisplayName' | 'updateDisplayName' | 'handleCopyIp' | 'copiedIp'>;
export default function ProfileDialog({ setIsProfileOpen, myDisplayName, myProfile, isActuallyConnected, setMyDisplayName, updateDisplayName, handleCopyIp, copiedIp }: Props) {
    const [name, setName] = useState(myDisplayName || myProfile.displayName || myProfile.hostname);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const close = () => setIsProfileOpen(false);
    const save = async () => { if (!name.trim())
        return; setBusy(true); try {
        if (name.trim() !== myDisplayName) {
            await updateDisplayName(name.trim());
            setMyDisplayName(name.trim());
        }
        close();
    }
    catch (failure) {
        setError(errorMessage(failure, 'Could not save your profile.'));
        setBusy(false);
    } };
    return <Dialog title="Your profile" description="How you appear to people on your network." onClose={close} busy={busy} footer={<>
        <button className="ui-button" onClick={close} disabled={busy}>Cancel</button>
        <button className="ui-button ui-primary" onClick={save} disabled={busy || !name.trim()}>{busy && <Loader2 size={15} className="animate-spin"/>}Save changes</button>
        </>}>
    <div className="ui-profile-summary">
    <div className="ui-avatar ui-avatar-large">{getInitials(name || 'Me')}
    </div>
    <div>
    <strong>{myDisplayName || myProfile.hostname}
    </strong>
    <p>
    <span className={'ui-status-dot ' + (isActuallyConnected ? 'is-online' : '')}/>{isActuallyConnected ? 'Available on your network' : 'Not connected'}
    </p>
    </div>
    </div>
    <label className="ui-field">Display name<input value={name} onChange={event => setName(event.target.value)} maxLength={64} placeholder="Your name" disabled={busy}/>
    <small>People see this name in their chat list.</small>
    </label>
    <div className="ui-info-row">
    <span className="ui-muted">Device</span>
    <span>{myProfile.hostname}
    </span>
    </div>
    <div className="ui-info-row">
    <span className="ui-muted">Network address</span>
    <button className="ui-button" onClick={handleCopyIp}>{copiedIp ? <Check size={15}/> : <Copy size={15}/>} {copiedIp ? 'Copied' : myProfile.ipAddress || 'Unavailable'}
    </button>
    </div>{error && <p className="ui-error" role="alert">{error}
        </p>}
    </Dialog>;
}
