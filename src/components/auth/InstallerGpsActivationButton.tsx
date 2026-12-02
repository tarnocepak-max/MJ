import React, { useState } from 'react';
import { Crosshair, ArrowRight, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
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

const BADGE_STYLE_MAP: Record<InstallerLoginGpsBadgeStatus, string> = {
  'GPS INACTIVE':
    'bg-white/15 text-purple-100 border-white/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
  REQUESTING:
    'bg-amber-400/25 text-amber-100 border-amber-200/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] animate-pulse',
  'GPS ACTIVE':
    'bg-emerald-400/25 text-emerald-100 border-emerald-200/65 shadow-[0_0_12px_rgba(16,185,129,0.45)]',
  'GPS FAILED':
    'bg-rose-500/35 text-rose-100 border-rose-200/65 shadow-[0_0_12px_rgba(244,63,94,0.4)]'
};

const DOT_STYLE_MAP: Record<InstallerLoginGpsBadgeStatus, string> = {
  'GPS INACTIVE': 'bg-slate-200',
  REQUESTING: 'bg-amber-300 animate-ping',
  'GPS ACTIVE': 'bg-emerald-300 shadow-[0_0_6px_#6ee7b7]',
  'GPS FAILED': 'bg-rose-300'
};

export const InstallerGpsActivationButton: React.FC<InstallerGpsActivationButtonProps> = ({
  visible,
  status,
  onActivate,
  disabled = false,
  latitude,
  longitude,
  accuracyMeters,
  infoMessage,
  errorMessage,
  actionHint,
  installerName
}) => {
  const [pressed, setPressed] = useState(false);

  if (!visible) return null;

  const isRequesting = status === 'REQUESTING';
  const isActive = status === 'GPS ACTIVE';
  const isFailed = status === 'GPS FAILED';

  const hasCoords =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude);

  const sublabel = isRequesting
    ? 'Meminta izin & mengunci lokasi live...'
    : isActive && hasCoords
      ? `${latitude!.toFixed(5)}, ${longitude!.toFixed(5)}${accuracyMeters ? ` • ±${accuracyMeters}m` : ''} • Sync Monitoring Maps`
      : isFailed
        ? 'Klik untuk mencoba aktivasi GPS ulang'
        : installerName
          ? `Akun Installer (${installerName}) • Wajib aktif sebelum masuk`
          : 'Akun Installer • Wajib sinkron Monitoring Maps';

  return (
    <div
      data-testid="installer-gps-activation-container"
      className="space-y-2 pt-0.5 animate-in fade-in slide-in-from-top-1 duration-200"
    >
      <button
        type="button"
        data-testid="installer-gps-activate-button"
        data-gps-status={status}
        disabled={disabled || isRequesting}
        aria-busy={isRequesting}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        onClick={onActivate}
        className={[
          'mj-gps-3d-btn group w-full min-h-[54px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2.5 text-left cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-purple-300 dark:focus-visible:ring-purple-400 disabled:opacity-75 disabled:cursor-not-allowed',
          pressed ? 'is-pressed' : '',
          isRequesting ? 'is-requesting' : '',
          isActive ? 'is-active-verified' : '',
          isFailed ? 'is-failed' : ''
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1">
          <span
            aria-hidden="true"
            className="mj-gps-3d-orb w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
          >
            {isRequesting ? (
              <Loader2 className="w-4.5 h-4.5 text-white animate-spin" />
            ) : (
              <Crosshair className="mj-gps-3d-crosshair w-4.5 h-4.5 text-white" />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-extrabold tracking-wide text-white leading-tight">
                {isActive ? 'GPS Terhubung' : isRequesting ? 'Mengaktifkan GPS...' : 'Aktifkan GPS'}
              </span>
              <span
                data-testid="installer-gps-status-badge"
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-extrabold tracking-wider uppercase whitespace-nowrap ${BADGE_STYLE_MAP[status]}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT_STYLE_MAP[status]}`} />
                <span>{status}</span>
              </span>
            </div>
            <span className="block text-[11px] font-medium text-purple-100/90 truncate mt-0.5">
              {sublabel}
            </span>
          </div>
        </div>

        <span
          aria-hidden="true"
          className="relative z-10 w-7 h-7 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
        >
          <ArrowRight className="w-4 h-4 text-white" />
        </span>
      </button>

      {isActive && infoMessage && (
        <div
          data-testid="installer-gps-sync-feedback"
          className="px-3 py-2 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-700/60 text-[11px] text-emerald-800 dark:text-emerald-200 flex items-start gap-2"
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed font-medium">{infoMessage}</span>
        </div>
      )}

      {!isActive && !isFailed && infoMessage && (
        <div
          data-testid="installer-gps-info-feedback"
          className="px-3 py-2 rounded-xl bg-[#F4F1FF] dark:bg-[#19123B]/80 border border-[#DDD6FE] dark:border-violet-400/30 text-[11px] text-[#4C1D95] dark:text-purple-200 leading-relaxed font-medium"
        >
          {infoMessage}
        </div>
      )}

      {isFailed && errorMessage && (
        <div
          role="alert"
          data-testid="installer-gps-error-feedback"
          className="px-3 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/80 text-[11px] text-rose-800 dark:text-rose-200 flex items-start gap-2"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5 leading-relaxed">
            <div className="font-semibold">{errorMessage}</div>
            {actionHint && <div className="text-rose-700/90 dark:text-rose-200/85">{actionHint}</div>}
          </div>
        </div>
      )}
    </div>
  );
};
