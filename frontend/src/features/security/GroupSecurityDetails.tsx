import {useDeviceSecurity} from './DeviceSecurityProvider';
import {deviceSecuritySummary} from './securitySummary';
import {groupState, type Group} from '../groups/types';

export default function GroupSecurityDetails({group,review}:{group:Group;review:(target:string)=>void}) {
  const model = useDeviceSecurity();
  const signed = group.securityVersion === 1;
  return <section className="group-settings-section group-security-details" aria-label="Group security details">
    <h3>Security</h3>
    <p>{signed ? `Creator-signed membership · revision ${group.revision || 0}` : 'Older group · signed membership is not enabled'}</p>
    <p className="ui-muted">{groupState(group)==='invited' ? 'An invitation is not membership approval. Review the members before accepting. ' : ''}Membership approval, device pairing and message delivery are separate checks. Each recipient uses its own authenticated TLS connection. This is not MLS group encryption, and local history is not encrypted on disk.</p>
    <ul className="group-security-members">{group.members.map(member => {
      const self = member.id === group.selfId;
      const summary = self ? null : member.deviceId && signed ? deviceSecuritySummary(model,member.id,Date.now(),member.deviceId) : null;
      const target = model?.status?.contacts.some(contact=>contact.deviceId===member.deviceId) ? member.deviceId! : member.id;
      return <li key={member.id}><span><strong>{member.displayName}{self?' (You)':''}{member.id===group.ownerId?' · Creator':''}</strong><small>{self ? 'Your local device' : summary?.label || 'Member identity unavailable'}</small></span>
        {!self && <button type="button" className="ui-button" onClick={()=>review(target)} aria-label={`Review device security for ${member.displayName}`}>Review device</button>}
      </li>;
    })}</ul>
    <p className="ui-muted">Saved pairing does not confirm a live connection or delivery. Offline devices learn membership changes when reachable; already received content cannot be recalled.</p>
  </section>;
}
