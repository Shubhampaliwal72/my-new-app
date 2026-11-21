import {useNotify} from '../../components/ui/Notifications';
import { useCallback, useEffect, useRef, useState } from 'react';
import { messengerSocket } from '../../services/stomp';
import { errorMessage, isRecord, readLocalEdit } from '../../types/guards';
import {latestLocalEdit} from '../messaging/localMessages';
import type { ActiveTab } from '../../types/messenger';
import { groupsApi } from './api';
import { groupState,mergeGroupMessage, type Group, type GroupMessage,type GroupChange } from './types';

export function useGroups(activeTab: ActiveTab, setActiveTab: (tab: ActiveTab) => void) {
  const notify=useNotify();
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [histories, setHistories] = useState<Record<string, GroupMessage[]>>({});
  const [error, setError] = useState('');
  const mounted = useRef(false), running = useRef(false), again = useRef(false);
  const latest = useRef({ selectedId, activeTab }); latest.current = { selectedId, activeTab };
  const reload = useCallback(async () => {
    if (running.current) { again.current = true; return; }
    running.current = true;
    try {
      do {
        again.current = false;
        const list = await groupsApi.list();
        if (!mounted.current) return;
        setGroups(list);
        const { selectedId, activeTab } = latest.current;
        if (selectedId && list.some(group => group.id === selectedId)) {
          const history = await groupsApi.history(selectedId);
          if (!mounted.current) return;
          setHistories(previous => ({ ...previous, [selectedId]: history.reduce(mergeGroupMessage, previous[selectedId] || []) }));
          if (activeTab === 'groups' && document.visibilityState === 'visible' && document.hasFocus() && history.some(message => !message.outgoing && !message.read)) {
            await groupsApi.read(selectedId);
          }
        }
        setError('');
      } while (again.current && mounted.current);
    } catch (failure) { if (mounted.current) setError(errorMessage(failure, 'Groups could not be refreshed')); }
    finally { running.current = false; }
  }, []);
  const routeGroup = useCallback((key: string) => {
    if (!/^group:[a-f0-9]{32}$/.test(key)) return false;
    setSelectedId(key.slice(6)); setActiveTab('groups'); return true;
  }, [setActiveTab]);
  useEffect(() => {
    mounted.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => void reload(), 120); };
    const localChanged=(event:Event)=>{
      const detail=(event as CustomEvent<unknown>).detail;
      if(!isRecord(detail)||typeof detail.target!=='string'||!detail.target.startsWith('group:')||typeof detail.id!=='string')return;
      const group=detail.target.slice(6),id=detail.id,edit=readLocalEdit(detail.localEdit),deletedAt=typeof detail.deletedAt==='number'?detail.deletedAt:undefined;
      setHistories(previous=>({...previous,[group]:(previous[group]||[]).map(message=>message.id!==id?message:deletedAt?{...message,deletedAt,body:'',fileAttachment:undefined}:{...message,localEdit:latestLocalEdit(message.localEdit,edit)})}));
      refresh();
    };
    const unsubscribe = messengerSocket.on('groups', refresh);
    const unsubscribeEdits=messengerSocket.on('messages_edited',refresh);
    window.addEventListener('focus', refresh); window.addEventListener('lan_socket_reconnected', refresh);
    window.addEventListener('lan_local_history_changed',localChanged);
    const periodic = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 5000);
    void reload();
    return () => { mounted.current = false; clearTimeout(timer); clearInterval(periodic); unsubscribe();unsubscribeEdits(); window.removeEventListener('focus', refresh); window.removeEventListener('lan_socket_reconnected', refresh);window.removeEventListener('lan_local_history_changed',localChanged); };
  }, [reload, routeGroup]);
  useEffect(() => { void reload(); }, [selectedId, activeTab, reload]);
  const create = async (name: string, members: string[]) => {
    const group = await groupsApi.create(name, members);
    setGroups(previous => [...previous.filter(old => old.id !== group.id), group]); setSelectedId(group.id); void reload();
  };
  const manage=async(id:string,change:GroupChange)=>{
    const updated=await groupsApi.manage(id,change);
    if(!mounted.current)return;
    if(change.action==='delete'){
      setGroups(previous=>previous.filter(group=>group.id!==id));setSelectedId(previous=>previous===id?null:previous);
      setHistories(previous=>{const next={...previous};delete next[id];return next});
    }else setGroups(previous=>previous.map(group=>group.id===id?updated:group));
    await reload();
  };
  const send = async (body: string, original?: GroupMessage,replyToMessageId?:string,kind?:'announcement') => {
    const group = groups.find(group => group.id === selectedId);
    if (!group || groupState(group)!=='active' || !body.trim() || body.length > 20000) return;
    const id = original?.id || crypto.randomUUID();
    const messageKind=original?.kind||kind;
    const optimistic: GroupMessage = original ? { ...original, status: 'SENDING', errorMessage: undefined } : { kind:messageKind,id,replyToMessageId, groupId: group.id, senderId: group.selfId, senderName: 'You', body, timestamp: Date.now(), outgoing: true, read: true, status: 'SENDING', deliveries: Object.fromEntries(group.members.filter(member => member.id !== group.selfId).map(member => [member.id, 'SENDING'])) };
    setHistories(previous => ({ ...previous, [group.id]: mergeGroupMessage(previous[group.id] || [], optimistic) }));
    try {
      const message = await groupsApi.send(group.id, id, body,original?.replyToMessageId||replyToMessageId,messageKind);
      if (mounted.current) setHistories(previous => ({ ...previous, [group.id]: mergeGroupMessage(previous[group.id] || [], message) }));
      void reload();
    } catch (failure) {
      if (mounted.current) notify(errorMessage(failure,'Group message could not be sent.'));
      if (mounted.current) setHistories(previous => ({ ...previous, [group.id]: mergeGroupMessage(previous[group.id] || [], { ...optimistic, status: 'FAILED', errorMessage: errorMessage(failure) }) }));
    }
  };
  return { groups, selectedId, setSelectedId, selectedGroup: groups.find(group => group.id === selectedId) || null, messages: selectedId ? histories[selectedId] || [] : [], unread: groups.reduce((n, group) => n + group.unread, 0), error, reload, create,manage, send, routeGroup };
}
