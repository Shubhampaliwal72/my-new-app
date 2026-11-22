import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, Loader2, ShieldCheck } from 'lucide-react';
import { electronBridge } from '../../integrations/electron/bridge';
import { errorMessage } from '../../types/guards';

export default function OrganizationLicense({ setup = false, onActiveChange }: { setup?: boolean; onActiveChange?: (active: boolean) => void }) {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<{ active: boolean; organizationName?: string; expiresAt?: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { let active = true; void electronBridge.getLicenseStatus?.().then(value => { if (active) { setStatus(value); onActiveChange?.(value.active); } }).catch(() => { if (active) { setStatus({ active: false }); onActiveChange?.(false); } }); return () => { active = false; }; }, [onActiveChange]);

  const activate = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !code.trim() || !electronBridge.activateLicense) return;
    setBusy(true); setError('');
    try { const result = await electronBridge.activateLicense(code); setStatus(result); onActiveChange?.(result.active); setCode(''); }
    catch (failure) { setError(errorMessage(failure, 'Could not activate this license.')); }
    finally { setBusy(false); }
  };

  const openRequestPage = () => { void electronBridge.openLicensePage?.().catch(() => setError('Could not open the Lymora website.')); };

  const content = <section className="organization-license" aria-labelledby="organization-license-title">
    <div className="organization-license-copy"><h2 id="organization-license-title">{setup ? 'Join an organization' : 'Using Lymora at an organization?'}</h2><p>{setup ? 'Enter the code approved for your organization. Requests are reviewed manually; personal LAN messaging remains free and works without a license.' : 'Personal use remains free. Request an organization code from Lymora, then activate it here. The signed license can be checked offline after activation.'}</p></div>
    {status?.active ? <p className="organization-license-active" role="status"><ShieldCheck size={17} aria-hidden="true"/> Activated for {status.organizationName}</p> : <>
      <form className="organization-license-form" onSubmit={event => void activate(event)}>
        <label className="ui-field" htmlFor="organization-license-code">Organization license code<input id="organization-license-code" name="licenseCode" autoComplete="off" spellCheck={false} autoCapitalize="characters" maxLength={64} value={code} onChange={event => { setCode(event.target.value); setError(''); }} placeholder="Enter your license code" disabled={busy}/></label>
        {error && <p role="alert" className="ui-error">{error}</p>}
        <button className="ui-button" type="submit" disabled={busy || !code.trim() || !electronBridge.activateLicense}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true"/> : <ShieldCheck size={15} aria-hidden="true"/>}{busy ? 'Checking code' : 'Activate organization license'}</button>
      </form>
      <button type="button" className="organization-license-link" onClick={openRequestPage}>{setup ? 'Request access on lymora.in' : 'Request an organization code'} <ArrowUpRight size={15} aria-hidden="true"/></button>
    </>}
    <p className="organization-license-note">Activation needs an internet connection once. The signed license is stored securely on this PC; local-network messaging can continue offline.</p>
  </section>;
  return content;
}
