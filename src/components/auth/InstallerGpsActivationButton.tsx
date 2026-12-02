import React from 'react';
import { LocateFixed, CheckCircle2, AlertCircle, Loader2, RotateCw } from 'lucide-react';
import type { InstallerLoginGpsBadgeStatus } from '../../services/installerGpsTrackingService';

export interface InstallerGpsActivationButtonProps {
  visible: boolean;
  status: InstallerLoginGpsBadgeStatus;
  onActivate: () => void;
  disabled?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  infoMessage?: string | null;
  errorMessage?: string | null;
  actionHint?: string | null;
  installerName?: string | null;
}

function formatBriefGpsError(rawMessage?: string | null): string {
  const cleaned = String(rawMessage || '')
    .replace(/^\[[^\]]+\]\s*/g, '')
    .trim();
  if (!cleaned) return 'Lokasi GPS gagal dideteksi.';
  if (cleaned.length <= 72) return cleaned;
  const firstSentence = cleaned.split(/\.\s+/)[0]?.trim();
  if (firstSentence && firstSentence.length <= 72) {
    return `${firstSentence}.`;
  }
  return `${cleaned.slice(0, 69).trimEnd()}...`;
}

export const InstallerGpsActivationButton: React.FC<InstallerGpsActivationButtonProps> = ({
  visible,
  status,
  onActivate,
  disabled = false,
  latitude,
  longitude,
  errorMessage,
  actionHint
}) => {
  if (!visible) return null;

  const isRequesting = status === 'REQUESTING';
  const isActive = status === 'GPS ACTIVE';
  const isFailed = status === 'GPS FAILED';

  const hasCoords =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    !(Math.abs(latitude) < 0.000001 && Math.abs(longitude) < 0.000001);

  // GPS is considered confirmed only after real coordinates are verified/acquired
  const isConfirmed = !isFailed && !isRequesting && (isActive || hasCoords);

  const shortError = formatBriefGpsError(errorMessage);
  const fullErrorTooltip = [errorMessage, actionHint].filter(Boolean).join(' — ') || undefined;

  return (
    <div
      data-testid="installer-gps-activation-container"
      className="pt-0.5 animate-in fade-in duration-150"
    >
      {isFailed ? (
        <div
          role="alert"
          data-testid="installer-gps-error-feedback"
          data-gps-status={status}
          title={fullErrorTooltip}
          className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-rose-50/85 dark:bg-rose-950/35 border border-rose-200/85 dark:border-rose-800/60 flex items-center justify-between gap-2.5 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertCircle
              className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0"
              aria-hidden="true"
            />
            <span className="text-[11.5px] font-medium text-rose-700 dark:text-rose-200 leading-snug line-clamp-2 break-words">
              {shortError}
            </span>
          </div>

          <button
            type="button"
            data-testid="installer-gps-activate-button"
            data-gps-status={status}
            disabled={disabled}
            onClick={onActivate}
            className="inline-flex items-center gap-1.5 shrink-0 min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-semibold text-rose-700 dark:text-rose-200 bg-white/85 dark:bg-rose-900/40 border border-rose-200 dark:border-rose-700/60 hover:bg-rose-100/80 dark:hover:bg-rose-800/55 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed focus:outline-hidden focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <RotateCw className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
        </div>
      ) : isConfirmed ? (
        <div
          data-testid="installer-gps-confirmed"
          data-gps-status={status}
          aria-live="polite"
          className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-700/45 flex items-center gap-2 text-xs"
        >
          <CheckCircle2
            className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
            aria-hidden="true"
          />
          <span className="font-semibold text-emerald-700 dark:text-emerald-300 truncate">
            Lokasi GPS Terkonfirmasi
          </span>
        </div>
      ) : (
        <button
          type="button"
          data-testid="installer-gps-activate-button"
          data-gps-status={status}
          disabled={disabled || isRequesting}
          aria-busy={isRequesting}
          onClick={onActivate}
          className="group w-full min-h-[40px] px-3 py-2 rounded-lg bg-[var(--theme-surface-soft)]/60 dark:bg-white/[0.04] hover:bg-[#F4F1FF]/85 dark:hover:bg-white/[0.08] border border-[var(--theme-border-strong)]/80 dark:border-white/[0.14] hover:border-[#7C3AED]/45 dark:hover:border-purple-400/45 flex items-center gap-2 text-left text-xs font-medium text-[var(--theme-text-primary)] dark:text-slate-200 transition-colors cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-[#7C3AED]/40 dark:focus-visible:ring-purple-400/50 disabled:opacity-70 disabled:cursor-not-allowed active:scale-[0.995]"
        >
          {isRequesting ? (
            <>
              <Loader2
                className="w-3.5 h-3.5 text-[#6D28D9] dark:text-purple-300 animate-spin shrink-0"
                aria-hidden="true"
              />
              <span className="truncate text-[var(--theme-text-secondary)] dark:text-slate-300">
                Mengonfirmasi Lokasi GPS...
              </span>
            </>
          ) : (
            <>
              <LocateFixed
                className="w-3.5 h-3.5 text-[#6D28D9] dark:text-purple-300 shrink-0 transition-transform duration-150 group-hover:scale-105"
                aria-hidden="true"
              />
              <span className="truncate">Konfirmasi Lokasi GPS</span>
            </>
          )}
        </button>
      )}
    </div>
  );
};
