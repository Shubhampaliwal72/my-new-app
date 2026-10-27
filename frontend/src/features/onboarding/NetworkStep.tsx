export default function NetworkStep({ allowed, change, desktop }: { allowed: boolean; change: (value: boolean) => void; desktop: boolean }) {
  return <div className="setup-step">
    <p>Find nearby Lymora devices and chat without an internet connection.</p>
    <p className="ui-muted">Chats and received files are stored on this device. Your name and device details are visible on your network.</p>
    <label className="setup-permission"><input name="lanAccess" type="checkbox" required checked={allowed} onChange={event => change(event.target.checked)} /><span><strong>Allow local-network messaging</strong><span>Use a network you trust.</span></span></label>
    <details className="ui-advanced"><summary>Privacy details</summary><p>Devices are discovered automatically. This version does not provide device approval, verified pairing, or encrypted messaging. A discovered device is not a verified identity.</p><p>No email, phone number, or cloud account is needed.</p>{!desktop && <p>The browser uses a separately started local service; closing this page does not stop that service.</p>}</details>
  </div>;
}
