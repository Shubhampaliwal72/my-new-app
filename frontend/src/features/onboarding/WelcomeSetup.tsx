import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Loader2, Moon, Sun } from 'lucide-react';
import Brand from '../../components/Brand';
import { electronBridge } from '../../integrations/electron/bridge';
import { errorMessage } from '../../types/guards';
import { useTheme } from '../settings/useTheme';
import { finishSetup, saveSetupDraft, type SetupStatus, type SetupRequest } from './preferences';
import ProfileFields from './ProfileFields';
import NetworkStep from './NetworkStep';
import PreferenceFields from './PreferenceFields';
import OrganizationLicense from './OrganizationLicense';

const titles = ['Make it yours', 'Connect nearby', 'Your preferences'];
export default function WelcomeSetup({ initial, completed }: { initial: SetupStatus; completed: (status: SetupStatus) => void }) {
  const [step, setStep] = useState(initial.currentStep ?? 0);
  const [accessMode, setAccessMode] = useState<'free' | 'organization'>('free');
  const [organizationLicenseActive, setOrganizationLicenseActive] = useState(false);
  const [value, setValue] = useState<SetupRequest>({ ...initial, displayName: initial.displayName || initial.suggestedDisplayName || '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const { isLight, setThemeMode } = useTheme();
  const updateOrganizationStatus = useCallback((active: boolean) => setOrganizationLicenseActive(active), []);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);
  const desktop = !!electronBridge.completeSetup;
  const change = (patch: Partial<SetupRequest>) => { setValue(previous => ({ ...previous, ...patch })); setError(''); };
  const validName = !!value.displayName.trim() && [...value.displayName.trim()].length <= 64 && !/[\x00-\x1f\x7f]/.test(value.displayName);
  const next = async (event: FormEvent) => {
    event.preventDefault(); if (busy || !validName || (step > 0 && !value.lanAccess) || (step === 0 && accessMode === 'organization' && !organizationLicenseActive)) return;
    setBusy(true); setError('');
    try {
      if (step === 2) completed(await finishSetup(value));
      else { const nextStep = (step + 1) as 1 | 2; await saveSetupDraft({ ...value, currentStep: nextStep }); setStep(nextStep); }
    } catch (failure) { setError(errorMessage(failure, 'Could not save your choices. Please try again.')); }
    finally { setBusy(false); }
  };
  const back = async () => {
    if (busy || step === 0) return; setBusy(true); setError('');
    try { const previous = (step - 1) as 0 | 1; await saveSetupDraft({ ...value, currentStep: previous }); setStep(previous); }
    catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); }
  };
  return <main className="setup-screen"><section className="setup-card" aria-labelledby="setup-title">
    <div className="setup-heading"><Brand /><button type="button" className="ui-icon-button" aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'} onClick={() => setThemeMode(isLight ? 'dark' : 'light')}><span aria-hidden="true">{isLight ? <Moon size={18} /> : <Sun size={18} />}</span></button></div>
    <ol className="setup-progress" aria-label="Setup progress">{titles.map((title, index) => <li key={title} aria-current={step === index ? 'step' : undefined}><span>{index + 1}</span><span className="sr-only">{title}</span></li>)}</ol>
    <h1 id="setup-title" tabIndex={-1} ref={heading}>{titles[step]}</h1><p className="ui-muted">Step {step + 1} of 3</p>
    <form onSubmit={event => void next(event)} className="setup-form" aria-busy={busy}>
      <div key={step} className="setup-step-content">
        {step === 0 && <>
          <fieldset className="setup-access-choice" disabled={busy}>
            <legend>Choose how to begin</legend>
            <label className={accessMode === 'free' ? 'is-selected' : ''}>
              <input type="radio" name="accessMode" value="free" checked={accessMode === 'free'} onChange={() => setAccessMode('free')} />
              <span><strong>Start free</strong><small>Use Lymora for personal LAN messaging. No account or license is required.</small></span>
            </label>
            <label className={accessMode === 'organization' ? 'is-selected' : ''}>
              <input type="radio" name="accessMode" value="organization" checked={accessMode === 'organization'} onChange={() => setAccessMode('organization')} />
              <span><strong>Join an organization</strong><small>Enter a code approved and issued by your organization administrator.</small></span>
            </label>
          </fieldset>
          {accessMode === 'organization' && <OrganizationLicense setup onActiveChange={updateOrganizationStatus} />}
          <label className="ui-field">Display name<input name="displayName" autoComplete="nickname" maxLength={64} value={value.displayName} onChange={event => change({ displayName: event.target.value })} placeholder="Your name or nickname" required disabled={busy} /><small>People on your network see this name.</small></label>
          <ProfileFields team={value.team || ''} avatarId={value.avatarId || 'initials'} change={(team, avatarId) => change({ team, avatarId })} disabled={busy} />
        </>}
        {step === 1 && <NetworkStep allowed={value.lanAccess} change={lanAccess => change({ lanAccess })} desktop={desktop} />}
        {step === 2 && <PreferenceFields value={value} change={change} startupSupported={initial.startupSupported === true} disabled={busy} onError={setError} />}
      </div>
      {error && <p role="alert" className="ui-error">{error}</p>}
      <div className="setup-actions">{step > 0 ? <button type="button" className="ui-button" disabled={busy} onClick={() => void back()}>Back</button> : desktop && <button type="button" className="ui-button" disabled={busy} onClick={() => electronBridge.quitSetup?.()}>Not now</button>}<button type="submit" className="ui-button ui-primary" disabled={busy || !validName || (step > 0 && !value.lanAccess) || (step === 0 && accessMode === 'organization' && !organizationLicenseActive)}>{busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}{busy ? 'Please wait?' : step === 2 ? 'Start messaging' : 'Continue'}</button></div>
    </form>
  </section></main>;
}
