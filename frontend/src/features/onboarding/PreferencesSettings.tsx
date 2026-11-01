import { useState } from 'react';
import PreferenceFields from './PreferenceFields';
import { updatePreferences } from './preferences';
import { useLocalPreferences } from './useLocalPreferences';
import { errorMessage } from '../../types/guards';
import { electronBridge } from '../../integrations/electron/bridge';

export default function PreferencesSettings() {
  const { preferences, setPreferences, error: readError } = useLocalPreferences();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [notice,setNotice]=useState('');
  const testNotification=async()=>{
    setBusy(true);setError('');setNotice('');
    try{await electronBridge.testDesktopNotification?.();setNotice('Windows accepted the test. If no banner appeared, enable notification banners for Lymora LAN in Windows settings and turn off Do not disturb.');}
    catch(failure){setError(errorMessage(failure,'Could not send a test notification.'));}
    finally{setBusy(false);}
  };
  if (!preferences) return <p role={readError ? 'alert' : 'status'}>{readError ? 'Could not read preferences. Reopen Settings to retry.' : 'Loading preferences…'}</p>;
  const notificationDetails=electronBridge.platform==='win32'?<div className="setup-folder"><p className="ui-muted">Windows can hide banners while messages arrive. Allow banners for Lymora LAN and turn off Do not disturb.</p><div className="ui-actions"><button type="button" className="ui-button" disabled={busy||!preferences.notifications||!electronBridge.testDesktopNotification} onClick={()=>void testNotification()}>Test notification</button><button type="button" className="ui-button" disabled={busy||!electronBridge.openNotificationSettings} onClick={()=>void electronBridge.openNotificationSettings?.().catch(failure=>setError(errorMessage(failure)))}>Windows notification settings</button></div>{notice&&<p role="status" className="ui-muted">{notice}</p>}{error&&<p role="alert" className="ui-error">{error}</p>}</div>:undefined;
  return <section aria-label="App preferences"><PreferenceFields notificationDetails={notificationDetails} value={preferences} startupSupported={preferences.startupSupported === true} disabled={busy} onError={setError} change={patch => {
    setBusy(true); setError('');
    void updatePreferences(patch).then(setPreferences).catch(failure => setError(errorMessage(failure))).finally(() => setBusy(false));
  }} />{!notificationDetails&&error&&<p role="alert" className="ui-error">{error}</p>}</section>;
}
