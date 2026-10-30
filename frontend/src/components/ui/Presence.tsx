/** Presence describes reachability, never message delivery or read state. */
export default function Presence({ online, self = false, indicator = true, dotOnly = false }: { online: boolean; self?: boolean;indicator?:boolean;dotOnly?:boolean }) {
  return <span className={'ui-presence ' + (online ? 'is-online' : '')}>
    {indicator&&<span className={'ui-status-dot '+(online?'is-online':'')} aria-hidden="true"/>}{dotOnly?<span className="sr-only">{online?'Online':'Offline'}</span>:self?'This device':online?'Online':'Offline'}
  </span>;
}
