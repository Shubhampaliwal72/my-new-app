import { Bell, Folder, Power } from 'lucide-react';
import { electronBridge } from '../../integrations/electron/bridge';
import type { SetupRequest } from '../../../../shared/setup';
import type { ReactNode } from 'react';
type Props = { value: SetupRequest; change: (patch: Partial<SetupRequest>) => void; startupSupported: boolean; disabled?: boolean; onError: (text: string) => void; notificationDetails?: ReactNode };
export default function PreferenceFields({ value, change, startupSupported, disabled, onError, notificationDetails }: Props) {
  const desktop = !!electronBridge.completeSetup;
  const folder = async () => {
    try { const directory = await electronBridge.chooseDownloadDirectory?.(); if (directory) change({ downloadDirectory: directory }); }
    catch { onError('Could not open the folder picker. Try again.'); }
  };
  return <fieldset className="setup-preferences" disabled={disabled}>
    <legend className="sr-only">Your preferences</legend>
    <label className="setup-permission"><input name="notifications" type="checkbox" disabled={!desktop} checked={value.notifications} onChange={event => change({ notifications: event.target.checked })} /><Bell size={18} aria-hidden="true" /><span><strong>Desktop notifications</strong><span>Get alerts for every incoming message, including the open chat.</span></span></label>
    {desktop && <div className="setup-folder quiet-hours-settings">
      <label className="setup-permission"><input type="checkbox" checked={value.quietHours?.enabled === true} onChange={event => change({ quietHours: { ...(value.quietHours || { start: '22:00', end: '07:00' }), enabled: event.target.checked } })} /><Bell size={18} aria-hidden="true" /><span><strong>Quiet hours</strong><span>Pause desktop alerts every day during these local times. Messages still arrive.</span></span></label>
      <div className="quiet-hours-times">
        <label className="ui-field">From<input aria-label="Quiet hours start" type="time" value={value.quietHours?.start || '22:00'} disabled={!value.quietHours?.enabled} onChange={event => change({ quietHours: { ...(value.quietHours || { enabled: false, end: '07:00' }), start: event.target.value } })}/></label>
        <label className="ui-field">Until<input aria-label="Quiet hours end" type="time" value={value.quietHours?.end || '07:00'} disabled={!value.quietHours?.enabled} onChange={event => change({ quietHours: { ...(value.quietHours || { enabled: false, start: '22:00' }), end: event.target.value } })}/></label>
      </div>
    </div>}
    {notificationDetails}
    {startupSupported && <label className="setup-permission"><input name="startWithWindows" type="checkbox" checked={value.startWithWindows === true} onChange={event => change({ startWithWindows: event.target.checked })} /><Power size={18} aria-hidden="true" /><span><strong>Start Lymora with Windows</strong></span></label>}
    {desktop && <div className="setup-folder"><div><Folder size={18} aria-hidden="true" /><strong>Download folder</strong></div><p className="ui-muted" title={value.downloadDirectory || undefined}>{value.downloadDirectory?.split(/[\\/]/).filter(Boolean).pop() || 'Downloads'}</p><div className="ui-actions"><button type="button" className="ui-button" onClick={() => void folder()}>Choose folder</button>{value.downloadDirectory && <button type="button" className="ui-button" onClick={() => change({ downloadDirectory: null })}>Use Downloads</button>}</div><small className="ui-muted">You choose when to save a received file.</small></div>}
    <p className="ui-muted">You can change these choices in Settings.</p>
  </fieldset>;
}
