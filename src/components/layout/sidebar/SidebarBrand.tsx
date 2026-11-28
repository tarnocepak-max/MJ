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
      } flex border-b border-[#E8DDF7]/90 dark:border-white/[0.12] shrink-0`}
    >
      {isMiniMode ? (
        <>
          <button
            type="button"
            onClick={onExpand}
            className="relative w-11 h-11 rounded-[14px] bg-gradient-to-br from-[#FDFBFF] via-[#F4EEFF] to-[#E9F2FF] dark:from-[#1B113C] dark:via-[#23144B] dark:to-[#161B44] border border-[#DFD2F8] dark:border-purple-400/40 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.98),inset_0_-1px_0_rgba(113,53,181,0.10),0_6px_16px_-4px_rgba(113,53,181,0.28),0_2px_6px_-2px_rgba(37,99,235,0.18)] dark:shadow-[inset_0_1px_0_0_rgba(216,180,254,0.28),0_4px_14px_rgba(16,8,36,0.52)] hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 cursor-pointer overflow-hidden"
            title="Perluas Sidebar MoraJaws"
            aria-label="Perluas Sidebar"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-1 top-0.5 h-[42%] rounded-t-[10px] bg-gradient-to-b from-white/75 to-transparent dark:from-white/15"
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
            <div className="relative w-10 h-10 rounded-[14px] bg-gradient-to-br from-[#FDFBFF] via-[#F4EEFF] to-[#E9F2FF] dark:from-[#1B113C] dark:via-[#23144B] dark:to-[#161B44] border border-[#DFD2F8] dark:border-purple-400/40 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.98),inset_0_-1px_0_rgba(113,53,181,0.10),0_6px_16px_-4px_rgba(113,53,181,0.26),0_2px_6px_-2px_rgba(37,99,235,0.16)] dark:shadow-[inset_0_1px_0_0_rgba(216,180,254,0.28),0_4px_14px_rgba(16,8,36,0.52)] shrink-0 overflow-hidden">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1 top-0.5 h-[42%] rounded-t-[10px] bg-gradient-to-b from-white/75 to-transparent dark:from-white/15"
              />
              <MoraJawsLogo variant="symbol" size="sm" animated={false} withGlow />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-display font-extrabold text-[17px] leading-none text-[#261442] dark:text-white tracking-tight truncate">
                {customTitle || (
                  <>
                    Mora
                    <span className="bg-gradient-to-r from-[#7135B5] via-[#2563EB] to-[#D946EF] dark:from-[#C084FC] dark:via-[#60A5FA] dark:to-[#F472B6] bg-clip-text text-transparent">
                      Jaws
                    </span>
                  </>
                )}
              </span>
              <span className="text-[9px] font-bold text-[#81758F] dark:text-[#A78BFA] uppercase tracking-[0.14em] mt-1 truncate">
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
