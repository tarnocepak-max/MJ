import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Crosshair,
  FileText,
  Gauge,
  Loader2,
  Paperclip,
  Send,
  Shield,
  X,
  Zap
} from 'lucide-react';
import { ChatAttachment, ChatCategoryConfig, Ticket, UserRole } from '../../types/index.ts';
import { getSafePreviewUrl } from '../../services/storageCompatibility';
import { DropupSelect } from '../common/DropupSelect';

export interface QuickReplyTemplate {
  id: string;
  label: string;
  text: string;
  categoryHint?: string;
}

export interface LiveChatComposerProps {
  ticket: Ticket;
  userRole: UserRole | string;
  userArea?: string;
  userContractor?: string;
  inputText: string;
  onInputChange: (val: string) => void;
  onInputFocus?: () => void;
  onSend: (e?: React.FormEvent) => void;
  isSubmitting: boolean;
  pendingAttachments: ChatAttachment[];
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAttachment: (id: string) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  cameraInputRef?: React.RefObject<HTMLInputElement | null>;
  textareaRef?: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  selectedCategory: string;
  activeCategories: ChatCategoryConfig[];
  onSelectCategory: (cat: string) => void;
  errorMessage?: string | null;
  onDismissError?: () => void;
  onShareGps?: () => void;
  isLocating?: boolean;
  onInsertTelemetry?: () => void;
  onTriggerIssue?: () => void;
  quickTemplates?: QuickReplyTemplate[];
  onSelectTemplate?: (tpl: QuickReplyTemplate) => void;
  categoryDropupTestId?: string;
  compact?: boolean;
}

/**
 * Shared compact rounded LiveChat composer with Universal Category Drop-Up (closed by default),
 * Attachment, Camera, Quick Actions / SOP Templates Drop-Up, auto-growing multiline input, and Send.
 */
export const LiveChatComposer: React.FC<LiveChatComposerProps> = ({
  ticket,
  userRole,
  userArea,
  userContractor,
  inputText,
  onInputChange,
  onInputFocus,
  onSend,
  isSubmitting,
  pendingAttachments,
  onFileSelect,
  onRemoveAttachment,
  fileInputRef,
  cameraInputRef,
  textareaRef,
  selectedCategory,
  activeCategories,
  onSelectCategory,
  errorMessage,
  onDismissError,
  onShareGps,
  isLocating = false,
  onInsertTelemetry,
  onTriggerIssue,
  quickTemplates = [],
  onSelectTemplate,
  categoryDropupTestId = 'livechat-category-dropup',
  compact = false
}) => {
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const quickMenuRef = useRef<HTMLDivElement>(null);
  const internalTextareaRef = useRef<HTMLTextAreaElement>(null);

  const isLeader = userRole === 'leader';
  const isInstaller = userRole === 'installer';
  const hasUploadingAttachment = pendingAttachments.some(a => a.uploadStatus === 'uploading');
  const readyAttachments = pendingAttachments.filter(a => a.uploadStatus !== 'failed');
  const hasValidCategory = Boolean(
    selectedCategory && selectedCategory.trim() && selectedCategory.trim().toUpperCase() !== 'UNCLASSIFIED'
  );
  const canSend =
    !isSubmitting &&
    !hasUploadingAttachment &&
    (!isInstaller || hasValidCategory) &&
    (Boolean(inputText.trim()) || readyAttachments.length > 0);

  // Close quick menu when switching tickets
  useEffect(() => {
    setShowQuickMenu(false);
  }, [ticket.id]);

  // Outside click & Escape closes quick menu
  useEffect(() => {
    if (!showQuickMenu || typeof window === 'undefined') return;
    const handleOutside = (evt: MouseEvent | TouchEvent) => {
      const target = evt.target as Node | null;
      if (target && quickMenuRef.current?.contains(target)) return;
      setShowQuickMenu(false);
    };
    const handleEsc = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') setShowQuickMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showQuickMenu]);

  // Auto-grow textarea cleanly up to ~4 lines
  useEffect(() => {
    const el = internalTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 36), 104);
    el.style.height = `${nextHeight}px`;
  }, [inputText, ticket.id]);

  const setMergedTextareaRef = (node: HTMLTextAreaElement | null) => {
    internalTextareaRef.current = node;
    if (textareaRef && 'current' in textareaRef) {
      (textareaRef as React.MutableRefObject<HTMLTextAreaElement | HTMLInputElement | null>).current = node;
    }
  };

  if (isLeader) {
    return (
      <footer
        data-testid="livechat-leader-readonly"
        className="px-3 sm:px-4 py-2.5 bg-amber-50/95 dark:bg-[#111D35] border-t border-amber-200 dark:border-[#243759] flex items-center justify-between gap-2.5 shrink-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-xs text-amber-950 dark:text-amber-300 truncate">
              Mode Pantau: Leader / Korlap (Read-Only)
            </div>
            <p className="text-[11px] text-amber-800 dark:text-[#94A3B8] truncate">
              Area {userArea || ticket.area || '-'} · {userContractor || ticket.contactorName || ticket.contractorName || '-'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold text-[#16A36A] shrink-0">
          <span className="w-2 h-2 rounded-full bg-[#16A36A]" />
          <span>Monitor</span>
        </span>
      </footer>
    );
  }

  const hasQuickTools = Boolean(onShareGps || onInsertTelemetry || onTriggerIssue || quickTemplates.length > 0);

  return (
    <div
      data-testid="livechat-composer-wrapper"
      className="bg-white/98 dark:bg-[#0D162A] border-t border-[#DDE6F0] dark:border-[#1E2E4E] shrink-0 z-20"
    >
      {/* Error Alert */}
      {errorMessage && (
        <div className="mx-3 mt-2 p-2 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{errorMessage}</span>
          </div>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="p-1 hover:opacity-75 cursor-pointer shrink-0"
              aria-label="Tutup pesan error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Pending Attachments Strip */}
      {pendingAttachments.length > 0 && (
        <div className="px-3 py-2 bg-[#F4F7FB] dark:bg-[#131F38] border-b border-[#E2E8F0] dark:border-[#1E2E4E] flex items-center gap-2 overflow-x-auto">
          {pendingAttachments.map(att => (
            <div
              key={att.id}
              className={`relative shrink-0 w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden border-2 ${
                att.uploadStatus === 'failed'
                  ? 'border-rose-500'
                  : att.uploadStatus === 'uploading'
                  ? 'border-amber-400'
                  : 'border-[#2563EB]'
              }`}
            >
              <img src={getSafePreviewUrl(att.url)} alt={att.fileName} className="w-full h-full object-cover" />
              {att.uploadStatus === 'uploading' && (
                <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                </div>
              )}
              {att.uploadStatus === 'failed' && (
                <div className="absolute inset-0 bg-rose-900/75 flex items-center justify-center text-white text-[9px] font-bold">
                  Gagal
                </div>
              )}
              <button
                type="button"
                onClick={() => onRemoveAttachment(att.id)}
                className="absolute top-0.5 right-0.5 p-0.5 bg-rose-600 text-white rounded-full cursor-pointer"
                aria-label="Hapus lampiran"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
          <span className="text-[11px] font-semibold text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">
            {hasUploadingAttachment
              ? 'Mengunggah foto...'
              : `${readyAttachments.length} foto siap dikirim`}
          </span>
        </div>
      )}

      {/* Hidden File & Camera Inputs */}
      {cameraInputRef && (
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/jpg"
          capture="environment"
          onChange={onFileSelect}
          className="hidden"
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/jpg"
        multiple
        onChange={onFileSelect}
        className="hidden"
      />

      {/* Compact Rounded Composer Bar */}
      <form
        onSubmit={e => {
          e.preventDefault();
          onSend(e);
        }}
        className={`relative flex items-end gap-1.5 sm:gap-2 ${
          compact ? 'px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]' : 'px-2.5 sm:px-4 pt-2 pb-[max(0.55rem,env(safe-area-inset-bottom))]'
        }`}
      >
        <div className="flex-1 min-w-0 flex items-end gap-1 bg-[#F1F5F9] dark:bg-[#15223D] rounded-[24px] px-1.5 py-1 border border-[#D8E2EE] dark:border-[#273A60] shadow-inner focus-within:border-[#2563EB] dark:focus-within:border-[#38BDF8] transition-colors">
          {/* Attachment */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white dark:hover:bg-[#1E3156] text-[#475569] dark:text-[#93C5FD] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            title="Lampirkan Foto Lapangan"
            aria-label="Lampirkan Foto"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          {/* Camera (if cameraInputRef provided) */}
          {cameraInputRef && (
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-white dark:hover:bg-[#1E3156] text-[#475569] dark:text-[#93C5FD] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              title="Ambil Foto Kamera"
              aria-label="Ambil Foto"
            >
              <Camera className="w-4 h-4" />
            </button>
          )}

          {/* Quick Actions & SOP Templates Drop-Up (closed by default) */}
          {hasQuickTools && (
            <div className="relative shrink-0" ref={quickMenuRef}>
              <button
                type="button"
                onClick={() => setShowQuickMenu(prev => !prev)}
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  showQuickMenu
                    ? 'bg-[#2563EB] text-white'
                    : 'hover:bg-white dark:hover:bg-[#1E3156] text-[#475569] dark:text-[#93C5FD]'
                }`}
                title="Aksi Cepat & Template SOP"
                aria-label="Aksi Cepat & Template"
                aria-expanded={showQuickMenu}
              >
                <Zap className="w-4 h-4" />
              </button>

              {showQuickMenu && (
                <div className="absolute bottom-full left-0 mb-2.5 z-40 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#DCE6F2] dark:border-[#293B61] bg-white/98 dark:bg-[#0F1B33]/98 backdrop-blur-xl shadow-2xl p-2 space-y-1.5">
                  <div className="px-2 py-1 flex items-center justify-between border-b border-[#EDF3F8] dark:border-[#1E2E4E]">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#475569] dark:text-[#93C5FD]">
                      Aksi Cepat & Template
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowQuickMenu(false)}
                      className="p-1 text-[#64748B] hover:text-[#1E293B] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Operational Tool Actions */}
                  {(onShareGps || onInsertTelemetry || onTriggerIssue) && (
                    <div className="grid grid-cols-1 gap-1">
                      {onShareGps && (
                        <button
                          type="button"
                          disabled={isLocating}
                          onClick={() => {
                            setShowQuickMenu(false);
                            onShareGps();
                          }}
                          className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl text-left text-xs font-semibold text-[#1E293B] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#192B4F] flex items-center gap-2 cursor-pointer"
                        >
                          {isLocating ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                          ) : (
                            <Crosshair className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#38BDF8]" />
                          )}
                          <span>Share Koordinat GPS</span>
                        </button>
                      )}
                      {onInsertTelemetry && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowQuickMenu(false);
                            onInsertTelemetry();
                          }}
                          className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl text-left text-xs font-semibold text-[#1E293B] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#192B4F] flex items-center gap-2 cursor-pointer"
                        >
                          <Gauge className="w-3.5 h-3.5 text-amber-500" />
                          <span>Sisipkan Telemetri OPM</span>
                        </button>
                      )}
                      {onTriggerIssue && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowQuickMenu(false);
                            onTriggerIssue();
                          }}
                          className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl text-left text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Laporkan Kendala Lapangan</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Quick SOP Templates */}
                  {quickTemplates.length > 0 && (
                    <div className="pt-1 border-t border-[#EDF3F8] dark:border-[#1E2E4E] max-h-44 overflow-y-auto space-y-1">
                      <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1">
                        <FileText className="w-3 h-3" />
                        <span>Template Cepat</span>
                      </div>
                      {quickTemplates.map(tpl => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            setShowQuickMenu(false);
                            onSelectTemplate?.(tpl);
                          }}
                          className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[#F1F5F9] dark:hover:bg-[#192B4F] transition-colors cursor-pointer"
                        >
                          <div className="text-[11px] font-bold text-[#2563EB] dark:text-[#7DD3FC]">
                            {tpl.label}
                          </div>
                          <div className="text-[10.5px] text-[#475569] dark:text-[#CBD5E1] line-clamp-2 mt-0.5">
                            {tpl.text}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Universal Category Drop-Up (all authorized sender roles: Installer required, Dispatch/Superadmin optional) */}
          <DropupSelect
            compact
            resetKey={ticket.id}
            value={selectedCategory}
            allowClear={!isInstaller}
            clearLabel="Umum (Tanpa Tag)"
            onChange={onSelectCategory}
            ariaLabel="Kategori Chat"
            placeholder="Kategori"
            compactPlaceholder="Kategori"
            menuTitle={isInstaller ? 'Kategori Chat Wajib' : 'Tag Kategori Chat (Opsional)'}
            testId={categoryDropupTestId}
            triggerClassName={
              isInstaller && !hasValidCategory
                ? '!border-amber-300 dark:!border-amber-600/70 !bg-amber-50 dark:!bg-amber-950/60 !text-amber-800 dark:!text-amber-200'
                : hasValidCategory
                ? '!border-[#93C5FD] dark:!border-[#38BDF8]/50 !bg-[#EFF6FF] dark:!bg-[#1D325A] !text-[#1D4ED8] dark:!text-[#E0F2FE]'
                : '!border-[#CBD5E1] dark:!border-[#2B3E66] !bg-white dark:!bg-[#1A2947] !text-[#475569] dark:!text-[#CBD5E1]'
            }
            options={activeCategories.map(cat => ({
              value: cat.name,
              label: `#${cat.name}`,
              description: cat.description || undefined,
              color: cat.color
            }))}
          />

          {/* Auto-growing Multiline Input */}
          <textarea
            ref={setMergedTextareaRef}
            rows={1}
            value={inputText}
            onFocus={onInputFocus}
            onChange={e => onInputChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (canSend) onSend();
              }
            }}
            placeholder={
              isInstaller && !hasValidCategory
                ? 'Pilih kategori lalu ketik...'
                : 'Ketik pesan...'
            }
            className="flex-1 min-w-[64px] max-h-[104px] bg-transparent px-1.5 sm:px-2 py-2 text-[13px] leading-5 text-[#1E293B] dark:text-white placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] focus:outline-none resize-none overflow-y-auto"
          />
        </div>

        {/* Circular Tactile Send Button */}
        <button
          type="submit"
          disabled={!canSend}
          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer shadow-sm ${
            canSend
              ? 'bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-95 text-white'
              : 'bg-[#CBD5E1] dark:bg-[#1E2E4E] text-[#64748B] dark:text-[#64748B] opacity-70 cursor-not-allowed'
          }`}
          title="Kirim Pesan"
          aria-label="Kirim Pesan"
        >
          {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
};
