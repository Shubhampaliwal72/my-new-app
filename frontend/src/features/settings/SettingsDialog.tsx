import { useId, useState } from 'react';
import { Loader2, Moon, Sun } from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import PermissionsSettings from '../onboarding/PermissionsSettings';
import AccentPicker from './AccentPicker';
import AboutSection from './AboutSection';
import SupportSection from '../support/SupportSection';
import PreferencesSettings from '../onboarding/PreferencesSettings';
import UserBackupSection from './UserBackupSection';
import StorageInventorySection from './StorageInventorySection';
import OrganizationLicense from '../onboarding/OrganizationLicense';
import { errorMessage } from '../../types/guards';
import type { usePeers } from '../contacts/usePeers';
import type { useBackendDiagnostics } from '../diagnostics/useBackendDiagnostics';
import type { usePreferences } from './usePreferences';
type Props = Pick<ReturnType<typeof usePreferences>, 'setIsSettingsOpen' | 'setSettingsTab' | 'settingsTab' | 'updateTrayMemoryReclaim' | 'trayMemoryReclaimDelay' | 'customIpInput' | 'setCustomIpInput' | 'setThemeMode' | 'themeMode' | 'accent' | 'setAccent'> & Pick<ReturnType<typeof usePeers>, 'myDisplayName' | 'myProfile' | 'setMyDisplayName' | 'updateDisplayName' | 'applyManualIp'> & Pick<ReturnType<typeof useBackendDiagnostics>, 'toggleAppearOffline' | 'isAppearOffline'>;
export default function SettingsDialog(props: Props) {
  const { setIsSettingsOpen, setSettingsTab, settingsTab, myDisplayName, myProfile, setMyDisplayName, updateDisplayName, updateTrayMemoryReclaim, trayMemoryReclaimDelay, toggleAppearOffline, isAppearOffline, customIpInput, setCustomIpInput, applyManualIp, setThemeMode, themeMode, accent, setAccent } = props;
  const sectionId=useId();
  const sections=[['general','General'],['preferences','Preferences'],['privacy','Privacy'],['appearance','Appearance'],['network','Network'],['license','License'],['support','Help & support'],['about','About']] as const;
  const [name, setName] = useState(myDisplayName || myProfile.displayName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const setAddress = async (address: string) => {
    setBusy(true);
    setError('');
    try {
      if (!await applyManualIp(address)) {
        setError('Could not save the network address. Please try again.');
      } else {
        setCustomIpInput('');
      }
    } finally {
      setBusy(false);
    }
  };
  const validAddress = customIpInput.trim().split('.').length === 4 && customIpInput.trim().split('.').every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await updateDisplayName(name.trim());
      setMyDisplayName(name.trim());
    } catch (failure) {
      setError(errorMessage(failure, 'Could not save your name.'));
    } finally {
      setBusy(false);
    }
  };
  return <Dialog className="settings-dialog" title="Settings" description="Your profile, preferences and appearance." onClose={()=>setIsSettingsOpen(false)} busy={busy} footer={<button className="ui-button ui-primary" disabled={busy} onClick={()=>setIsSettingsOpen(false)}>Done</button>}>
    <div className="settings-layout">
      <div className="ui-tabs settings-nav" role="tablist" aria-label="Settings sections" aria-orientation="vertical">{sections.map(([tab,label],index)=><button type="button" key={tab} id={sectionId+'-'+tab} role="tab" aria-selected={settingsTab===tab} aria-controls={sectionId+'-panel'} tabIndex={settingsTab===tab?0:-1} onClick={()=>setSettingsTab(tab)} onKeyDown={event=>{const direction=event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0;const next=event.key==='Home'?0:event.key==='End'?sections.length-1:direction?(index+direction+sections.length)%sections.length:-1;if(next>=0){event.preventDefault();setSettingsTab(sections[next][0]);event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()}}}>{label}</button>)}</div>
      <div key={settingsTab} className="settings-panel" id={sectionId+'-panel'} role="tabpanel" aria-labelledby={sectionId+'-'+settingsTab} tabIndex={0}>
        {settingsTab==='general'&&<><div className="settings-section-heading"><h3>General</h3><p className="ui-muted">Your identity and background window.</p></div><label className="ui-field">Display name<div className="ui-input-action"><input value={name} maxLength={64} onChange={event=>setName(event.target.value)}/><button className="ui-button" onClick={()=>void save()} disabled={busy||!name.trim()||name.trim()===myDisplayName}>{busy?<Loader2 size={15} className="animate-spin"/>:'Save'}</button></div></label><label className="ui-field">When the app stays in the tray<select value={trayMemoryReclaimDelay} onChange={event=>updateTrayMemoryReclaim(Number(event.target.value))}><option value={30000}>Free window memory after 30 seconds</option><option value={60000}>Free window memory after 1 minute</option><option value={300000}>Free window memory after 5 minutes</option><option value={0}>Keep the window ready</option></select><small>Background messages and notifications keep working.</small></label><UserBackupSection/><StorageInventorySection/></>}
        {settingsTab==='preferences'&&<><div className="settings-section-heading"><h3>App preferences</h3><p className="ui-muted">Notifications, startup and downloads.</p></div><PreferencesSettings/></>}
        {settingsTab==='privacy'&&<PermissionsSettings onOpenSecurity={()=>setIsSettingsOpen(false)}/>}
        {settingsTab==='appearance'&&<><div className="settings-section-heading"><h3>Appearance</h3><p className="ui-muted">Choose a theme and accent.</p></div><div className="ui-theme-options"><button className="ui-theme-option" data-selected={themeMode==='light'} onClick={()=>setThemeMode('light')} aria-pressed={themeMode==='light'}><span className="ui-theme-preview is-light"><i/><i/><i/></span><span><Sun size={17}/>Light</span></button><button className="ui-theme-option" data-selected={themeMode==='dark'} onClick={()=>setThemeMode('dark')} aria-pressed={themeMode==='dark'}><span className="ui-theme-preview is-dark"><i/><i/><i/></span><span><Moon size={17}/>Dark</span></button></div><AccentPicker value={accent} onChange={setAccent}/></>}
        {settingsTab==='network'&&<><div className="settings-section-heading"><h3>Network</h3><p className="ui-muted">Visibility and local address.</p></div><div className="ui-setting-row"><div><strong>Appear offline</strong><p className="ui-muted">Hide from discovery. Existing direct chats can still work.</p></div><button className="ui-switch" role="switch" aria-label="Appear offline" aria-checked={isAppearOffline} onClick={()=>void toggleAppearOffline()}><span/></button></div><div className="ui-info-row"><span className="ui-muted">Network address</span><span>{myProfile.ipAddress}</span></div><details className="ui-advanced"><summary>Advanced connection settings</summary><p className="ui-muted">Automatic address detection usually works best.</p><label className="ui-field">Custom network address<input value={customIpInput} onChange={event=>setCustomIpInput(event.target.value)} placeholder="192.168.1.100"/></label><div className="ui-actions"><button className="ui-button" disabled={busy} onClick={()=>void setAddress('auto')}>Use automatic</button><button className="ui-button" disabled={busy||!validAddress} onClick={()=>void setAddress(customIpInput.trim())}>Use this address</button></div></details></>}
        {settingsTab==='license'&&<><div className="settings-section-heading"><h3>Organization license</h3><p className="ui-muted">Manage organization activation on this PC.</p></div><OrganizationLicense/></>}
        {settingsTab==='about'&&<AboutSection/>}
        {settingsTab==='support'&&<SupportSection/>}
        {error&&<p role="alert" className="ui-error">{error}</p>}
      </div>
    </div>
  </Dialog>;
}
