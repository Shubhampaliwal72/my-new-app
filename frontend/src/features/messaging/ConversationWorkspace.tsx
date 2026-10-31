import {useNotify} from '../../components/ui/Notifications';
import {useEffect,useState} from 'react';
import ScheduledMessages from './ScheduledMessages';
import MediaGallery from './MediaGallery';
import ConnectionNotice from '../security/ConnectionNotice';
import { useDeviceConnections } from '../security/DeviceConnections';
import { connectionForPeer } from '../security/connections';
import type { usePeers } from '../contacts/usePeers';
import type { usePeerProbe } from '../diagnostics/usePeerProbe';
import type { usePreferences } from '../settings/usePreferences';
import FileDropZone from './FileDropZone';
import ConversationHeader from './ConversationHeader';
import MessageComposer from './MessageComposer';
import MessageList from './MessageList';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessageWindow } from './useMessageWindow';
import type { useMessagingEvents } from './useMessagingEvents';
import type {useFileSharing} from './useFileSharing';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'toggleFavorite' | 'favoritePeerIds'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer' | 'selectedPeerId' | 'messages'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'typingPeers' | 'isLocallyTypingRef' | 'textareaRef' | 'inputText' | 'handleTextareaChange'|'changeInputText'>
  & Pick<ReturnType<typeof useFileSharing>,'handleSendFile'|'fileUploadName'|'cancelFileUpload'>
  & Pick<ReturnType<typeof useMessageActions>, 'messageActionError'|'replyTo'|'handleReply'|'cancelReply'|'setIsClearChatModalOpen' | 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage' | 'sendErrorNotice' | 'setSendErrorNotice' | 'handleSendMessage'>
  & Pick<ReturnType<typeof useMessageWindow>, 'chatScrollRef' | 'hasOlderMessages' | 'setVisibleMessageCount' | 'totalMessagesCount' | 'visibleMessageCount' | 'dayGroups'|'focusedMessageId'|'clearMessageFocus'|'focusMessage'>
  & { isWindowHidden: boolean;onSearch:()=>void }
  & Pick<ReturnType<typeof usePeers>, 'peers'>
  & Pick<ReturnType<typeof usePeerProbe>, 'handleRunPeerDiagnostic'>;

export default function ConversationWorkspace({
  isLight,onSearch,
  selectedPeer,
  typingPeers,
  isLocallyTypingRef,
  setIsClearChatModalOpen,
  toggleFavorite,
  favoritePeerIds,
  chatScrollRef,
  hasOlderMessages,
  setVisibleMessageCount,
  totalMessagesCount,
  isWindowHidden,
  visibleMessageCount,
  dayGroups,focusedMessageId,clearMessageFocus,focusMessage,messageActionError,replyTo,handleReply,cancelReply,messages,
  handleCancelMessage,
  selectedPeerId,
  handleRetryMessage,
  handleDeleteMessage,
  sendErrorNotice,
  peers,
  handleRunPeerDiagnostic,
  setSendErrorNotice,
  handleSendMessage,
  textareaRef,
  inputText,
  changeInputText,handleSendFile,fileUploadName,cancelFileUpload
}: Props) {
  const notify=useNotify();
  const {status:connectionStatus}=useDeviceConnections();
  const connected=selectedPeer?.id==='self-station'||!!selectedPeer&&connectionForPeer(connectionStatus,selectedPeer).connected;
  useEffect(()=>{if(messageActionError)notify(messageActionError)},[messageActionError,notify]);
  const [galleryOpen,setGalleryOpen]=useState(false),[scheduleOpen,setScheduleOpen]=useState(false);
  return (<main className="conversation-workspace flex-1 h-full flex flex-col overflow-hidden relative">
<FileDropZone key={selectedPeerId} disabled={!connected||!selectedPeerId||selectedPeerId==='self-station'} send={handleSendFile} cancel={cancelFileUpload} uploading={!!fileUploadName}>
    {/* Conversation header */}
    <ConversationHeader onSearch={onSearch} onSchedule={()=>setScheduleOpen(true)} onGallery={()=>setGalleryOpen(true)}
      isLight={isLight}
      selectedPeer={selectedPeer}
      typingPeers={typingPeers}
      isLocallyTypingRef={isLocallyTypingRef}
      setIsClearChatModalOpen={setIsClearChatModalOpen}
      toggleFavorite={toggleFavorite}
      favoritePeerIds={favoritePeerIds}
    />

    {/* Conversation history */}
    <MessageList historyNavigation={focusedMessageId?<button className="ui-button" onClick={clearMessageFocus}>Return to latest messages</button>:undefined}
      conversationMessages={messages[selectedPeerId||'']||[]} onReply={handleReply} onJump={id=>focusMessage(selectedPeerId||'',id)}
      chatScrollRef={chatScrollRef}
      hasOlderMessages={hasOlderMessages}
      setVisibleMessageCount={setVisibleMessageCount}
      totalMessagesCount={totalMessagesCount}
      isWindowHidden={isWindowHidden}
      isLight={isLight}
      visibleMessageCount={visibleMessageCount}
      dayGroups={dayGroups}
      handleCancelMessage={handleCancelMessage}
      selectedPeerId={selectedPeerId}
      handleRetryMessage={handleRetryMessage}
      handleDeleteMessage={handleDeleteMessage}
    />


    {/* Chat Input Dock */}
    {connected?<MessageComposer
      replyTo={replyTo} cancelReply={cancelReply}
      isLight={isLight}
      sendErrorNotice={sendErrorNotice}
      selectedPeer={selectedPeer}
      peers={peers}
      handleRunPeerDiagnostic={handleRunPeerDiagnostic}
      setSendErrorNotice={setSendErrorNotice}
      handleSendMessage={handleSendMessage}
      textareaRef={textareaRef}
      inputText={inputText}
      changeInputText={changeInputText}
    />:selectedPeer&&<ConnectionNotice peer={selectedPeer}/>}
  {scheduleOpen&&selectedPeerId&&<ScheduledMessages target={selectedPeerId} initialBody={inputText} onScheduled={body=>{if(inputText===body)changeInputText('')}} close={()=>setScheduleOpen(false)}/>}
  {galleryOpen&&<MediaGallery messages={(messages[selectedPeerId||'']||[]).filter(message=>!message.deletedAt)} close={()=>setGalleryOpen(false)}/>}
  </FileDropZone></main>);
}
