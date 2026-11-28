import React, { useEffect } from 'react';

interface MobileNavigationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export const MobileNavigationDrawer: React.FC<MobileNavigationDrawerProps> = ({
  isOpen,
  onClose,
  children
}) => {
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <>
      <div
        className="fixed inset-0 bg-[#261442]/35 dark:bg-slate-950/70 backdrop-blur-xs z-45 transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        data-testid="app-sidebar"
        data-drawer-mode="true"
        data-mini-mode="false"
        className="fixed inset-y-0 left-0 z-50 w-[84vw] max-w-[340px] rounded-r-[22px] mj-floating-sidebar-drawer dark:bg-[#140B29]/95 dark:backdrop-blur-2xl dark:text-[#CEC0E8] dark:border-r dark:border-white/[0.14] dark:shadow-[0_20px_50px_rgba(0,0,0,0.45)] flex flex-col h-dvh pb-safe select-none transition-transform duration-200 ease-out"
      >
        {children}
      </aside>
    </>
  );
};
