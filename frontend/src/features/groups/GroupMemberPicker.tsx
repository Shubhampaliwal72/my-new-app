import Presence from '../../components/ui/Presence';
import type {Peer} from '../../types/messenger';

export default function GroupMemberPicker({peers,selected,change,limit=31,disabled=false}:{peers:Peer[];selected:string[];change:(ids:string[])=>void;limit?:number;disabled?:boolean}) {
 return <fieldset className="group-member-picker" disabled={disabled}><legend>Members <span className="ui-muted">({selected.length} selected · up to {limit})</span></legend>
  {!peers.length&&<p className="ui-muted">No other known devices are available.</p>}
  {peers.map(peer=><label key={peer.id} className="group-pick-member"><input type="checkbox" checked={selected.includes(peer.id)} disabled={!selected.includes(peer.id)&&selected.length>=limit} onChange={event=>change(event.target.checked?[...selected,peer.id]:selected.filter(id=>id!==peer.id))}/><span><strong>{peer.displayName}</strong><Presence online={peer.status==='ONLINE'}/></span></label>)}
 </fieldset>;
}
