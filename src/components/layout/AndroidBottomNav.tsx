import React, { useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { useUIConfig } from '../../context/UIConfigContext';
import { useBottomNavVisibility } from '../../hooks/useModalLayer';
import { DynamicCurvedBottomNav, DynamicCurvedNavItem } from './DynamicCurvedBottomNav';
import {
  LayoutDashboard,
  Ticket as TicketIcon,
  FileSpreadsheet,
  MessageCircle,
  Menu
} from 'lucide-react';

interface AndroidBottomNavProps {
  activeTab: string;
  onNavigate: (tab: string) => void;
  onToggleMenu: () => void;
  isMenuOpen: boolean;
}

export const AndroidBottomNav: React.FC<AndroidBottomNavProps> = ({
  activeTab,
  onNavigate,
  onToggleMenu,
  isMenuOpen
}) => {
  const { scopedTickets, currentUser, totalLiveChatUnreadCount } = useApp();
  const unreadMessages = totalLiveChatUnreadCount;
  const { config } = useUIConfig();
  const { isHidden } = useBottomNavVisibility();
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (navRef.current) {
      (navRef.current as HTMLElement & { inert?: boolean }).inert = isHidden;
    }
  }, [isHidden]);

  const totalActiveTickets = scopedTickets.filter((t) => !t.isArchived && !t.isDeleted).length;
  const isSuperOrDispatch = currentUser.role === 'super_admin' || currentUser.role === 'dispatch';
  const canImportWO = currentUser.role === 'super_admin';

  const touchSize =
    config.device?.android?.touchTargetSize === 'large'
      ? 'large'
      : config.device?.android?.touchTargetSize === 'compact'
      ? 'compact'
      : 'default';

  const items: DynamicCurvedNavItem[] = useMemo(() => {
    const list: DynamicCurvedNavItem[] = [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        onClick: () => onNavigate('dashboard')
      },
      {
        id: 'tickets',
        label: 'Tiket WO',
        icon: TicketIcon,
        onClick: () => onNavigate('tickets'),
        badge: totalActiveTickets > 0 ? totalActiveTickets : undefined,
        badgeToneClass: 'bg-[#D45B66] dark:bg-rose-500 text-white font-bold'
      }
    ];

    if (canImportWO) {
      list.push({
        id: 'import',
        label: 'Import WO',
        icon: FileSpreadsheet,
        onClick: () => onNavigate('import')
      });
    } else if (isSuperOrDispatch) {
      list.push({
        id: 'report_data_wo',
        label: 'Report WO',
        icon: FileSpreadsheet,
        onClick: () => onNavigate('report_data_wo')
      });
    }

    list.push(
      {
        id: 'contact_centre',
        label: 'LiveChat',
        icon: MessageCircle,
        onClick: () => onNavigate('contact_centre'),
        badge: unreadMessages > 0 ? unreadMessages : undefined,
        badgeToneClass: 'bg-[#218A63] dark:bg-emerald-500 text-white font-bold'
      },
      {
        id: '__menu__',
        label: 'Menu',
        icon: Menu,
        onClick: onToggleMenu,
        ariaCurrent: undefined,
        ariaExpanded: isMenuOpen,
        testId: 'mobile-bottom-menu-toggle'
      }
    );

    return list;
  }, [canImportWO, isSuperOrDispatch, totalActiveTickets, unreadMessages, isMenuOpen, onNavigate, onToggleMenu]);

  const resolvedActiveId = useMemo(() => {
    if (isMenuOpen) return '__menu__';
    return items.some((item) => item.id === activeTab) ? activeTab : null;
  }, [isMenuOpen, items, activeTab]);

  return (
    <nav
      ref={navRef}
      aria-label="Mobile Bottom Navigation"
      aria-hidden={isHidden}
      data-testid="android-bottom-nav"
      data-hidden={isHidden ? 'true' : 'false'}
      className="fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] inset-x-0 z-40 px-3 pointer-events-none select-none overflow-visible"
    >
      <DynamicCurvedBottomNav
        items={items}
        activeId={resolvedActiveId}
        isHidden={isHidden}
        touchSize={touchSize}
        maxWidthClass="max-w-lg"
      />
    </nav>
  );
};
