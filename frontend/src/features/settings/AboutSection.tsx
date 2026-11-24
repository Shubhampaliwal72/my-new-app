import { useEffect, useState } from 'react';
import type { AppBuildInfo } from '../../../../shared/build-info';
import metadata from '../../../package.json';
import { electronBridge } from '../../integrations/electron/bridge';
import UpdatesPanel from '../updates/UpdatesPanel';

export default function AboutSection() {
  const [info, setInfo] = useState<AppBuildInfo | null>(electronBridge.getAppBuildInfo ? null : {
    version: metadata.version, buildNumber: null, buildLabel: null, channel: 'unpackaged', builtAt: null, commit: null,
  });
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    electronBridge.getAppBuildInfo?.().then(value => { if (active) setInfo(value); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);
  return <section className="app-updates" aria-label="About Lymora LAN">
    <h3>Lymora LAN</h3>
    <p className="ui-muted">Messaging for your local network.</p>
    {error ? <p role="alert" className="ui-error">Version information is unavailable. Reopen Settings to try again.</p> : !info ? <p role="status">Loading version…</p> : <>
      <div className="ui-info-row"><span className="ui-muted">Version</span><span>{info.version}</span></div>
      <div className="ui-info-row"><span className="ui-muted">Build</span><span>{info.buildLabel ?? 'Unnumbered'}</span></div>
      <div className="ui-info-row"><span className="ui-muted">Channel</span><span>{info.channel === 'unpackaged' ? 'Unpackaged development' : info.channel === 'release' ? 'Release' : info.channel === 'testing' ? 'TESTING BUILD · UNSIGNED' : 'Development'}</span></div>
    </>}
    <UpdatesPanel/>
  </section>;
}
