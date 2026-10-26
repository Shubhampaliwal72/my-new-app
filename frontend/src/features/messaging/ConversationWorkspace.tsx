import type { usePeers } from '../contacts/usePeers';
import type { usePeerProbe } from '../diagnostics/usePeerProbe';
import type { usePreferences } from '../settings/usePreferences';
import ConversationHeader from './ConversationHeader';
import MessageComposer from './MessageComposer';
import MessageList from './MessageList';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessageWindow } from './useMessageWindow';
import type { useMessagingEvents } from './useMessagingEvents';
import type {useFileSharing} from './useFileSharing';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'toggleFavorite' | 'favoritePeerIds'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer' | 'selectedPeerId'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'typingPeers' | 'isLocallyTypingRef' | 'textareaRef' | 'inputText' | 'handleTextareaChange'|'changeInputText'>
  & Pick<ReturnType<typeof useFileSharing>,'handleSendFile'|'fileUploadName'|'fileError'>
  & Pick<ReturnType<typeof useMessageActions>, 'setIsClearChatModalOpen' | 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage' | 'sendErrorNotice' | 'setSendErrorNotice' | 'handleSendMessage'>
  & Pick<ReturnType<typeof useMessageWindow>, 'chatScrollRef' | 'hasOlderMessages' | 'setVisibleMessageCount' | 'totalMessagesCount' | 'visibleMessageCount' | 'dayGroups'>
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
  dayGroups,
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
  changeInputText,handleSendFile,fileUploadName,fileError
}: Props) {
  return (<main className="conversation-workspace flex-1 h-full flex flex-col overflow-hidden relative">
    {/* Glass Chat Peer Header */}
    <ConversationHeader
      isLight={isLight}
      selectedPeer={selectedPeer}
      typingPeers={typingPeers}
      isLocallyTypingRef={isLocallyTypingRef}
      setIsClearChatModalOpen={setIsClearChatModalOpen}
      toggleFavorite={toggleFavorite}
      favoritePeerIds={favoritePeerIds}
    />

    {/* Chat Stream with Frosted Glass Canvas */}
    <MessageList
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
    <MessageComposer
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
  </main>);
}
