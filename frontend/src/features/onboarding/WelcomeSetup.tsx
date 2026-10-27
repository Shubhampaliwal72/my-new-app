import { useState, type FormEvent } from 'react';
import { ArrowRight, Bell, Loader2, Moon, ShieldCheck, Sun, Wifi } from 'lucide-react';
import Brand from '../../components/Brand';
import { electronBridge } from '../../integrations/electron/bridge';
import { errorMessage } from '../../types/guards';
import { useTheme } from '../settings/useTheme';
import { finishSetup, type SetupStatus } from './preferences';

export default function WelcomeSetup({initial,completed}:{initial:SetupStatus;completed:(status:SetupStatus)=>void}) {
  const [name,setName]=useState(initial.displayName||initial.suggestedDisplayName||''),[lan,setLan]=useState(false),[notifications,setNotifications]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const {isLight,setThemeMode}=useTheme();
  const desktop=!!electronBridge.completeSetup;
  const submit=async(event:FormEvent)=>{event.preventDefault();if(busy||!name.trim()||!lan)return;setBusy(true);setError('');try{completed(await finishSetup({displayName:name.trim(),lanAccess:lan,notifications}))}catch(failure){setError(errorMessage(failure,'Could not start Lymora. Please try again.'))}finally{setBusy(false)}};
  return <main className="setup-screen"><section className="setup-card" aria-labelledby="setup-title">
    <div className="setup-heading"><Brand/><button type="button" className="ui-icon-button" aria-label={isLight?'Switch to Dark Mode':'Switch to Light Mode'} onClick={()=>setThemeMode(isLight?'dark':'light')}>{isLight?<Moon size={18}/>:<Sun size={18}/>}</button></div>
    <h1 id="setup-title">Your network. Your conversations.</h1><p className="ui-muted">A quick introduction before you connect.</p>
    <form onSubmit={event=>void submit(event)} className="setup-form">
      <label className="ui-field">What should people call you?<input name="displayName" autoComplete="nickname" maxLength={64} value={name} onChange={event=>setName(event.target.value)} placeholder="Your name or nickname" required disabled={busy}/><small>This display name is shared with people on your local network. You can change it in your profile.</small></label>
      <fieldset disabled={busy} className="setup-permissions"><legend>Choose what Lymora can use</legend>
        <label className="setup-permission"><input type="checkbox" checked={lan} onChange={event=>setLan(event.target.checked)} required/><Wifi size={19} aria-hidden="true"/><span><strong>Allow local-network messaging <small>Required</small></strong><span>Discover and connect to nearby devices on the same network. Your display name, device name and local network address are visible to peers.</span></span></label>
        <label className="setup-permission"><input type="checkbox" checked={notifications} onChange={event=>setNotifications(event.target.checked)} disabled={!desktop}/><Bell size={19} aria-hidden="true"/><span><strong>Allow desktop notifications <small>Optional</small></strong><span>{desktop?'Show message alerts when you are away from a conversation. You can turn these off in Settings. Windows notification settings still apply.':'Available in the desktop app. Browser setup does not enable desktop alerts.'}</span></span></label>
      </fieldset>
      <div className="setup-privacy"><ShieldCheck size={19} aria-hidden="true"/><p>Your profile, chats and selected files stay on your device and the peers you share them with. No email, phone number or account is needed. Camera, microphone, location and contacts access are not requested.</p></div>
      <p className="setup-footnote">{desktop?'Lymora starts its LAN service after you allow access. Windows may ask about the firewall; you can also configure access from Settings.':'This browser connects to a backend you start separately. Its network service is controlled outside this page.'}</p>
      {error&&<p role="alert" className="ui-error">{error}</p>}
      <div className="setup-actions">{desktop&&<button type="button" className="ui-button" disabled={busy} onClick={()=>electronBridge.quitSetup?.()}>Not now — quit</button>}<button type="submit" className="ui-button ui-primary" disabled={busy||!name.trim()||!lan}>{busy?<Loader2 size={16} className="animate-spin"/>:<ArrowRight size={16}/>} {busy?'Starting Lymora…':'Start messaging'}</button></div>
    </form>
  </section></main>;
}
