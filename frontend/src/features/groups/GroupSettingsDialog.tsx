import {useEffect,useState} from 'react';
import {Crown,RefreshCw,UserPlus,UserMinus,LogOut,Trash2} from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import Presence from '../../components/ui/Presence';
import {getInitials} from '../../components/IdentityCard';
import type {Peer} from '../../types/messenger';
import {errorMessage} from '../../types/guards';
import {peerForKey} from '../contacts/peerIdentity';
import {groupsApi} from './api';
import {groupState,groupStateLabel,type Group,type GroupChange} from './types';
import GroupMemberPicker from './GroupMemberPicker';
import GroupSecurityDetails from '../security/GroupSecurityDetails';
import {openDeviceSecurity} from '../security/api';

type Confirmation={title:string;description:string;label:string;change:GroupChange};
type Props={group:Group;peers:Peer[];close:()=>void;reload:()=>Promise<void>;manage:(id:string,change:GroupChange)=>Promise<void>};

export default function GroupSettingsDialog({group,peers,close,reload,manage}:Props){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [name,setName]=useState(group.name),[adding,setAdding]=useState(false),[selected,setSelected]=useState<string[]>([]);
 const [confirmation,setConfirmation]=useState<Confirmation|null>(null);
 useEffect(()=>setName(group.name),[group.name]);
 const state=groupState(group),owner=group.selfId===group.ownerId;
 const canManage=owner&&state==='active'&&group.securityVersion===1,revision=group.revision||0;
 const candidates=peers.filter(peer=>!group.members.some(member=>member.id===peer.id||!!member.deviceId&&member.deviceId===peer.deviceId));
 const sync=Object.values(group.updates||{}),pending=sync.filter(status=>status==='SENDING'||status==='SENT').length,failed=sync.filter(status=>status==='FAILED').length;

 const execute=async(change:GroupChange)=>{
  setBusy(true);setError('');
  try{await manage(group.id,change);setConfirmation(null);setAdding(false);setSelected([]);if(change.action==='delete')close();}
  catch(failure){setError(errorMessage(failure,'The group change could not be saved.'));}
  finally{setBusy(false);}
 };
 const retryInvites=async()=>{setBusy(true);setError('');try{await groupsApi.retryInvitations(group.id);await reload();}catch(failure){setError(errorMessage(failure));}finally{setBusy(false);}};
 const confirm=(action:'leave'|'close'|'delete')=>{
  const copy=action==='close'
   ?{title:'Close group for everyone?',description:'No one can send new messages after their device receives this change. Offline devices are updated when reachable. Everyone keeps their existing history until they delete it locally.',label:'Close for everyone'}
   :action==='delete'
   ?{title:'Delete this group from your PC?',description:'This removes the group and its local message history from this PC. Other people’s history and files you saved elsewhere are not deleted.',label:'Delete for me'}
   :{title:group.pendingApproval?'Decline this invitation?':'Leave this group?',description:'You will stop sending and receiving group messages on this PC. The owner is notified when reachable. Your history stays until you delete it; rejoining requires a new invitation.',label:group.pendingApproval?'Decline invitation':'Leave group'};
  setError('');setConfirmation({...copy,change:{action,revision}});
 };
 const confirmTransfer=(member:Group['members'][number])=>{
  setError('');
  setConfirmation({title:`Transfer ownership to ${member.displayName}?`,description:'They must accept from their own paired device. This changes who can authorize group membership. Every member needs a compatible Lymora version; older versions reject the signed transfer and keep their last verified group state. The transfer remains pending until the successor accepts and the update is delivered.',label:'Send ownership offer',change:{action:'transfer',revision,successorId:member.id}});
 };

 return <Dialog className="group-settings-dialog" title={confirmation?.title||'Group settings'} description={confirmation?group.name:`${group.name} · ${group.members.length} member${group.members.length===1?'':'s'}`} onClose={close} busy={busy}
  footer={confirmation?<><button className="ui-button" disabled={busy} onClick={()=>{setConfirmation(null);setError('')}}>Cancel</button><button className="ui-button ui-danger" disabled={busy} onClick={()=>void execute(confirmation.change)}>{busy?'Saving…':confirmation.label}</button></>:<button className="ui-button" disabled={busy} onClick={close}>Done</button>}>
  {confirmation?<p>{confirmation.description}</p>:<>
   {state!=='active'&&<p className="group-state-notice" role="status">{groupStateLabel(group)}. {state==='invited'?'Review everyone before accepting.':state==='expired'?'Ask the owner to resend the invitation. Your existing history is still available.':'Your existing history is available here. New messages are disabled.'}{state==='invited'&&group.invitationExpiresAt?` Expires ${new Date(group.invitationExpiresAt).toLocaleDateString()}.`:''}</p>}
   {group.pendingTransfer?.successorId===group.selfId&&<div className="group-sync-status" role="status"><p>{group.transferAcceptancePending?'Your signed acceptance is queued. Ownership changes only after the current owner publishes the update.':'The current owner invited you to take ownership of this group. Accepting makes your paired device responsible for future membership changes.'}</p>{!group.transferAcceptancePending&&<div className="ui-actions"><button className="ui-button ui-primary" disabled={busy||state!=='active'} onClick={()=>void execute({action:'accept-transfer',revision})}>Accept ownership</button><button className="ui-button" disabled={busy||state!=='active'} onClick={()=>void execute({action:'decline-transfer',revision})}>Decline</button></div>}</div>}
   {canManage&&<section className="group-settings-section"><h3>Group details</h3><form onSubmit={event=>{event.preventDefault();void execute({action:'rename',revision,name:name.trim()})}}><label className="ui-field">Group name<div className="ui-input-action"><input value={name} maxLength={80} disabled={busy||!!group.pendingTransfer} onChange={event=>setName(event.target.value)}/><button className="ui-button" type="submit" disabled={busy||!!group.pendingTransfer||!name.trim()||name.trim()===group.name}>Save</button></div></label></form></section>}
   <section className="group-settings-section"><div className="group-section-heading"><h3>Members</h3>{canManage&&group.members.length<32&&<button className="ui-button" disabled={busy||!!group.pendingTransfer} onClick={()=>setAdding(value=>!value)}><UserPlus size={15}/>Add members</button>}</div>
    {adding&&<div className="group-add-members"><GroupMemberPicker peers={candidates} selected={selected} change={setSelected} limit={32-group.members.length} disabled={busy}/><div className="ui-actions"><button className="ui-button" disabled={busy} onClick={()=>{setAdding(false);setSelected([])}}>Cancel</button><button className="ui-button ui-primary" disabled={busy||!selected.length} onClick={()=>void execute({action:'add',revision,members:selected})}>Send invitations</button></div><p className="ui-muted">New members choose whether to accept. Earlier messages are not shared with them.</p></div>}
    <div className="group-member-list">{group.members.map(member=>{
     const self=member.id===group.selfId,peer=peerForKey(peers,member.id)||peers.find(peer=>!!member.deviceId&&member.deviceId===peer.deviceId);
     const displayName=peer?.displayName||member.displayName,invitation=group.invitations[member.id];
     return <div className="group-member-row" key={member.id}><span className="ui-avatar" aria-hidden="true">{getInitials(displayName)}</span><div><strong>{displayName}{self?' (You)':''}</strong><Presence online={self||peer?.status==='ONLINE'} self={self}/>{!self&&invitation&&<small className={invitation==='FAILED'?'text-error':'text-muted'}>{invitation==='DELIVERED'?'Invitation delivered':invitation==='FAILED'?'Invitation not delivered':'Sending invitation…'}</small>}</div>{member.id===group.ownerId?<span className="group-creator"><Crown size={13}/>Owner</span>:canManage?<div className="group-member-actions"><button className="ui-icon-button" disabled={busy||!!group.pendingTransfer||!member.deviceId} aria-label={`Transfer ownership to ${displayName}`} data-tooltip="Transfer ownership" onClick={()=>confirmTransfer(member)}><Crown size={15}/></button><button className="ui-icon-button text-error" disabled={busy||!!group.pendingTransfer} aria-label={`Remove ${displayName} from group`} data-tooltip="Remove member" onClick={()=>{setError('');setConfirmation({title:`Remove ${displayName}?`,description:'This device will no longer be a member. The change reaches offline devices when they reconnect. Existing local history is kept.',label:'Remove member',change:{action:'remove',revision,memberId:member.id}})}}><UserMinus size={17}/></button></div>:null}</div>;
    })}</div>
   </section>
   <GroupSecurityDetails group={group} review={target=>{close();openDeviceSecurity(target)}}/>
   {owner&&group.pendingTransfer?.previousOwnerId===group.selfId&&<div className="group-sync-status" role="status"><p>Ownership offer sent. Transfer is not complete until the selected member accepts and the signed update reaches your device.</p><button className="ui-button" disabled={busy} onClick={()=>void execute({action:'cancel-transfer',revision})}>Cancel offer</button></div>}
   {(pending>0||failed>0)&&<div className="group-sync-status" role="status"><p>{pending>0?`Changes waiting for ${pending} device${pending===1?'':'s'}. They will sync when reachable.`:`Updates could not reach ${failed} device${failed===1?'':'s'}.`}</p>{failed>0&&<button className="ui-button" disabled={busy} onClick={()=>void execute({action:'retry',revision})}><RefreshCw size={14}/>Retry group changes</button>}</div>}
   {canManage&&group.members.some(member=>member.id!==group.selfId)&&<div className="group-sync-status"><p>Resend the current signed invitation to group members who have not joined yet.</p><button className="ui-button" disabled={busy} onClick={()=>void retryInvites()}><RefreshCw size={15}/>Resend invitations</button></div>}
   <section className="group-settings-section group-danger-zone"><h3>Group controls</h3>{canManage?<><p className="ui-muted">As owner, you manage members and can close this group for everyone. Histories remain on each PC.</p><button className="ui-button ui-danger" disabled={busy||!!group.pendingTransfer} onClick={()=>confirm('close')}><Trash2 size={15}/>Close group for everyone</button></>:!owner&&(state==='active'||state==='invited'||state==='expired')?<button className="ui-button ui-danger" disabled={busy} onClick={()=>confirm('leave')}><LogOut size={15}/>{group.pendingApproval?'Decline invitation':'Leave group'}</button>:null}
   {state!=='active'&&state!=='invited'&&state!=='expired'&&<button className="ui-button ui-danger" disabled={busy} onClick={()=>confirm('delete')}><Trash2 size={15}/>Delete for me</button>}
    {owner&&!canManage&&state==='active'&&<p className="ui-muted">Enable encrypted messaging for this older group before changing its members.</p>}
   </section>
  </>}
  {error&&<p role="alert" className="ui-error">{error}</p>}
 </Dialog>;
}
