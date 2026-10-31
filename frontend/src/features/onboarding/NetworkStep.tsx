export default function NetworkStep({ allowed, change, desktop }: { allowed: boolean; change: (value: boolean) => void; desktop: boolean }) {
  return <div className="setup-step">
    <p>Find nearby Lymora devices and chat without an internet connection.</p>
    <p className="ui-muted">Chats and received files are stored on this device. Your name and device details are visible on your network.</p>
    <label className="setup-permission"><input name="lanAccess" type="checkbox" required checked={allowed} onChange={event => change(event.target.checked)} /><span><strong>Allow local-network messaging</strong><span>Use a network you trust.</span></span></label>
    <details className="ui-advanced"><summary>Privacy details</summary><p>Connect to a nearby device; the other person accepts once. Chats and file transfers use encrypted connections. Accept only people you expect. Optional fingerprint comparison helps check who you are connecting to. History and downloaded files are stored locally without application-level disk encryption.</p><p>No email, phone number, or cloud account is needed.</p>{!desktop && <p>The browser uses a separately started local service; closing this page does not stop that service.</p>}</details>
  </div>;
}
