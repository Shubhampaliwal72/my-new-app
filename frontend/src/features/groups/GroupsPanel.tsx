import { useState } from 'react';
import { Plus, Search, UsersRound } from 'lucide-react';
import type { Peer } from '../../types/messenger';
import type { useGroups } from './useGroups';
import CreateGroupDialog from './CreateGroupDialog';
import GroupSettingsDialog from './GroupSettingsDialog';
import GroupWorkspace from './GroupWorkspace';

export default function GroupsPanel({ model, peers, searchFocus, isLight, onSearch }: { onSearch:()=>void;isLight:boolean; searchFocus?:{id:string;message:string;nonce:number}|null; model: ReturnType<typeof useGroups>; peers: Peer[] }) {
  const [creating, setCreating] = useState(false), [showMembers, setShowMembers] = useState(false), [query, setQuery] = useState('');
  const list = model.groups.filter(group => group.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return <><aside className="ui-sidebar" aria-label="Groups"><div className="ui-sidebar-heading"><div><h2>Groups</h2><p>Conversations with your people</p></div><button className="ui-icon-button" aria-label="Create group" data-tooltip-side="top" onClick={() => setCreating(true)}><Plus size={20} /></button></div><div className="ui-search"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search groups" aria-label="Search groups" /></div><div className="ui-peer-list">{list.map(group => <button key={group.id} className="ui-peer-row group-list-item" data-selected={group.id === model.selectedId} aria-label={`Open group ${group.name}`} aria-pressed={group.id === model.selectedId} onClick={() => { model.setSelectedId(group.id); setShowMembers(false); }}><span className="ui-avatar"><UsersRound size={19} /></span><span className="ui-peer-copy"><span className="ui-peer-title"><strong>{group.name}</strong>{group.unread > 0 && <span className="ui-count">{group.unread}</span>}</span><span className="group-list-subtitle">{group.members.length} members</span></span></button>)}{!list.length && <div className="ui-empty-list"><p>{query ? 'No matching groups.' : 'Create your first shared LAN group.'}</p></div>}</div>{model.error && <p className="group-load-error" role="alert">{model.error}<button onClick={() => void model.reload()}>Try again</button></p>}</aside>
    {model.selectedGroup ? <GroupWorkspace onSearch={onSearch} isLight={isLight} reload={()=>void model.reload()} key={model.selectedGroup.id} focusNonce={searchFocus?.id===model.selectedGroup.id?searchFocus.nonce:undefined} focusedMessageId={searchFocus?.id===model.selectedGroup.id?searchFocus.message:undefined} group={model.selectedGroup} messages={model.messages} send={model.send} members={() => setShowMembers(true)} /> : <main className="ui-welcome"><div className="ui-welcome-icon"><UsersRound size={32} /></div><h1>Bring everyone together.</h1><p>Create a group with devices on your local network, or choose an existing group.</p><button className="ui-button ui-primary" onClick={() => setCreating(true)}><Plus size={16} />Create group</button></main>}
    {creating && <CreateGroupDialog peers={peers} create={model.create} close={() => setCreating(false)} />}
    {showMembers && model.selectedGroup && <GroupSettingsDialog group={model.selectedGroup} peers={peers} reload={model.reload} manage={model.manage} close={() => setShowMembers(false)} />}
  </>;
}
