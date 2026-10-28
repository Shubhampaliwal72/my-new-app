import {useState} from 'react';
import {CalendarClock,ImageIcon} from 'lucide-react';
import ScheduledMessages from './ScheduledMessages';
import MediaGallery from './MediaGallery';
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
  & Pick<ReturnType<typeof useFileSharing>,'handleSendFile'|'fileUploadName'|'fileError'|'cancelFileUpload'>
  & Pick<ReturnType<typeof useMessageActions>, 'messageActionError'|'replyTo'|'handleReply'|'cancelReply'|'setIsClearChatModalOpen' | 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage' | 'sendErrorNotice' | 'setSendErrorNotice' | 'handleSendMessage'>
  & Pick<ReturnType<typeof useMessageWindow>, 'chatScrollRef' | 'hasOlderMessages' | 'setVisibleMessageCount' | 'totalMessagesCount' | 'visibleMessageCount' | 'dayGroups'|'focusedMessageId'|'clearMessageFocus'|'focusMessage'>
  & { isWindowHidden: boolean }
  & Pick<ReturnType<typeof usePeers>, 'peers'>
  & Pick<ReturnType<typeof usePeerProbe>, 'handleRunPeerDiagnostic'>;

export default function ConversationWorkspace({
  isLight,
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
  handleTextareaChange,
  changeInputText,handleSendFile,fileUploadName,fileError,cancelFileUpload
}: Props) {
  const [galleryOpen,setGalleryOpen]=useState(false),[scheduleOpen,setScheduleOpen]=useState(false);
  return (<main className="conversation-workspace flex-1 h-full flex flex-col overflow-hidden relative">
<FileDropZone key={selectedPeerId} disabled={!selectedPeerId||selectedPeerId==='self-station'} send={handleSendFile} cancel={cancelFileUpload} uploading={!!fileUploadName}>
    {/* Conversation header */}
    <ConversationHeader
      isLight={isLight}
      selectedPeer={selectedPeer}
      typingPeers={typingPeers}
      isLocallyTypingRef={isLocallyTypingRef}
      setIsClearChatModalOpen={setIsClearChatModalOpen}
      toggleFavorite={toggleFavorite}
      favoritePeerIds={favoritePeerIds}
    />

<div className="conversation-tools"><button type="button" className="ui-icon-button" aria-label="Schedule a message" data-tooltip-side="bottom" disabled={!selectedPeerId||selectedPeerId==='self-station'} onClick={()=>setScheduleOpen(true)}><CalendarClock size={17}/></button>{focusedMessageId&&<button className="ui-button" onClick={clearMessageFocus}>Return to latest messages</button>}<button type="button" className="ui-icon-button" aria-label="Shared images" data-tooltip-side="bottom" onClick={()=>setGalleryOpen(true)}><ImageIcon size={17}/></button></div>
    {/* Conversation history */}
    <MessageList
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

{messageActionError&&<p className="composer-file-error" role="alert">{messageActionError}</p>}
    {/* Chat Input Dock */}
    <MessageComposer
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
      handleTextareaChange={handleTextareaChange}
      changeInputText={changeInputText}
      handleSendFile={handleSendFile}
      fileUploadName={fileUploadName}
      fileError={fileError}
    />
  {scheduleOpen&&selectedPeerId&&<ScheduledMessages target={selectedPeerId} initialBody={inputText} onScheduled={body=>{if(inputText===body)changeInputText('')}} close={()=>setScheduleOpen(false)}/>}
  {galleryOpen&&<MediaGallery messages={(messages[selectedPeerId||'']||[]).filter(message=>!message.deletedAt)} close={()=>setGalleryOpen(false)}/>}
  </FileDropZone></main>);
}
