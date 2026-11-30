import React from 'react';
import { MoraJawsLogo } from '../../common/MoraJawsLogo';
import { SidebarCollapseButton } from './SidebarCollapseButton';

interface SidebarBrandProps {
  appName?: string;
  isDrawerMode: boolean;
  isMiniMode: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onCloseDrawer: () => void;
}

export const SidebarBrand: React.FC<SidebarBrandProps> = ({
  appName,
  isDrawerMode,
  isMiniMode,
  onExpand,
  onCollapse,
  onCloseDrawer
}) => {
  const customTitle = appName && appName !== 'MoraJaws' ? appName : null;

  return (
    <div
      className={`${
        isMiniMode
          ? 'px-2 py-3 flex-col gap-2 items-center'
          : 'px-4 py-3.5 justify-between items-center'
      } flex border-b border-[var(--theme-sb-border)]/90 dark:border-white/[0.12] shrink-0`}
    >
      {isMiniMode ? (
        <>
          <button
            type="button"
            onClick={onExpand}
            className="relative w-11 h-11 rounded-[14px] bg-gradient-to-br from-[var(--theme-sb-bg)] via-[var(--theme-sb-soft)] to-[var(--theme-primary-soft)] dark:bg-none dark:bg-[#281744] border border-[var(--theme-sb-border)] dark:border-[rgba(185,154,255,0.20)] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.98),inset_0_-1px_0_rgba(var(--theme-sb-rgb),0.10),0_6px_16px_-4px_rgba(var(--theme-sb-rgb),0.28),0_2px_6px_-2px_rgba(var(--theme-primary-rgb),0.18)] dark:shadow-[0_4px_14px_rgba(12,6,26,0.48),inset_0_1px_0_rgba(185,154,255,0.08)] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 cursor-pointer overflow-hidden"
            title="Perluas Sidebar MoraJaws"
            aria-label="Perluas Sidebar"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-1 top-0.5 h-[42%] rounded-t-[10px] bg-gradient-to-b from-white/75 to-transparent dark:from-transparent"
            />
            <MoraJawsLogo variant="symbol" size="sm" animated={false} withGlow />
          </button>
          <SidebarCollapseButton
            isDrawerMode={isDrawerMode}
            isMiniMode={isMiniMode}
            onCollapse={onCollapse}
            onExpand={onExpand}
            onCloseDrawer={onCloseDrawer}
          />
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-10 h-10 rounded-[14px] bg-gradient-to-br from-[var(--theme-sb-bg)] via-[var(--theme-sb-soft)] to-[var(--theme-primary-soft)] dark:bg-none dark:bg-[#281744] border border-[var(--theme-sb-border)] dark:border-[rgba(185,154,255,0.20)] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.98),inset_0_-1px_0_rgba(var(--theme-sb-rgb),0.10),0_6px_16px_-4px_rgba(var(--theme-sb-rgb),0.26),0_2px_6px_-2px_rgba(var(--theme-primary-rgb),0.16)] dark:shadow-[0_4px_14px_rgba(12,6,26,0.48),inset_0_1px_0_rgba(185,154,255,0.08)] shrink-0 overflow-hidden">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1 top-0.5 h-[42%] rounded-t-[10px] bg-gradient-to-b from-white/75 to-transparent dark:from-transparent"
              />
              <MoraJawsLogo variant="symbol" size="sm" animated={false} withGlow />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-display font-extrabold text-[17px] leading-none text-[var(--theme-sb-text-primary)] dark:text-white tracking-tight truncate">
                {customTitle || (
                  <>
                    Mora
                    <span className="bg-gradient-to-r from-[var(--theme-sb-primary)] via-[var(--theme-primary)] to-[var(--theme-secondary)] dark:from-[#C084FC] dark:via-[#60A5FA] dark:to-[#F472B6] bg-clip-text text-transparent">
                      Jaws
                    </span>
                  </>
                )}
              </span>
              <span className="text-[9px] font-bold text-[var(--theme-sb-text-secondary)] dark:text-[#A78BFA] uppercase tracking-[0.14em] mt-1 truncate">
                OPERATIONS CONTROL CENTER
              </span>
            </div>
          </div>

          <SidebarCollapseButton
            isDrawerMode={isDrawerMode}
            isMiniMode={isMiniMode}
            onCollapse={onCollapse}
            onExpand={onExpand}
            onCloseDrawer={onCloseDrawer}
          />
        </>
      )}
    </div>
  );
};
