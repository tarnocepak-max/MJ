import React from 'react';
import { SidebarBadgeInfo } from './SidebarTypes';
import { ColoredNavIcon } from './ColoredNavIcon';
import { resolveNavCategoryPalette } from './navIconPalette';

interface AccordionSubmenuProps {
  id: string;
  categoryId?: string;
  label: string;
  icon: React.ElementType;
  isActive: boolean;
  isHighlighted?: boolean;
  isDrawerMode: boolean;
  badgeInfo: SidebarBadgeInfo | null;
  onClick: (id: string) => void;
}

export const AccordionSubmenu: React.FC<AccordionSubmenuProps> = ({
  id,
  categoryId,
  label,
  icon: SubIcon,
  isActive,
  isHighlighted,
  isDrawerMode,
  badgeInfo,
  onClick
}) => {
  const palette = resolveNavCategoryPalette(id, categoryId);
  const isCleanSolidAdmin = palette.key === 'admin';

  if (isCleanSolidAdmin) {
    return (
      <button
        type="button"
        onClick={() => onClick(id)}
        aria-current={isActive ? 'page' : undefined}
        style={isActive ? { boxShadow: palette.activeGlowShadow } : undefined}
        className={`group relative overflow-hidden w-full flex items-center gap-2 px-2.5 ${
          isDrawerMode ? 'min-h-[44px] py-2' : 'py-1.5'
        } rounded-[12px] text-[12.5px] cursor-pointer transition-colors duration-150 ${
          isActive
            ? 'bg-[#EDE3FC] border border-[#E8DDF7] font-semibold text-[#261442] dark:bg-[#35105E]/85 dark:border-[#7135B5]/60 dark:text-white'
            : 'bg-transparent border border-transparent font-medium text-[#261442] hover:bg-[#F5F0FE] hover:border-[#E8DDF7] dark:text-[#CEC0E8] dark:hover:text-white dark:hover:bg-[#35105E]/45 dark:hover:border-[#58289C]/45'
        }`}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#7135B5] dark:bg-[#A380FE]"
          />
        )}
        <ColoredNavIcon
          icon={SubIcon}
          itemId={id}
          categoryId={categoryId}
          isActive={isActive}
          isHighlighted={false}
          variant="submenu"
        />
        <span className="flex-1 text-left truncate whitespace-nowrap">{label}</span>
        {badgeInfo && (
          <span
            className={`ml-1 px-1.5 py-0.5 text-[9.5px] font-mono font-bold rounded-full tabular-nums shrink-0 ${
              isActive
                ? 'bg-[#7135B5] text-white dark:bg-[#7135B5] dark:text-white'
                : 'bg-[#F0EAFE] text-[#7135B5] border border-[#E8DDF7] dark:bg-[#2A174B] dark:border-[#58289C]/55 dark:text-[#D8B4FE]'
            }`}
          >
            {badgeInfo.text}
          </span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onClick(id)}
      aria-current={isActive ? 'page' : undefined}
      style={isActive ? { boxShadow: palette.activeGlowShadow } : undefined}
      className={`group w-full flex items-center gap-2 px-2.5 ${
        isDrawerMode ? 'min-h-[44px] py-2' : 'py-1.5'
      } rounded-[12px] text-[12.5px] cursor-pointer transition-all duration-200 ${
        isActive
          ? `backdrop-blur-md font-bold ${palette.activeRowClass}`
          : isHighlighted
          ? `border border-transparent bg-[#F0EAFE]/65 text-[#261442] font-semibold dark:text-white dark:bg-[#35105E]/50 hover:-translate-y-[1px] active:translate-y-[1px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_4px_10px_-4px_rgba(38,20,66,0.10)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_4px_12px_-4px_rgba(0,0,0,0.35)] ${palette.hoverRowClass}`
          : `border border-transparent font-medium text-[#261442] dark:text-[#CEC0E8] dark:hover:text-white hover:-translate-y-[1px] active:translate-y-[1px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_4px_10px_-4px_rgba(38,20,66,0.10)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_4px_12px_-4px_rgba(0,0,0,0.35)] ${palette.hoverRowClass}`
      }`}
    >
      <ColoredNavIcon
        icon={SubIcon}
        itemId={id}
        categoryId={categoryId}
        isActive={isActive}
        isHighlighted={isHighlighted}
        variant="submenu"
      />
      <span className="flex-1 text-left truncate whitespace-nowrap">{label}</span>
      {badgeInfo && (
        <span
          className={`ml-1 px-1.5 py-0.5 text-[9.5px] font-mono font-bold rounded-full tabular-nums shrink-0 ${
            badgeInfo.color === 'rose'
              ? 'bg-[#D45B66] dark:bg-[#DC4C5A] text-white'
              : isActive
              ? 'bg-[#7135B5] text-white dark:bg-white/20 dark:text-white'
              : badgeInfo.color === 'amber'
              ? 'bg-[#FFF2D9] text-[#B45309] dark:bg-[#E59A27]/25 dark:text-[#FBBF24]'
              : badgeInfo.color === 'emerald'
              ? 'bg-[#E4F5EC] text-[#15803D] dark:bg-[#16A36A]/25 dark:text-emerald-300'
              : 'bg-[#F0EAFE] text-[#7135B5] dark:bg-[#35105E] dark:text-[#D8B4FE]'
          }`}
        >
          {badgeInfo.text}
        </span>
      )}
    </button>
  );
};

