import {useEffect} from 'react';
import ComposerInput from './ComposerInput';
import {messageText} from './localMessages';
import {useNotify} from '../../components/ui/Notifications';
import {electronBridge} from '../../integrations/electron/bridge';
import type {usePeers} from '../contacts/usePeers';
import type {usePeerProbe} from '../diagnostics/usePeerProbe';
import type {usePreferences} from '../settings/usePreferences';
import type {useConversations} from './useConversations';
import type {useMessageActions} from './useMessageActions';
import type {useMessagingEvents} from './useMessagingEvents';

type Props=Pick<ReturnType<typeof usePreferences>,'isLight'>
 & Pick<ReturnType<typeof useMessageActions>,'sendErrorNotice'|'setSendErrorNotice'|'handleSendMessage'|'replyTo'|'cancelReply'>
 & Pick<ReturnType<typeof useConversations>,'selectedPeer'>
 & Pick<ReturnType<typeof usePeers>,'peers'>
 & Pick<ReturnType<typeof usePeerProbe>,'handleRunPeerDiagnostic'>
 & Pick<ReturnType<typeof useMessagingEvents>,'textareaRef'|'inputText'|'changeInputText'>;

export default function MessageComposer({isLight,replyTo,cancelReply,sendErrorNotice,selectedPeer,peers,handleRunPeerDiagnostic,setSendErrorNotice,handleSendMessage,textareaRef,inputText,changeInputText}:Props){
 const notify=useNotify();
 useEffect(()=>{
  if(!sendErrorNotice||sendErrorNotice.peerId!==selectedPeer?.id)return;
  const peer=peers.find(peer=>peer.id===sendErrorNotice.peerId)||selectedPeer;
  const actions=[{label:'Diagnose link',run:()=>void handleRunPeerDiagnostic(peer)}];
  if(electronBridge.fixFirewallElevation)actions.push({label:'Fix local firewall',run:()=>{void electronBridge.fixFirewallElevation!().then(()=>notify('Firewall setup launched. Approve the Windows prompt to allow local network messaging.','info')).catch(()=>notify('Firewall setup could not be launched. Use Network settings for help.'))}});
  notify(sendErrorNotice.message,'error',actions);setSendErrorNotice(null);
 },[sendErrorNotice,selectedPeer,peers,handleRunPeerDiagnostic,setSendErrorNotice,notify]);
 if(!selectedPeer)return null;
 return <footer className="conversation-composer"><ComposerInput isLight={isLight} value={inputText} change={changeInputText} submit={handleSendMessage} inputRef={textareaRef} reply={replyTo?{name:replyTo.outgoing?'You':replyTo.from,body:replyTo.fileAttachment?.name||messageText(replyTo)}:undefined} cancelReply={cancelReply}/></footer>;
}
