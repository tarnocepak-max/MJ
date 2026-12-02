import React, { useEffect, useId, useRef, useState } from 'react';
import { useBottomNavVisibility } from '../../hooks/useModalLayer';
import {
  BackgroundOperation,
  COMPACT_TOAST_DELAY_MS,
  TOAST_RING_CIRCUMFERENCE,
  computeRingDashOffset,
  formatProcessedCountText,
  isActiveOperationState
} from '../../services/backgroundOperationsService';

export interface FloatingIndicatorPlacement {
  mode: 'top-right' | 'above-gps' | 'above-nav' | 'bottom-right';
  bottomCss: string;
  topCss?: string;
}

export function computeFloatingIndicatorLayout(params: {
  isBottomNavHidden: boolean;
  isKeyboardOpen: boolean;
  isCompactViewport: boolean;
  hasBottomRightGpsWidget: boolean;
}): FloatingIndicatorPlacement {
  if (params.isKeyboardOpen && params.isCompactViewport) {
    return {
      mode: 'top-right',
      bottomCss: 'auto',
      topCss: 'calc(max(0px, env(safe-area-inset-top, 0px)) + 14px)'
    };
  }
  if (!params.isBottomNavHidden && params.isCompactViewport) {
    return {
      mode: params.hasBottomRightGpsWidget ? 'above-gps' : 'above-nav',
      bottomCss: params.hasBottomRightGpsWidget
        ? 'calc(max(12px, env(safe-area-inset-bottom, 0px)) + 132px)'
        : 'calc(max(12px, env(safe-area-inset-bottom, 0px)) + 76px)'
    };
  }
  if (params.hasBottomRightGpsWidget) {
    return {
      mode: 'above-gps',
      bottomCss: 'max(76px, calc(env(safe-area-inset-bottom, 0px) + 64px))'
    };
  }
  return {
    mode: 'bottom-right',
    bottomCss: 'max(12px, env(safe-area-inset-bottom, 0px))'
  };
}

export interface FloatingLoadingIndicatorProps {
  isVisible: boolean;
  /** Centralized background operation currently focused in the toast */
  activeOperation?: BackgroundOperation | null;
  /** All currently visible (non-dismissed) background operations for multi-op cycling */
  visibleOperations?: BackgroundOperation[];
  onSelectOperation?: (operationId: string) => void;
  onToggleExpand?: (operationId: string) => void;
  onViewDetails?: (operationId: string) => void;
  onDismissOperation?: (operationId: string) => void;
  /** Legacy floating-action fallback props */
  label: string;
  subLabel?: string;
  /** Progress value between 0 and 1 when known from backend; indeterminate when undefined */
  progress?: number;
  isDone?: boolean;
  totalCount?: number;
  onDismiss?: () => void;
}

const RADIAL_BAR_INDEXES = [0, 1, 2, 3, 4, 5, 6, 7] as const;

export const FloatingLoadingIndicator: React.FC<FloatingLoadingIndicatorProps> = ({
  isVisible,
  activeOperation = null,
  visibleOperations = [],
  onSelectOperation,
  onToggleExpand,
  onViewDetails,
  onDismissOperation,
  label,
  subLabel = 'Proses berjalan di latar belakang',
  progress,
  isDone = false,
  totalCount = 1,
  onDismiss
}) => {
  const uid = useId().replace(/:/g, '');
  const ringGradId = `mjItRingGrad-${uid}`;

  const { isHidden: isBottomNavHidden, isKeyboardOpen } = useBottomNavVisibility();
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [hasGpsWidget, setHasGpsWidget] = useState<boolean>(false);

  // Legacy floating-action local expand/compact state (used only when activeOperation is null)
  const [legacyUi, setLegacyUi] = useState<{ expanded: boolean; detailed: boolean }>({
    expanded: true,
    detailed: false
  });
  const legacyCompactTimerRef = useRef<number | null>(null);
  const lastLegacySessionRef = useRef<string>('');

  const clearLegacyCompactTimer = () => {
    if (legacyCompactTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(legacyCompactTimerRef.current);
      legacyCompactTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setIsCompactViewport(window.innerWidth < 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Coordinate with GlobalLoadingAnimation via body.mj-f-open
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isVisible) {
      document.body.classList.add('mj-f-open');
    } else {
      document.body.classList.remove('mj-f-open');
    }
    return () => {
      document.body.classList.remove('mj-f-open');
    };
  }, [isVisible]);

  // Observe whether InstallerGpsSyncWidget is rendered at bottom-right so we stack cleanly above it
  useEffect(() => {
    if (!isVisible || typeof document === 'undefined') return;
    const check = () => {
      setHasGpsWidget(Boolean(document.querySelector('[data-testid="installer-gps-sync-widget"]')));
    };
    check();
    const timer = window.setInterval(check, 600);
    return () => window.clearInterval(timer);
  }, [isVisible]);

  // Manage 3-second auto-compact timer for legacy floating actions (when activeOperation is absent)
  useEffect(() => {
    if (!isVisible || activeOperation) {
      clearLegacyCompactTimer();
      lastLegacySessionRef.current = '';
      return;
    }

    const sessionSig = `${label}::${totalCount}`;
    if (lastLegacySessionRef.current !== sessionSig) {
      lastLegacySessionRef.current = sessionSig;
      setLegacyUi({ expanded: true, detailed: false });
      clearLegacyCompactTimer();
      legacyCompactTimerRef.current = window.setTimeout(() => {
        legacyCompactTimerRef.current = null;
        setLegacyUi(prev => (prev.expanded && !prev.detailed ? { expanded: false, detailed: false } : prev));
      }, COMPACT_TOAST_DELAY_MS);
    }

    return () => {
      clearLegacyCompactTimer();
    };
  }, [isVisible, activeOperation, label, totalCount]);

  useEffect(() => {
    return () => {
      clearLegacyCompactTimer();
    };
  }, []);

  const opState = activeOperation?.state;
  const isOpActive = activeOperation ? isActiveOperationState(activeOperation.state) : !isDone;
  const isCompleted = activeOperation ? activeOperation.state === 'completed' : isDone;
  const isPartial = activeOperation?.state === 'partial_success';
  const isFailed = activeOperation?.state === 'failed';

  const resolvedPercent: number | null = activeOperation
    ? activeOperation.state === 'completed'
      ? 100
      : activeOperation.progressPercent !== null
      ? Math.min(100, Math.max(0, Math.round(activeOperation.progressPercent)))
      : null
    : isDone
    ? 100
    : typeof progress === 'number' && Number.isFinite(progress)
    ? Math.min(100, Math.max(0, Math.round(progress * 100)))
    : null;

  const isIndeterminate = activeOperation
    ? activeOperation.isIndeterminate && isOpActive
    : !isDone && resolvedPercent === null;

  const uiExpanded = activeOperation ? Boolean(activeOperation.isExpanded) : legacyUi.expanded;
  const uiDetailed = activeOperation ? Boolean(activeOperation.isDetailed) : legacyUi.detailed;

  const placement = computeFloatingIndicatorLayout({
    isBottomNavHidden,
    isKeyboardOpen,
    isCompactViewport,
    hasBottomRightGpsWidget: hasGpsWidget
  });

  // Derive Title & Progress copy strictly from actual backend state
  let displayTitle: string;
  let displaySubtitle: string;

  if (activeOperation) {
    displayTitle = activeOperation.title;
    if (activeOperation.kind === 'permanent_delete' && activeOperation.deleteMetrics) {
      const dm = activeOperation.deleteMetrics;
      const countText = formatProcessedCountText(dm.processedCount, dm.totalCount);
      const pctSuffix = resolvedPercent !== null ? ` · ${resolvedPercent}%` : '';
      if (isFailed && dm.processedCount === 0 && activeOperation.errorMessage) {
        displaySubtitle = activeOperation.errorMessage;
      } else {
        displaySubtitle = `${countText}${pctSuffix}`;
      }
    } else if (activeOperation.kind === 'data_loading' && activeOperation.loadingMetrics) {
      const lm = activeOperation.loadingMetrics;
      if (isFailed) {
        displaySubtitle = activeOperation.errorMessage || activeOperation.subtitle;
      } else if (lm.loadedCount !== null && lm.totalCount !== null) {
        const pctSuffix = resolvedPercent !== null ? ` · ${resolvedPercent}%` : '';
        displaySubtitle = `${lm.loadedCount.toLocaleString('id-ID')} dari ${lm.totalCount.toLocaleString('id-ID')} data dimuat${pctSuffix}`;
      } else if (lm.loadedCount !== null) {
        displaySubtitle = `${lm.loadedCount.toLocaleString('id-ID')} data dimuat · ${lm.stage}`;
      } else {
        displaySubtitle = `${lm.moduleName} · ${lm.stage}`;
      }
    } else {
      displaySubtitle = activeOperation.subtitle;
    }
  } else {
    const cleanLabel = label.replace(/…|\.{3}$/g, '').trim();
    displayTitle = isDone ? 'Selesai' : totalCount > 1 ? `${label} (${totalCount})` : label;
    if (isDone) {
      displaySubtitle = `${cleanLabel} · 100%`;
    } else if (resolvedPercent !== null) {
      displaySubtitle = `${subLabel} · ${resolvedPercent}%`;
    } else {
      displaySubtitle = subLabel;
    }
  }

  const visibleOpsCount = visibleOperations.length;
  const activeOpIdx = activeOperation
    ? visibleOperations.findIndex(o => o.operationId === activeOperation.operationId)
    : -1;

  const cycleOperation = (dir: -1 | 1) => {
    if (!activeOperation || visibleOpsCount <= 1 || !onSelectOperation) return;
    const nextIdx = (activeOpIdx + dir + visibleOpsCount) % visibleOpsCount;
    onSelectOperation(visibleOperations[nextIdx].operationId);
  };

  const handleDismissClick = () => {
    if (activeOperation && onDismissOperation) {
      onDismissOperation(activeOperation.operationId);
    } else if (onDismiss) {
      clearLegacyCompactTimer();
      onDismiss();
    }
  };

  const handleToastTap = () => {
    if (!isVisible) return;
    if (activeOperation && onToggleExpand) {
      onToggleExpand(activeOperation.operationId);
      return;
    }
    clearLegacyCompactTimer();
    setLegacyUi(prev => (prev.expanded ? { expanded: false, detailed: false } : { expanded: true, detailed: true }));
  };

  const handleToastClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
    handleToastTap();
  };

  const handleToastKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
      e.preventDefault();
      handleToastTap();
    }
  };

  const stateClass = isCompleted
    ? 'done'
    : isPartial
    ? 'partial'
    : isFailed
    ? 'failed'
    : '';

  const displayPercent = isCompleted ? 100 : (resolvedPercent ?? 0);
  const ringDashOffset = computeRingDashOffset(resolvedPercent, opState ?? (isDone ? 'completed' : 'running'));
  const displayOpId = activeOperation?.operationId || 'op_background_task';

  const ariaLabel = uiExpanded
    ? 'Detail operasi. Tekan untuk mengecilkan'
    : `${displayTitle} ${resolvedPercent === null && !isCompleted ? 'berjalan' : `${displayPercent} persen`}. Tekan untuk membuka detail`;

  const hostStyle = {
    '--mj-float-bottom': placement.bottomCss,
    ...(placement.topCss ? { top: placement.topCss, bottom: 'auto' } : {})
  } as React.CSSProperties;

  return (
    <div
      className={`mj-itoast-host ${placement.mode === 'top-right' ? 'has-kb' : ''} ${
        placement.mode === 'above-nav' || placement.mode === 'above-gps' ? 'has-nav' : ''
      }`}
      style={hostStyle}
    >
      <section
        className={[
          'mj-floating-indicator',
          'mj-itoast',
          isVisible ? 'show' : 'hidden',
          !uiExpanded ? 'compact' : '',
          uiExpanded && uiDetailed ? 'detailed' : '',
          isIndeterminate ? 'indet mj-f-indet' : '',
          stateClass
        ]
          .filter(Boolean)
          .join(' ')}
        role="button"
        tabIndex={isVisible ? 0 : -1}
        aria-expanded={uiExpanded}
        aria-live="polite"
        aria-hidden={!isVisible}
        aria-label={ariaLabel}
        data-testid="floating-loading-indicator"
        data-placement={placement.mode}
        data-op-kind={activeOperation?.kind || 'generic'}
        data-op-state={opState || (isDone ? 'completed' : 'running')}
        data-compact={!uiExpanded ? 'true' : 'false'}
        onClick={handleToastClick}
        onKeyDown={handleToastKeyDown}
      >
        {/* Circular Emblem: Ring + Radial Converging Bars + MoraJaws Rocket + Percentage Pill */}
        <div className="mj-it-emb">
          <svg className="mj-it-ring" viewBox="0 0 100 100" aria-hidden="true">
            <defs>
              <linearGradient id={ringGradId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#9b43f2" />
                <stop offset="0.52" stopColor="#7447f5" />
                <stop offset="1" stopColor="#35d6e8" />
              </linearGradient>
            </defs>
            <circle className="mj-it-ring-tr" cx="50" cy="50" r="44" />
            <circle
              className="mj-it-ring-vl"
              cx="50"
              cy="50"
              r="44"
              stroke={
                isCompleted
                  ? 'var(--mj-it-ok)'
                  : isPartial
                  ? 'var(--mj-it-warn)'
                  : isFailed
                  ? 'var(--mj-it-err)'
                  : `url(#${ringGradId})`
              }
              style={
                !isIndeterminate
                  ? {
                      strokeDasharray: TOAST_RING_CIRCUMFERENCE.toFixed(2),
                      strokeDashoffset: ringDashOffset
                    }
                  : { strokeDasharray: TOAST_RING_CIRCUMFERENCE.toFixed(2) }
              }
            />
          </svg>

          <div className="mj-it-bars" aria-hidden="true">
            {RADIAL_BAR_INDEXES.map(i => (
              <i
                key={i}
                className="mj-it-bar"
                style={
                  {
                    '--a': `${i * 45}deg`,
                    '--d': `${(i * 0.08).toFixed(2)}s`
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          <div className="mj-it-disc" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <defs>
                <linearGradient id={`mjItHull-${uid}`} x1="20" y1="12" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#fff" />
                  <stop offset="0.55" stopColor="#F5EEFF" />
                  <stop offset="1" stopColor="#DAB9FF" />
                </linearGradient>
                <linearGradient id={`mjItVio-${uid}`} x1="22" y1="6" x2="46" y2="46" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#A380FE" />
                  <stop offset="0.48" stopColor="#7135B5" />
                  <stop offset="1" stopColor="#261442" />
                </linearGradient>
                <linearGradient id={`mjItDeep-${uid}`} x1="26" y1="20" x2="38" y2="48" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#35105E" />
                  <stop offset="1" stopColor="#160D29" />
                </linearGradient>
                <radialGradient id={`mjItWin-${uid}`} cx="42%" cy="38%" r="60%">
                  <stop offset="0" stopColor="#fff" />
                  <stop offset="0.55" stopColor="#E9D5FF" />
                  <stop offset="1" stopColor="#8B5CF6" />
                </radialGradient>
                <linearGradient id={`mjItFo-${uid}`} x1="32" y1="45" x2="32" y2="61" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#FB923C" stopOpacity="0.96" />
                  <stop offset="0.52" stopColor="#F97316" stopOpacity="0.88" />
                  <stop offset="1" stopColor="#8B5CF6" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`mjItFc-${uid}`} x1="32" y1="45" x2="32" y2="57" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#fff" />
                  <stop offset="0.45" stopColor="#FDE047" />
                  <stop offset="1" stopColor="#F97316" stopOpacity="0.1" />
                </linearGradient>
              </defs>
              <g className="mj-it-fl">
                <path
                  d="M 27.5 46 C 26.5 51.5, 29 56.5, 32 60 C 35 56.5, 37.5 51.5, 36.5 46 Z"
                  fill={`url(#mjItFo-${uid})`}
                />
                <path
                  d="M 29.4 46 C 29 50, 30.3 53.5, 32 56 C 33.7 53.5, 35 50, 34.6 46 Z"
                  fill={`url(#mjItFc-${uid})`}
                />
              </g>
              <path
                d="M 23 32 L 15 41.5 C 14.3 42.4, 15 43.8, 16.2 43.4 L 24 40.5 Z"
                fill={`url(#mjItVio-${uid})`}
                stroke="#E9D5FF"
                strokeOpacity="0.45"
                strokeWidth="0.7"
                strokeLinejoin="round"
              />
              <path
                d="M 41 32 L 49 41.5 C 49.7 42.4, 49 43.8, 47.8 43.4 L 40 40.5 Z"
                fill={`url(#mjItVio-${uid})`}
                stroke="#E9D5FF"
                strokeOpacity="0.45"
                strokeWidth="0.7"
                strokeLinejoin="round"
              />
              <path
                d="M 27 42.5 L 25.8 46.5 L 38.2 46.5 L 37 42.5 Z"
                fill={`url(#mjItDeep-${uid})`}
                stroke="#C084FC"
                strokeOpacity="0.5"
                strokeWidth="0.65"
                strokeLinejoin="round"
              />
              <path
                d="M 32 7 C 39.2 14.5, 42.5 24.5, 40.5 38.5 L 38.2 43 L 25.8 43 L 23.5 38.5 C 21.5 24.5, 24.8 14.5, 32 7 Z"
                fill={`url(#mjItHull-${uid})`}
                stroke="#8B5CF6"
                strokeOpacity="0.75"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
              <path
                d="M 32 7 C 36.2 11.4, 38.9 16.5, 40.1 21.5 C 35 20, 29 20, 23.9 21.5 C 25.1 16.5, 27.8 11.4, 32 7 Z"
                fill={`url(#mjItVio-${uid})`}
              />
              <path
                d="M 27.2 22.5 C 26.2 27.5, 26.2 33.5, 27.4 39.5"
                stroke="#fff"
                strokeOpacity="0.82"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              <circle
                cx="32"
                cy="28"
                r="4.6"
                fill={`url(#mjItDeep-${uid})`}
                stroke="#A380FE"
                strokeWidth="1.2"
              />
              <circle cx="32" cy="28" r="2.7" fill={`url(#mjItWin-${uid})`} />
              <path d="M 32 35.5 L 30.5 44.5 L 33.5 44.5 Z" fill="#7135B5" fillOpacity="0.92" />
            </svg>
          </div>

          <span className="mj-it-pct" data-testid="floating-toast-compact-pct">
            {displayPercent}%
          </span>
        </div>

        {/* Expanded Summary Row */}
        <div className="mj-it-copy">
          <div className="mj-it-trow">
            <div className="mj-it-title" title={displayTitle}>
              {displayTitle}
            </div>
            {activeOperation && visibleOpsCount > 1 && uiExpanded && (
              <div className="mj-it-pager" aria-label="Pilih operasi aktif">
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    cycleOperation(-1);
                  }}
                  aria-label="Operasi sebelumnya"
                >
                  ‹
                </button>
                <span className="tabular-nums">
                  {activeOpIdx + 1}/{visibleOpsCount}
                </span>
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    cycleOperation(1);
                  }}
                  aria-label="Operasi berikutnya"
                >
                  ›
                </button>
              </div>
            )}
          </div>

          <div className="mj-it-ptxt" title={displaySubtitle}>
            {displaySubtitle}
          </div>

          <div className="mj-it-track" aria-hidden="true">
            <div
              className="mj-it-fill"
              style={!isIndeterminate ? { width: `${displayPercent}%` } : undefined}
            />
          </div>
        </div>

        {/* Dismiss Button (Hides toast UI only, never aborts backend) */}
        {(onDismiss || onDismissOperation) && (
          <button
            className="mj-it-close"
            type="button"
            data-testid="floating-op-dismiss-btn"
            onClick={e => {
              e.stopPropagation();
              handleDismissClick();
            }}
            aria-label="Sembunyikan toast (proses tetap berjalan)"
            title="Sembunyikan toast (proses tetap berjalan)"
          >
            ×
          </button>
        )}

        {/* Detailed Panel (Shown when clicked / partial / failed) */}
        <div className="mj-it-detail" data-testid="floating-op-expanded-panel">
          {activeOperation?.kind === 'permanent_delete' && activeOperation.deleteMetrics && (
            <div className="mj-it-grid">
              <div className="mj-it-st o">
                Berhasil
                <b>{activeOperation.deleteMetrics.succeededCount}</b>
              </div>
              <div className="mj-it-st i">
                Sudah Terhapus
                <b>{activeOperation.deleteMetrics.alreadyDeletedCount}</b>
              </div>
              <div className="mj-it-st w">
                Diblokir FK
                <b>{activeOperation.deleteMetrics.blockedCount}</b>
              </div>
              <div className="mj-it-st e">
                Gagal
                <b>{activeOperation.deleteMetrics.failedCount}</b>
              </div>
            </div>
          )}

          {activeOperation?.kind === 'data_loading' && activeOperation.loadingMetrics && (
            <div className="mj-it-load-grid">
              <div className="mj-it-st-row">
                <span>Modul</span>
                <strong title={activeOperation.loadingMetrics.moduleName}>
                  {activeOperation.loadingMetrics.moduleName}
                </strong>
              </div>
              <div className="mj-it-st-row">
                <span>Tahapan</span>
                <strong title={activeOperation.loadingMetrics.stage}>
                  {activeOperation.loadingMetrics.stage}
                </strong>
              </div>
              <div className="mj-it-st-row">
                <span>Data</span>
                <strong className="tabular-nums">
                  {activeOperation.loadingMetrics.loadedCount !== null
                    ? activeOperation.loadingMetrics.totalCount !== null
                      ? `${activeOperation.loadingMetrics.loadedCount.toLocaleString('id-ID')} / ${activeOperation.loadingMetrics.totalCount.toLocaleString('id-ID')}`
                      : `${activeOperation.loadingMetrics.loadedCount.toLocaleString('id-ID')} dimuat`
                    : activeOperation.loadingMetrics.totalCount !== null
                    ? `0 / ${activeOperation.loadingMetrics.totalCount.toLocaleString('id-ID')}`
                    : 'Dinamis'}
                </strong>
              </div>
            </div>
          )}

          {!activeOperation && (
            <div className="mj-it-load-grid">
              <div className="mj-it-st-row">
                <span>Proses</span>
                <strong>{subLabel}</strong>
              </div>
              <div className="mj-it-st-row">
                <span>Status</span>
                <strong>{isDone ? 'Selesai' : 'Berjalan'}</strong>
              </div>
            </div>
          )}

          <div className="mj-it-dfoot">
            <span className="mj-it-op-id" title={displayOpId}>
              ID: {displayOpId}
            </span>
            <div className="mj-it-dfoot-actions">
              <button
                type="button"
                data-testid="floating-op-expand-btn"
                className="mj-it-btn-secondary"
                onClick={e => {
                  e.stopPropagation();
                  handleToastTap();
                }}
              >
                Ciutkan
              </button>
              {activeOperation && onViewDetails && (
                <button
                  type="button"
                  data-testid="floating-op-view-details-btn"
                  className="mj-it-btn-primary"
                  onClick={e => {
                    e.stopPropagation();
                    onViewDetails(activeOperation.operationId);
                  }}
                >
                  Lihat Detail
                </button>
              )}
            </div>
          </div>
        </div>

        <span className="mj-it-sr">
          {uiExpanded ? '' : isIndeterminate ? 'Memproses' : `${displayPercent} persen`}
        </span>
      </section>
    </div>
  );
};
