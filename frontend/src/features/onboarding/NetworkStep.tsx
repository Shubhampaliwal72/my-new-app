export default function NetworkStep({ allowed, change, desktop }: { allowed: boolean; change: (value: boolean) => void; desktop: boolean }) {
  return <div className="setup-step">
    <p>Find nearby Lymora devices and chat without an internet connection.</p>
    <p className="ui-muted">Chats and received files are stored on this device. Your name and device details are visible on your network.</p>
    <label className="setup-permission"><input name="lanAccess" type="checkbox" required checked={allowed} onChange={event => change(event.target.checked)} /><span><strong>Allow local-network messaging</strong><span>Use a network you trust.</span></span></label>
    <details className="ui-advanced"><summary>Privacy details</summary><p>Before messaging, compare the pairing code and approve the device on both PCs. Chats and file transfers require a paired encrypted connection. Names and discovery alone do not verify a person. History and downloaded files are stored locally without application-level disk encryption.</p><p>No email, phone number, or cloud account is needed.</p>{!desktop && <p>The browser uses a separately started local service; closing this page does not stop that service.</p>}</details>
  </div>;
}
