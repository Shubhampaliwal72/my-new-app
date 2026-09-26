'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Peer, MessagePayload } from '../types/messenger';
import { Send, Paperclip, Check, Wifi, AlertCircle, Clock } from 'lucide-react';

interface ChatAreaProps {
  peer: Peer;
  messages: MessagePayload[];
  onSendMessage: (text: string) => Promise<void>;
  isSending: boolean;
  sendError: string | null;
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

  // Focus textarea when selecting a peer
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

  const isOnline = peer.status === 'ONLINE';

  return (
    <section className="flex-1 h-full bg-[#0A0A0A] flex flex-col overflow-hidden">
      {/* Chat Header */}
      <header className="h-14 border-b border-[#2A2A2A] px-5 flex items-center justify-between bg-[#141414] shrink-0 select-none">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-8 h-8 rounded-full bg-[#1F1F1F] border border-[#2A2A2A] text-[#F5F5F5] font-bold text-xs flex items-center justify-center">
              {peer.displayName.substring(0, 2).toUpperCase()}
            </div>
            <span
              className={`absolute bottom-0 right-0 w-2 h-2 rounded-full ring-2 ring-[#141414] ${
                isOnline ? 'bg-[#22C55E]' : 'bg-[#737373]'
              }`}
            />
          </div>

          <div>
            <div className="text-xs font-semibold text-[#F5F5F5] flex items-center gap-2">
              <span>{peer.displayName}</span>
              <span
                className={`text-[9px] uppercase px-1.5 py-0.2 rounded font-mono ${
                  isOnline
                    ? 'text-[#22C55E] bg-[#22C55E]/10'
                    : 'text-[#737373] bg-[#2A2A2A]'
                }`}
              >
                {peer.status}
              </span>
            </div>
            <div className="text-[11px] text-[#A3A3A3] font-mono flex items-center gap-1.5">
              <span>{peer.ipAddress}:{peer.tcpPort}</span>
              <span>·</span>
              <span>Direct TCP Socket</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-2.5 py-1 rounded bg-[#0A0A0A] border border-[#2A2A2A] text-[11px] text-[#A3A3A3] font-mono flex items-center gap-1.5">
            <Wifi className="w-3 h-3 text-[#22C55E]" />
            <span>P2P Ready</span>
          </div>
        </div>
      </header>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto p-5 space-y-3">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center select-none text-[#737373] space-y-2">
            <Clock className="w-8 h-8 opacity-40" />
            <p className="text-xs font-medium text-[#A3A3A3]">No messages exchanged yet</p>
            <p className="text-[11px] max-w-xs">
              Type a message below to send directly to <strong className="text-[#F5F5F5]">{peer.displayName}</strong> over TCP.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOutgoing = msg.outgoing;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isOutgoing ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[70%] rounded-2xl px-4 py-2.5 text-xs shadow-sm break-words ${
                    isOutgoing
                      ? 'bg-[#262626] text-[#F5F5F5] rounded-br-xs border border-[#3A3A3A]'
                      : 'bg-[#141414] text-[#F5F5F5] rounded-bl-xs border border-[#2A2A2A]'
                  }`}
                >
                  {!isOutgoing && (
                    <div className="text-[10px] font-semibold text-[#A3A3A3] mb-1">
                      {msg.from || peer.displayName}
                    </div>
                  )}

                  <p className="whitespace-pre-wrap leading-relaxed select-text font-sans">
                    {msg.body}
                  </p>

                  <div className="flex items-center justify-end gap-1 mt-1 text-[9px] text-[#737373] select-none font-mono">
                    <span>{formatMessageTime(msg.timestamp)}</span>
                    {isOutgoing && (
                      <Check className="w-3 h-3 text-[#22C55E]" />
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Error alert if send failed */}
      {sendError && (
        <div className="px-5 py-2 bg-red-950/40 border-t border-red-800/40 text-red-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Delivery failed: {sendError}</span>
          </div>
        </div>
      )}

      {/* Input Bar */}
      <footer className="p-4 border-t border-[#2A2A2A] bg-[#141414] shrink-0">
        <form onSubmit={handleSend} className="flex items-end gap-2 max-w-4xl mx-auto">
          {/* File attach placeholder (Phase 3) */}
          <button
            type="button"
            title="File transfer (Coming in Phase 3)"
            className="p-2 rounded-lg text-[#737373] hover:text-[#F5F5F5] hover:bg-[#1F1F1F] transition-colors cursor-pointer shrink-0"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          {/* Text input area */}
          <div className="flex-1 bg-[#0A0A0A] border border-[#2A2A2A] focus-within:border-[#F5F5F5] rounded-xl px-3 py-2 transition-colors">
            <textarea
              ref={textareaRef}
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Message ${peer.displayName}... (Press Enter to send)`}
              className="w-full bg-transparent text-xs text-[#F5F5F5] placeholder-[#737373] resize-none focus:outline-none max-h-32 leading-relaxed"
            />
          </div>

          {/* Send button */}
          <button
            type="submit"
            disabled={!inputText.trim() || isSending}
            className="p-2.5 rounded-xl bg-[#F5F5F5] text-[#0A0A0A] hover:bg-white transition-colors cursor-pointer shrink-0 disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </footer>
    </section>
  );
}
