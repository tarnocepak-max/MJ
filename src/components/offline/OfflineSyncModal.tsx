import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useOfflineSync } from '../../context/OfflineSyncContext';
import { useApp } from '../../context/AppContext';
import { useModalLayer } from '../../hooks/useModalLayer';
import { useVisualViewportModal } from '../../hooks/useVisualViewportModal';
import { canAccessOfflineSyncCenter } from '../../services/offlineSyncEngineHelpers';
import { OfflineSyncCenterView } from './OfflineSyncCenterView';

/**
 * Guarded Superadmin-only wrapper. Never renders for Installer, Leader, or Dispatch.
 */
export const OfflineSyncModal: React.FC = () => {
  const { isOfflineModalOpen, setIsOfflineModalOpen } = useOfflineSync();
  const { currentUser } = useApp();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const canAccess = canAccessOfflineSyncCenter(currentUser?.role);
  const isVisible = Boolean(isOfflineModalOpen && canAccess);
  const layerZ = useModalLayer(isVisible, { tier: 'modal' });
  const vv = useVisualViewportModal(isVisible, dialogRef);

  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOfflineModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible, setIsOfflineModalOpen]);

  if (!isVisible) return null;

  const modalContent = (
    <div
      style={{
        zIndex: layerZ,
        ...(vv.keyboardInset > 0 ? { paddingBottom: `${vv.keyboardInset}px` } : {})
      }}
      onClick={() => setIsOfflineModalOpen(false)}
      className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-sm animate-fadeIn"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        onClick={e => e.stopPropagation()}
        style={vv.isKeyboardOpen ? { maxHeight: `${Math.max(280, vv.viewportHeight - 16)}px` } : undefined}
        className="bg-[var(--theme-bg)] dark:bg-[#160D29] w-full max-w-4xl max-h-[90dvh] rounded-t-[24px] sm:rounded-2xl shadow-2xl border border-[var(--theme-border)] dark:border-[#35105E] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--theme-border)] dark:border-[#35105E] flex items-center justify-between bg-white/85 dark:bg-[#1E1238]">
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--theme-primary-deep)] dark:text-[#DAB9FF]">
            Superadmin · Offline Sync Engine
          </span>
          <button
            type="button"
            onClick={() => setIsOfflineModalOpen(false)}
            aria-label="Tutup"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] dark:text-[#CABDE8] dark:hover:text-white hover:bg-[var(--theme-bg-secondary)] dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          <OfflineSyncCenterView />
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
