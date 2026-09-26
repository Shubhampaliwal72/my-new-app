'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Peer, MessagePayload } from '../types/messenger';
import { Send, Paperclip, Check, Wifi, AlertCircle, Clock } from 'lucide-react';

interface ChatAreaProps {
  peer: Peer;
  messages: MessagePayload[];
  onSendMessage: (text: string) => Promise<void>;
  isSending: boolean;
  sendError: string | null;
}

interface MessageGroup {
  dateLabel: string;
  clusters: {
    senderId: string;
    isOutgoing: boolean;
    messages: MessagePayload[];
  }[];
}

export default function ChatArea({
  peer,
  messages,
  onSendMessage,
  isSending,
  sendError,
}: ChatAreaProps) {
  const [inputText, setInputText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    textareaRef.current?.focus();
  }, [peer.id]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isSending) return;

    setInputText('');
    await onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const formatMessageTime = (epochMs: number) => {
    if (!epochMs) return '';
    const d = new Date(epochMs);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getDateLabel = (epochMs: number) => {
    if (!epochMs) return 'Today';
    const messageDate = new Date(epochMs);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (messageDate.toDateString() === today.toDateString()) {
      return 'Today';
    }
    if (messageDate.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    }
    return messageDate.toLocaleDateString([], {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: messageDate.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
    });
  };

  // Group messages into Day Dividers and within each day, into 3-minute sender clusters
  const groupedMessageDays = useMemo(() => {
    const days: MessageGroup[] = [];
    let currentDayLabel = '';
    let currentDayGroup: MessageGroup | null = null;

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const dateLabel = getDateLabel(msg.timestamp);

      if (dateLabel !== currentDayLabel || !currentDayGroup) {
        currentDayLabel = dateLabel;
        currentDayGroup = { dateLabel, clusters: [] };
        days.push(currentDayGroup);
      }

      // Check if this message can be clustered with the previous one
      const clusters = currentDayGroup.clusters;
      const lastCluster = clusters[clusters.length - 1];
      const canCluster =
        lastCluster &&
        lastCluster.isOutgoing === msg.outgoing &&
        Math.abs(msg.timestamp - lastCluster.messages[lastCluster.messages.length - 1].timestamp) <= 180000; // 3 minutes

      if (canCluster) {
        lastCluster.messages.push(msg);
      } else {
        clusters.push({
          senderId: msg.outgoing ? 'me' : (msg.from || peer.displayName),
          isOutgoing: msg.outgoing,
          messages: [msg],
        });
      }
    }

    return days;
  }, [messages, peer.displayName]);

  const isOnline = peer.status === 'ONLINE';

  return (
    <section className="flex-1 h-full bg-bg flex flex-col overflow-hidden">
      {/* Chat Header */}
      <header className="h-14 border-b border-border px-5 flex items-center justify-between bg-surface shrink-0 select-none">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              className="w-8 h-8 rounded-full font-bold text-xs flex items-center justify-center shadow-sm"
            >
              {peer.displayName.substring(0, 2).toUpperCase()}
            </div>
            <span
              className={`absolute bottom-0 right-0 w-2 h-2 rounded-full ring-2 ring-surface ${
                isOnline ? 'bg-success' : 'bg-muted'
              }`}
            />
          </div>

          <div>
            <div className="text-xs font-semibold text-fg flex items-center gap-2">
              <span>{peer.displayName}</span>
              <span
                className={`text-[9px] uppercase px-1.5 py-0.2 rounded font-mono ${
                  isOnline
                    ? 'text-success bg-success/10 border border-success/20'
                    : 'text-muted bg-surface-hover'
                }`}
              >
                {peer.status}
              </span>
            </div>
            <div className="text-[11px] text-muted font-mono flex items-center gap-1.5">
              <span>{peer.ipAddress}:{peer.tcpPort}</span>
              <span>·</span>
              <span>Direct TCP Socket</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-2.5 py-1 rounded bg-surface-hover border border-border text-[11px] text-muted font-mono flex items-center gap-1.5">
            <Wifi className="w-3 h-3 text-success" />
            <span>P2P Channel Active</span>
          </div>
        </div>
      </header>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center select-none text-muted space-y-2">
            <Clock className="w-8 h-8 opacity-40" />
            <p className="text-xs font-medium text-fg">No messages exchanged yet</p>
            <p className="text-[11px] max-w-xs text-muted">
              Type a message below to send directly to <strong className="text-fg">{peer.displayName}</strong> over direct TCP.
            </p>
          </div>
        ) : (
          groupedMessageDays.map((dayGroup, dayIdx) => (
            <div key={`day-${dayIdx}`} className="space-y-4">
              {/* Day Divider Pill */}
              <div className="flex items-center justify-center my-3 relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-border" />
                </div>
                <div className="relative px-3 py-1 rounded-full bg-surface border border-border text-[10px] font-semibold text-muted uppercase tracking-wider shadow-xs">
                  {dayGroup.dateLabel}
                </div>
              </div>

              {/* Message Clusters */}
              <div className="space-y-3">
                {dayGroup.clusters.map((cluster, clusterIdx) => {
                  const isOutgoing = cluster.isOutgoing;
                  const clusterLastMsg = cluster.messages[cluster.messages.length - 1];

                  return (
                    <div
                      key={`cluster-${clusterIdx}`}
                      className={`flex flex-col ${isOutgoing ? 'items-end' : 'items-start'} space-y-1`}
                    >
                      {/* Sender label (only on incoming message clusters) */}
                      {!isOutgoing && (
                        <span className="text-[10px] font-semibold text-muted px-1">
                          {cluster.senderId}
                        </span>
                      )}

                      {/* Bubbles in cluster */}
                      {cluster.messages.map((msg, msgIdx) => {
                        const isLastInCluster = msgIdx === cluster.messages.length - 1;

                        return (
                          <div
                            key={msg.id}
                            className={`group relative max-w-[70%] rounded-2xl px-4 py-2 text-xs shadow-sm break-words transition-colors ${
                              isOutgoing
                                ? 'bg-surface-hover text-fg border border-border rounded-br-xs'
                                : 'bg-surface text-fg border border-border rounded-bl-xs'
                            }`}
                          >
                            <p className="whitespace-pre-wrap leading-relaxed select-text font-sans">
                              {msg.body}
                            </p>

                            {/* Grouped Timestamp: shown on the last message of cluster, or hover for earlier ones */}
                            <div
                              className={`flex items-center justify-end gap-1 mt-1 text-[9px] text-muted select-none font-mono ${
                                isLastInCluster ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                              } transition-opacity`}
                            >
                              <span>{formatMessageTime(msg.timestamp)}</span>
                              {isOutgoing && (
                                <Check className="w-3 h-3 text-success" />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Error alert if send failed */}
      {sendError && (
        <div className="px-5 py-2 bg-error/10 border-t border-error/20 text-error text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Delivery failed: {sendError}</span>
          </div>
        </div>
      )}

      {/* Input Bar */}
      <footer className="p-4 border-t border-border bg-surface shrink-0">
        <form onSubmit={handleSend} className="flex items-end gap-2 max-w-4xl mx-auto">
          <button
            type="button"
            title="File transfer (Coming in Phase 3)"
            className="p-2 rounded-lg text-muted hover:text-fg hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          {/* Text input area */}
          <div className="flex-1 bg-bg border border-border focus-within:border-fg rounded-xl px-3 py-2 transition-colors">
            <textarea
              ref={textareaRef}
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Message ${peer.displayName}... (Press Enter to send, Shift+Enter for new line)`}
              className="w-full bg-transparent text-xs text-fg placeholder-muted resize-none focus:outline-none max-h-32 leading-relaxed"
            />
          </div>

          {/* Send button with Accent Color */}
          <button
            type="submit"
            disabled={!inputText.trim() || isSending}
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            className="p-2.5 rounded-xl font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0 disabled:opacity-30 disabled:cursor-not-allowed shadow-xs"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </footer>
    </section>
  );
}
