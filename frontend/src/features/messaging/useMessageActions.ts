import {backendAddress} from '../../services/backendFetch';
import React, { useCallback, useEffect, useRef, useState } from "react";
import { messengerApi } from "../../services/api";
import { startUIEvent } from "../../services/diagnostics";
import { errorMessage as describeError } from '../../types/guards';
import type { Message, Peer } from "../../types/messenger";
import { canTransitionStatus } from "../../types/messenger";
import type { usePeers } from '../contacts/usePeers';
import { clearConversation } from './messages';
import { submitMessage } from './submitMessage';
import {connectionIssue,responseErrorCode} from '../security/connectionIssue';
import type { useConversations } from './useConversations';
import type { useMessagingEvents } from './useMessagingEvents';

type Options = Pick<ReturnType<typeof useConversations>, 'setMessages' | 'selectedPeerId' | 'messages'>
  & Pick<ReturnType<typeof usePeers>, 'setPeers'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'inputText' | 'setInputText' | 'textareaRef' | 'stopTyping'>;

export function useMessageActions({ setMessages, setPeers, selectedPeerId,messages, inputText, setInputText, textareaRef, stopTyping }: Options) {
  const [replyTo,setReplyTo]=useState<Message|null>(null);
  useEffect(()=>setReplyTo(null),[selectedPeerId]);
  const handleReply=(message:Message)=>{setReplyTo(message);textareaRef.current?.focus()};
  const activeSendAbortsRef = useRef<Record<string, AbortController>>({});
  useEffect(() => () => {
    Object.values(activeSendAbortsRef.current).forEach(controller => controller.abort());
    activeSendAbortsRef.current = {};
  }, []);

  const [isClearChatModalOpen, setIsClearChatModalOpen] = useState(false);


  const [sendErrorNotice, setSendErrorNotice] = useState<{
    peerId: string;
    message: string;
    targetPeer?: Peer;
    rawError?: string;
  } | null>(null);

  const latestMessages=useRef(messages);latestMessages.current=messages;
  const [messageActionError,setMessageActionError]=useState('');
  const handleCancelMessage = useCallback((peerId: string, messageId: string) => {
    const original=latestMessages.current[peerId]?.find(message=>message.id===messageId);setMessageActionError('');
    if (activeSendAbortsRef.current[messageId]) {
      activeSendAbortsRef.current[messageId].abort('Cancelled by user');
      delete activeSendAbortsRef.current[messageId];
    }
    setMessages((prev) => {
      const list = prev[peerId] || [];
      return {
        ...prev,
        [peerId]: list.map(message=>message.id===messageId?{...message,body:'',fileAttachment:undefined,deletedAt:Date.now()}:message),
      };
    });
    if(peerId!=='self-station')void fetch(backendAddress('/api/local-messages'),{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({peerId,messageId}),signal:AbortSignal.timeout(5000)}).then(response=>{if(!response.ok)throw new Error('Local deletion failed')}).catch(()=>{setMessageActionError('This message could not be removed from history. Please retry.');if(original)setMessages(previous=>({...previous,[peerId]:(previous[peerId]||[]).map(message=>message.id===messageId?{...original,status:canTransitionStatus(original.status,message.status)?message.status:original.status}:message)}))});
  }, []);

  // Cancel and delete both remove the local bubble and cancel its pending UI request.
  const handleDeleteMessage = handleCancelMessage;

  const updateMessageStatus = useCallback((
    peerId: string,
    messageId: string,
    nextStatus: Message['status'],
    errorMessage?: string,
    errorCode?: string
  ) => {
    setMessages((prev) => {
      const list = prev[peerId] || [];
      const idx = list.findIndex((m) => m.id === messageId);
      if (idx === -1) return prev;

      const currentMsg = list[idx];
      if (!canTransitionStatus(currentMsg.status, nextStatus)) {
        return prev;
      }

      const updated = [...list];
      updated[idx] = {
        ...currentMsg,
        status: nextStatus,
        errorMessage: nextStatus === 'FAILED' ? (errorMessage || currentMsg.errorMessage || 'Failed to deliver') : undefined,
        errorCode:nextStatus==='FAILED'?errorCode||currentMsg.errorCode:undefined,
      };

      return {
        ...prev,
        [peerId]: updated,
      };
    });
  }, []);

  const dispatchSendMessage = useCallback(async (
    targetId: string,
    messageId: string,
    text: string,
    replyToMessageId?: string
  ) => {
    const abortController = new AbortController();
    activeSendAbortsRef.current[messageId] = abortController;

    try {
      const response = await messengerApi.sendMessage(
        {
          id: messageId,
          targetPeerId: targetId,
          body: text,
          type: 'text',
          replyToMessageId,
        },
        abortController.signal,
        4500
      );

      const status = response?.status || 'SENDING';
      const failed = status === 'FAILED';
      const failReason = response?.errorMessage || `Delivery failed: Target peer at ${targetId} is unreachable.`;

      if (failed&&!connectionIssue(response)) {
        // When sending to an unreachable machine, immediately mark peer as OFFLINE
        setPeers((prev) =>
          prev.map((p) =>
            p.id === targetId || p.ipAddress === targetId.split(':')[0]
              ? { ...p, status: 'OFFLINE' }
              : p
          )
        );
      }

      updateMessageStatus(
        targetId,
        messageId,
        status,
        failed ? failReason : undefined,
        failed ? response.errorCode : undefined
      );
    } catch (err: unknown) {
      if (abortController.signal.aborted) {
        // Message was cancelled by user
        return;
      }
      const detailedError = describeError(err, 'Network delivery timed out');
      // A saved-key mismatch does not mean that the discovered device is offline.
      if(!connectionIssue({errorCode:responseErrorCode(err),errorMessage:detailedError})){
        setPeers((prev) =>
          prev.map((p) =>
            p.id === targetId || p.ipAddress === targetId.split(':')[0]
              ? { ...p, status: 'OFFLINE' }
              : p
          )
        );
      }
      updateMessageStatus(targetId, messageId, 'FAILED', `Delivery Failed: ${detailedError}`,responseErrorCode(err));
    } finally {
      delete activeSendAbortsRef.current[messageId];
    }
  }, [updateMessageStatus, setPeers]);

  const handleRetryMessage = useCallback((peerId: string, msg: Message) => {
    // Transition back to SENDING with the SAME ID on manual user click only (NO auto-retry)
    setMessages((prev) => {
      const list = prev[peerId] || [];
      return {
        ...prev,
        [peerId]: list.map((m) =>
          m.id === msg.id ? { ...m, status: 'SENDING', errorMessage: undefined, errorCode:undefined } : m
        ),
      };
    });

    startUIEvent(msg.id, 'message', peerId);
    if(msg.fileAttachment){
      void messengerApi.resendFile(msg.fileAttachment.id,peerId,msg.id).then(response=>updateMessageStatus(peerId,msg.id,response.status||'SENDING')).catch(error=>updateMessageStatus(peerId,msg.id,'FAILED',describeError(error)));
      return;
    }
    // Dispatch sending again with same message ID
    dispatchSendMessage(peerId, msg.id, msg.body,msg.replyToMessageId);
  }, [dispatchSendMessage, setMessages,updateMessageStatus]);

  const handleConfirmClearChat = useCallback(async (scope: 'me' | 'everyone') => {
    if (!selectedPeerId) return;
    const targetId = selectedPeerId;
    stopTyping();

    await messengerApi.clearConversation(targetId, scope);
    setMessages(previous => clearConversation(previous, targetId));
    setIsClearChatModalOpen(false);
  }, [selectedPeerId, setMessages, stopTyping]);

  const handleSendMessage = (event?: React.FormEvent) => {
    event?.preventDefault();
    const replyId=replyTo?.id;
    submitMessage({
      text: inputText, target: selectedPeerId,
      resetComposer: () => { setReplyTo(null);setInputText(''); textareaRef.current?.focus(); stopTyping(); },
      addMessage: message => {message.replyToMessageId=replyId;setMessages(previous => ({ ...previous, [message.to]: [...(previous[message.to] || []), message] }))},
      dispatch: message => { void dispatchSendMessage(message.to, message.id, message.body,message.replyToMessageId); },
    });
  };
  return {
    messageActionError,replyTo,handleReply,cancelReply:()=>setReplyTo(null),
    isClearChatModalOpen,
    setIsClearChatModalOpen,
    sendErrorNotice,
    setSendErrorNotice,
    handleCancelMessage,
    handleDeleteMessage,
    handleRetryMessage,
    handleConfirmClearChat,
    handleSendMessage
  };
}
