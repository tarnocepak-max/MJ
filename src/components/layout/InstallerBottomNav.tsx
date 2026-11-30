import React, { useEffect, useRef } from 'react';
import { LayoutDashboard, ClipboardList, MessageSquare, MessageCircle } from 'lucide-react';
import { useBottomNavVisibility } from '../../hooks/useModalLayer';

interface InstallerBottomNavProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  pendingTasksCount?: number;
  unreadMessagesCount?: number;
  waPendingCount?: number;
}

export const InstallerBottomNav: React.FC<InstallerBottomNavProps> = ({
  activeTab,
  onTabChange,
  pendingTasksCount = 0,
  unreadMessagesCount = 0,
  waPendingCount = 0
}) => {
  const { isHidden } = useBottomNavVisibility();
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (navRef.current) {
      (navRef.current as HTMLElement & { inert?: boolean }).inert = isHidden;
    }
  }, [isHidden]);

  const isDashboardActive = activeTab === 'installer_dashboard';
  const isTasksActive =
    activeTab === 'installer_portal' ||
    activeTab === 'installer_tasks';
  const isWhatsAppActive = activeTab === 'installer_whatsapp' || activeTab === 'whatsapp';
  const isLiveChatActive =
    activeTab === 'installer_chat' || activeTab === 'contact_centre' || activeTab === 'live_chat';

  const tabs = [
    {
      id: 'installer_dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      isActive: isDashboardActive,
      badge: undefined as number | undefined,
      badgeColor: '',
      showDot: false
    },
    {
      id: 'installer_tasks',
      label: 'Tugas Saya',
      icon: ClipboardList,
      isActive: isTasksActive,
      badge: pendingTasksCount > 0 ? pendingTasksCount : undefined,
      badgeColor: 'bg-[#C88735] dark:bg-amber-500 text-white font-bold',
      showDot: false
    },
    {
      id: 'installer_whatsapp',
      label: 'WhatsApp',
      icon: MessageSquare,
      isActive: isWhatsAppActive,
      badge: undefined as number | undefined,
      badgeColor: '',
      showDot: waPendingCount > 0
    },
    {
      id: 'installer_chat',
      label: 'Live Chat',
      icon: MessageCircle,
      isActive: isLiveChatActive,
      badge: unreadMessagesCount > 0 ? unreadMessagesCount : undefined,
      badgeColor: 'bg-[#D45B66] dark:bg-rose-500 text-white font-bold',
      showDot: false
    }
  ];

  return (
    <nav
      ref={navRef}
      aria-label="Navigasi Bawah Teknisi"
      aria-hidden={isHidden}
      data-testid="installer-bottom-nav"
      data-hidden={isHidden ? 'true' : 'false'}
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md pointer-events-none select-none"
    >
      <div
        className={`h-16 px-1.5 rounded-full mj-glass-capsule grid grid-cols-4 items-center gap-1 transition-[transform,opacity] duration-200 ease-out ${
          isHidden
            ? 'translate-y-[calc(100%+2.5rem)] opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100 pointer-events-auto'
        }`}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.isActive;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.navigator?.vibrate) {
                  try {
                    window.navigator.vibrate(15);
                  } catch {
                    // ignore unsupported vibrate errors
                  }
                }
                onTabChange(tab.id);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center h-12 min-h-[48px] px-1 rounded-full cursor-pointer group ${
                isActive
                  ? 'mj-floating-nav-pill-active text-white'
                  : 'mj-floating-nav-pill-idle'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <Icon
                  strokeWidth={isActive ? 2.3 : 1.9}
                  className={`w-[19px] h-[19px] transition-transform group-active:scale-95 ${
                    isActive ? 'text-white' : 'text-current'
                  }`}
                />

                {tab.badge !== undefined && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 flex items-center justify-center text-[9.5px] leading-none rounded-full ring-2 ${
                      isActive ? 'ring-[var(--theme-primary)] dark:ring-[#6d28d9]' : 'ring-white dark:ring-[#160d33]'
                    } tabular-nums shadow-xs ${tab.badgeColor}`}
                  >
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}

                {tab.showDot && (
                  <span
                    aria-label="Ada konfirmasi WhatsApp tertunda"
                    className={`absolute -top-0.5 -right-1.5 w-2.5 h-2.5 rounded-full bg-[#218A63] dark:bg-emerald-500 mj-glow-dot ring-2 ${
                      isActive ? 'ring-[var(--theme-primary)] dark:ring-[#6d28d9]' : 'ring-white dark:ring-[#160d33]'
                    }`}
                  />
                )}
              </div>

              <span
                className={`mt-0.5 text-[10px] leading-none tracking-tight truncate max-w-[78px] text-center ${
                  isActive ? 'font-bold text-white' : 'font-semibold'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
