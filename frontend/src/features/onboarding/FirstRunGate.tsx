import { useEffect, useState, type ReactNode } from 'react';
import Brand from '../../components/Brand';
import { errorMessage } from '../../types/guards';
import { setupStatus, type SetupStatus } from './preferences';
import WelcomeSetup from './WelcomeSetup';

export default function FirstRunGate({children}:{children:ReactNode}) {
  const [state,setState]=useState<SetupStatus|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  useEffect(()=>{let active=true;setError('');void setupStatus().then(value=>{if(active)setState(value)}).catch(failure=>{if(active)setError(errorMessage(failure,'Could not read setup preferences.'))});return()=>{active=false}},[attempt]);
  if (state?.completed&&state.lanAccess) return children;
  if (state) return <WelcomeSetup initial={state} completed={setState}/>;
  return <main className="setup-screen"><div className="setup-card setup-loading"><Brand variant="mark"/><p role={error?'alert':'status'}>{error||'Opening Lymora…'}</p>{error&&<button className="ui-button" onClick={()=>setAttempt(n=>n+1)}>Try again</button>}</div></main>;
}
