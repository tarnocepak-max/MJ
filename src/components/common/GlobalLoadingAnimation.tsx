import React from 'react';
import { NeonFiberOpticTrails } from './MoraRepublicBrandVisuals';
import { RocketLandingAnimation } from './animations/RocketLandingAnimation';

export interface GlobalLoadingAnimationProps {
  fullScreen?: boolean;
  title?: string;
  subtitle?: string;
  progressPercent?: number;
  className?: string;
}

export const GlobalLoadingAnimation: React.FC<GlobalLoadingAnimationProps> = ({
  fullScreen = false,
  title = 'Initializing Account',
  subtitle = 'Synchronizing Session',
  progressPercent,
  className = ''
}) => {
  const content = (
    <div
      role="status"
      aria-live="polite"
      className={`relative z-10 flex flex-col items-center justify-center text-center p-6 sm:p-8 rounded-2xl bg-white/95 dark:bg-[#160D29]/94 backdrop-blur-2xl border border-[#DAB9FF]/70 dark:border-[#A380FE]/30 shadow-[0_24px_60px_-14px_rgba(88,20,156,0.22)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.62)] max-w-xs sm:max-w-md w-full mx-4 overflow-hidden select-none animate-in fade-in zoom-in-95 duration-200 ${className}`}
    >
      {/* Top Purple & Lilac Fiber Optic Accent Border */}
      <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-[#7135B5] via-[#A380FE] to-[#DAB9FF]" />

      {/* Subtle Ambient Fiber Optic Trails & Glows */}
      <NeonFiberOpticTrails variant="subtle" className="absolute inset-x-0 bottom-0 h-24" />
      <div className="absolute -top-12 -right-12 w-36 h-36 bg-[#A380FE]/16 dark:bg-[#7135B5]/25 rounded-full blur-2xl pointer-events-none" />
      <div className="absolute -bottom-12 -left-12 w-36 h-36 bg-[#DAB9FF]/22 dark:bg-[#58149C]/25 rounded-full blur-2xl pointer-events-none" />

      {/* 3-Stage Rocket Landing Sequence (Descending -> Landing -> Idle) */}
      <div className="relative flex flex-col items-center justify-center my-1">
        <RocketLandingAnimation isActive={true} size="md" />
      </div>

      {/* Full MoraJaws Brand Wordmark + Real Process Status */}
      <div className="relative z-10 mt-2 space-y-1.5 flex flex-col items-center">
        <div className="flex flex-col items-center">
          <div className="font-display font-extrabold text-xl tracking-tight leading-none">
            <span className="text-[#261442] dark:text-white">Mora</span>
            <span className="bg-gradient-to-r from-[#7135B5] via-[#8B5CF6] to-[#C084FC] dark:from-[#C084FC] dark:to-[#E9D5FF] bg-clip-text text-transparent">
              Jaws
            </span>
          </div>
          <div className="mt-1 h-[2px] w-16 rounded-full bg-gradient-to-r from-transparent via-[#A380FE] to-transparent" />
        </div>

        <h4 className="text-xs sm:text-sm font-bold tracking-wide text-[#35105E] dark:text-[#E9D5FF] pt-0.5">
          {title}
        </h4>
        <p className="text-[11px] text-[#6B5B84] dark:text-[#CEC0E8] font-medium tracking-wide">
          {subtitle}
        </p>
      </div>

      {/* Purple & Lilac Fiber Optic Progress Track */}
      <div className="relative z-10 w-full mt-5">
        <div className="h-1.5 w-full bg-[#F3EAFF] dark:bg-[#261442]/80 rounded-full overflow-hidden border border-[#DAB9FF]/60 dark:border-[#7135B5]/35 relative">
          {progressPercent !== undefined ? (
            <div
              className="h-full bg-gradient-to-r from-[#7135B5] via-[#A380FE] to-[#DAB9FF] transition-all duration-300 rounded-full"
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          ) : (
            <div className="absolute inset-0 w-full h-full mj-shimmer bg-gradient-to-r from-[#7135B5] via-[#A380FE] to-[#DAB9FF] rounded-full" />
          )}
        </div>

        {progressPercent !== undefined && (
          <span className="text-[10px] font-mono text-[#58149C] dark:text-[#DAB9FF] mt-1 block font-semibold">
            {Math.round(progressPercent)}%
          </span>
        )}
      </div>

      {/* Minimal Live Sync Indicator Footer */}
      <div className="relative z-10 mt-4 pt-3 border-t border-[#E8DDFF] dark:border-white/10 w-full flex items-center justify-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6] dark:bg-[#DAB9FF] animate-pulse" />
        <span className="text-[10px] font-semibold tracking-wider uppercase text-[#7135B5] dark:text-[#DAB9FF]/90">
          Synchronizing Session
        </span>
      </div>
    </div>
  );

  if (fullScreen) {
    return (
      <div
        className="fixed inset-0 z-[9998] flex items-center justify-center bg-[#FDF7FF]/82 dark:bg-[#160D29]/88 backdrop-blur-md animate-in fade-in duration-200"
        aria-busy="true"
      >
        {content}
      </div>
    );
  }

  return content;
};
