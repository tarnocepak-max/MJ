import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChatAttachment,
  ChatCategoryConfig,
  Ticket,
  TicketMessage,
  User
} from '../../../types/index.ts';
import { useApp } from '../../../context/AppContext';
import { LiveChatHeader } from '../../chat/LiveChatHeader';
import { LiveChatMessageStream } from '../../chat/LiveChatMessageStream';
import { LiveChatComposer, QuickReplyTemplate } from '../../chat/LiveChatComposer';

interface FullviewLiveChatSectionProps {
  chatSectionRef: React.RefObject<HTMLDivElement | null>;
  chatMessagesEndRef: React.RefObject<HTMLDivElement | null>;
  chatInputRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  chatFileInputRef: React.RefObject<HTMLInputElement | null>;
  activeTicket: Ticket;
  currentUser: User;
  messages: TicketMessage[];
  unreadChatCount: number;
  chatCategory: string;
  activeChatCategories: ChatCategoryConfig[];
  currentChatCategoryObj: ChatCategoryConfig | null;
  chatInputText: string;
  onChatInputChange: (val: string) => void;
  chatAttachments: ChatAttachment[];
  isSendingChat: boolean;
  chatError: string | null;
  isChatActive: boolean;
  onActivateChat: () => void;
  onSelectCategory: (cat: string) => void;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAttachment: (id: string) => void;
  onSendMessage: (e?: React.FormEvent, directText?: string) => void;
  onZoomImage: (url: string) => void;
}

const CANNED_QUICK_REPLIES: QuickReplyTemplate[] = [
  {
    id: 'tiba_lokasi',
    label: 'Tiba di Lokasi',
    categoryHint: 'PROGRESS',
    text: 'Teknisi sudah tiba di lokasi pelanggan dan melanjutkan pengecekan instalasi.'
  },
  {
    id: 'opm_normal',
    label: 'OPM Normal',
    categoryHint: 'PROGRESS',
    text: 'Pengukuran redaman OPM & aktivasi ONT normal sesuai SOP.'
  },
  {
    id: 'kendala_lapangan',
    label: 'Kendala Lapangan',
    categoryHint: 'ISSUE',
    text: 'Mohon arahan Dispatch/Korlap terkait kendala teknis di lokasi.'
  }
];

export const FullviewLiveChatSection: React.FC<FullviewLiveChatSectionProps> = ({
  chatSectionRef,
  chatMessagesEndRef,
  chatInputRef,
  chatFileInputRef,
  activeTicket,
  currentUser,
  messages,
  unreadChatCount,
  chatCategory,
  activeChatCategories,
  currentChatCategoryObj,
  chatInputText,
  onChatInputChange,
  chatAttachments,
  isSendingChat,
  chatError,
  isChatActive,
  onActivateChat,
  onSelectCategory,
  onFileSelect,
  onRemoveAttachment,
  onSendMessage,
  onZoomImage
}) => {
  const {
    realtimeConnectionState,
    presenceByUserId,
    typingByTicketId,
    retryTicketMessage,
    loadOlderTicketMessages
  } = useApp();

  const streamRef = useRef<HTMLDivElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const isNearBottomRef = useRef(true);
  const prevCountRef = useRef(messages.length);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [hasOlderMessages, setHasOlderMessages] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [showContextStrip, setShowContextStrip] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  const isInstaller = currentUser?.role === 'installer';
  const isLeader = currentUser?.role === 'leader';

  useEffect(() => {
    setHasOlderMessages(true);
    setShowJumpToLatest(false);
    isNearBottomRef.current = true;
  }, [activeTicket.id]);

  useEffect(() => {
    const prevCount = prevCountRef.current;
    prevCountRef.current = messages.length;
    const last = messages[messages.length - 1];
    const lastIsMine = Boolean(last && currentUser?.id && last.senderId === currentUser.id);
    if (isNearBottomRef.current || lastIsMine || prevCount === 0) {
      chatMessagesEndRef.current?.scrollIntoView({ behavior: prevCount === 0 ? 'auto' : 'smooth' });
      setShowJumpToLatest(false);
    } else if (messages.length > prevCount) {
      setShowJumpToLatest(true);
    }
  }, [messages.length, activeTicket.id, currentUser?.id, chatMessagesEndRef]);

  const handleStreamScroll = () => {
    const el = streamRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) setShowJumpToLatest(false);
  };

  const handleLoadOlder = async () => {
    if (isLoadingOlder || !hasOlderMessages) return;
    const el = streamRef.current;
    const prevHeight = el?.scrollHeight || 0;
    const prevTop = el?.scrollTop || 0;
    setIsLoadingOlder(true);
    try {
      const res = await loadOlderTicketMessages(activeTicket.id, messages[0]?.timestamp, 50);
      setHasOlderMessages(res.hasMore);
      if (el && res.messages.length > 0) {
        window.requestAnimationFrame(() => {
          el.scrollTop = prevTop + (el.scrollHeight - prevHeight);
        });
      }
    } finally {
      setIsLoadingOlder(false);
    }
  };

  const activeTypers = (typingByTicketId[activeTicket.id] || []).filter(
    t => t.isTyping && t.userId !== currentUser?.id && Date.parse(t.expiresAt) > Date.now()
  );

  const counterpartId = isInstaller
    ? messages.find(m => m.senderId && m.senderId !== currentUser?.id)?.senderId
    : activeTicket.installerUid || activeTicket.installerId || activeTicket.assignedToUid;
  const counterpartPresence = counterpartId ? presenceByUserId[counterpartId] : undefined;

  const quickTemplates = useMemo(() => CANNED_QUICK_REPLIES, []);

  const handleShareGps = () => {
    if (isLeader || isLocating) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    onActivateChat();
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setIsLocating(false);
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const gpsSnippet = `Lokasi teknisi terverifikasi GPS: ${lat}, ${lng} (https://maps.google.com/?q=${lat},${lng})`;
        onChatInputChange(chatInputText.trim() ? `${chatInputText.trim()} | ${gpsSnippet}` : gpsSnippet);
        setTimeout(() => chatInputRef.current?.focus(), 60);
      },
      () => {
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const handleInsertTelemetry = () => {
    if (isLeader) return;
    onActivateChat();
    const parts: string[] = [];
    if (activeTicket.fatCode) {
      parts.push(`FAT: ${activeTicket.fatCode}${activeTicket.fatPort ? ` (${activeTicket.fatPort})` : ''}`);
    }
    if (activeTicket.rosetRedamanDbm !== undefined && activeTicket.rosetRedamanDbm !== null) {
      parts.push(`OPM Roset: ${activeTicket.rosetRedamanDbm} dBm`);
    }
    if (activeTicket.ontSerialNumber) parts.push(`SN: ${activeTicket.ontSerialNumber}`);
    const text =
      parts.length > 0
        ? `Update telemetri perangkat ${activeTicket.woNumber} — ${parts.join(' | ')}.`
        : `Update hasil pengukuran OPM ${activeTicket.fatCode || 'FAT'} untuk ${activeTicket.woNumber}: ... dBm`;
    onChatInputChange(chatInputText.trim() ? `${chatInputText.trim()} ${text}` : text);
    setTimeout(() => chatInputRef.current?.focus(), 60);
  };

  const handleTriggerIssue = () => {
    if (isLeader) return;
    onActivateChat();
    const issueCat = activeChatCategories.find(
      c => c.name.toUpperCase() === 'ISSUE' || c.name.toUpperCase() === 'COMPLAINT'
    );
    if (issueCat) onSelectCategory(issueCat.name);
    if (!chatInputText.trim()) {
      onChatInputChange(
        `Kendala lapangan pada ${activeTicket.woNumber} (${activeTicket.fatCode || activeTicket.area || 'lokasi'}): `
      );
    }
    setTimeout(() => chatInputRef.current?.focus(), 60);
  };

  const handleSelectTemplate = (tpl: QuickReplyTemplate) => {
    onActivateChat();
    if (tpl.categoryHint && isInstaller && (!chatCategory || chatCategory.toUpperCase() === 'UNCLASSIFIED')) {
      const matchedCat = activeChatCategories.find(
        c => c.name.toUpperCase() === tpl.categoryHint?.toUpperCase()
      );
      if (matchedCat) onSelectCategory(matchedCat.name);
    }
    onChatInputChange(tpl.text);
    setTimeout(() => chatInputRef.current?.focus(), 60);
  };

  const hasValidCat = Boolean(
    chatCategory && chatCategory.trim() && chatCategory.trim().toUpperCase() !== 'UNCLASSIFIED'
  );

  return (
    <div
      ref={chatSectionRef}
      onClick={() => {
        if (!isChatActive) onActivateChat();
      }}
      className="flex flex-col flex-1 h-full min-h-0 rounded-xl overflow-hidden border border-[#DDE6F0] dark:border-[#1E2E4E] bg-[#0B1326] shadow-xs"
    >
      <LiveChatHeader
        ticket={activeTicket}
        currentRole={currentUser?.role}
        realtimeConnectionState={realtimeConnectionState}
        counterpartPresence={counterpartPresence}
        activeTypers={activeTypers}
        unreadCount={unreadChatCount}
        activeCategoryName={hasValidCat ? chatCategory : activeTicket.chatCategory}
        activeCategoryColor={currentChatCategoryObj?.color}
        showContextStrip={showContextStrip}
        isDetailActive={showContextStrip}
        onToggleDetail={() => setShowContextStrip(prev => !prev)}
        compact
      />

      <LiveChatMessageStream
        ticket={activeTicket}
        currentUser={currentUser}
        messages={messages}
        streamRef={streamRef}
        messagesEndRef={chatMessagesEndRef}
        onScroll={handleStreamScroll}
        hasOlderMessages={hasOlderMessages}
        isLoadingOlder={isLoadingOlder}
        onLoadOlder={handleLoadOlder}
        showNewMessageJump={showJumpToLatest}
        onJumpToLatest={() => {
          chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          setShowJumpToLatest(false);
          isNearBottomRef.current = true;
        }}
        onZoomImage={onZoomImage}
        onRetryMessage={retryTicketMessage}
        activeTypers={activeTypers}
      />

      <LiveChatComposer
        ticket={activeTicket}
        userRole={currentUser?.role || 'installer'}
        userArea={currentUser?.area}
        userContractor={currentUser?.contractor}
        inputText={chatInputText}
        onInputChange={onChatInputChange}
        onInputFocus={onActivateChat}
        onSend={e => onSendMessage(e)}
        isSubmitting={isSendingChat}
        pendingAttachments={chatAttachments}
        onFileSelect={onFileSelect}
        onRemoveAttachment={onRemoveAttachment}
        fileInputRef={chatFileInputRef}
        cameraInputRef={cameraInputRef}
        textareaRef={chatInputRef}
        selectedCategory={chatCategory}
        activeCategories={activeChatCategories}
        onSelectCategory={onSelectCategory}
        errorMessage={chatError}
        onShareGps={handleShareGps}
        isLocating={isLocating}
        onInsertTelemetry={handleInsertTelemetry}
        onTriggerIssue={handleTriggerIssue}
        quickTemplates={quickTemplates}
        onSelectTemplate={handleSelectTemplate}
        categoryDropupTestId="fullview-chat-category-dropup"
        compact
      />
    </div>
  );
};
