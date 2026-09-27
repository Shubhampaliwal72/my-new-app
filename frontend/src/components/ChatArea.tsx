'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Peer, MessagePayload } from '../types/messenger';
import { Send, Check, CheckCheck, Wifi, AlertCircle, Clock } from 'lucide-react';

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
        currentDayGroup = {
          dateLabel,
          clusters: [],
        };
        days.push(currentDayGroup);
      }

      const lastCluster =
        currentDayGroup.clusters.length > 0
          ? currentDayGroup.clusters[currentDayGroup.clusters.length - 1]
          : null;

      const msgSender = msg.outgoing ? 'You' : msg.from || peer.displayName;
      const timeDiff = lastCluster && lastCluster.messages.length > 0
        ? Math.abs(msg.timestamp - lastCluster.messages[lastCluster.messages.length - 1].timestamp)
        : Infinity;

      // Cluster messages if same sender, same direction, and within 3 minutes (180,000 ms)
      if (lastCluster && lastCluster.isOutgoing === msg.outgoing && lastCluster.senderId === msgSender && timeDiff <= 180000) {
        lastCluster.messages.push(msg);
      } else {
        currentDayGroup.clusters.push({
          senderId: msgSender,
          isOutgoing: msg.outgoing,
          messages: [msg],
        });
      }
    }

    return days;
  }, [messages, peer.displayName]);

  const renderStatusIndicator = (msg: MessagePayload) => {
    if (!msg.outgoing) return null;

    const status = msg.status || 'SENT';

    if (status === 'READ') {
      return (
        <span title="Read by peer" className="flex items-center text-accent">
          <CheckCheck className="w-3 h-3 text-accent" />
        </span>
      );
    }
    if (status === 'DELIVERED') {
      return (
        <span title="Delivered to peer" className="flex items-center text-success">
          <CheckCheck className="w-3 h-3 text-muted-fg" />
        </span>
      );
    }
    if (status === 'FAILED') {
      return (
        <span title="Failed to deliver" className="flex items-center text-error">
          <AlertCircle className="w-3 h-3 text-error" />
        </span>
      );
    }
    return (
      <span title="Sent from this node" className="flex items-center text-muted">
        <Check className="w-3 h-3 text-muted" />
      </span>
    );
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-bg relative overflow-hidden">
      {/* 1. Chat Header */}
      <div className="h-14 border-b border-border bg-surface px-6 flex items-center justify-between shrink-0 shadow-xs z-10">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-9 h-9 rounded-full bg-border flex items-center justify-center font-bold text-fg text-xs select-none">
              {peer.displayName.substring(0, 2).toUpperCase()}
            </div>
            <div
              className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-surface ${
                peer.status === 'ONLINE' ? 'bg-success' : 'bg-muted'
              }`}
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-fg tracking-tight">{peer.displayName}</h2>
              {peer.hostname && (
                <span className="text-[10px] font-mono text-muted bg-surface-hover px-1.5 py-0.5 rounded border border-border">
                  {peer.hostname}
                </span>
              )}
            </div>
            <p className="text-[11px] font-mono text-muted">
              {peer.ipAddress}:{peer.tcpPort} • Direct P2P Channel
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-medium border flex items-center gap-1 ${
              peer.status === 'ONLINE'
                ? 'bg-success/10 text-success border-success/20'
                : 'bg-muted/10 text-muted border-border'
            }`}
          >
            <Wifi className="w-3 h-3" />
            {peer.status}
          </span>
        </div>
      </div>

      {/* 2. Message History Stream */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8 text-muted">
            <div className="w-12 h-12 rounded-full bg-surface border border-border flex items-center justify-center mb-3">
              <Wifi className="w-5 h-5 opacity-40" />
            </div>
            <h3 className="text-sm font-medium text-fg">Direct P2P Channel Ready</h3>
            <p className="text-xs max-w-sm mt-1 text-muted">
              Messages are sent directly to <span className="font-mono text-fg">{peer.ipAddress}:{peer.tcpPort}</span> via persistent TCP and stored locally.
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

                            {/* Grouped Timestamp & Delivery Receipts */}
                            <div
                              className={`flex items-center justify-end gap-1.5 mt-1 text-[9px] text-muted select-none font-mono ${
                                isLastInCluster ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                              } transition-opacity`}
                            >
                              <span>{formatMessageTime(msg.timestamp)}</span>
                              {renderStatusIndicator(msg)}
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
        <div className="mx-6 mb-2 p-2.5 rounded-lg bg-error/10 border border-error/20 flex items-center gap-2 text-xs text-error">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="truncate">{sendError}</span>
        </div>
      )}

      {/* 3. Input Footer */}
      <div className="p-4 border-t border-border bg-surface shrink-0">
        <form onSubmit={handleSend} className="flex items-end gap-2">
          <div className="flex-1 relative flex items-center">
            <textarea
              ref={textareaRef}
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Message ${peer.displayName}...`}
              className="w-full resize-none max-h-32 bg-bg border border-border rounded-xl px-4 py-2.5 text-xs text-fg placeholder:text-muted focus:outline-none focus:border-accent font-sans transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={!inputText.trim() || isSending}
            className={`p-2.5 rounded-xl flex items-center justify-center transition-all ${
              inputText.trim() && !isSending
                ? 'bg-accent text-accent-fg hover:opacity-90 shadow-sm cursor-pointer'
                : 'bg-surface-hover text-muted cursor-not-allowed border border-border'
            }`}
          >
            {isSending ? (
              <Clock className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
