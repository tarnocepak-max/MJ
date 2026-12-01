import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye
} from 'lucide-react';
import { SpaceScene, clamp, spaceLoop } from './animations/SpaceScene';
import { useBottomNavVisibility } from '../../hooks/useModalLayer';
import {
  BackgroundOperation,
  formatProcessedCountText,
  getOperationStatusLabel,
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
      topCss: 'calc(env(safe-area-inset-top, 0px) + 14px)'
    };
  }
  if (!params.isBottomNavHidden && params.isCompactViewport) {
    return {
      mode: params.hasBottomRightGpsWidget ? 'above-gps' : 'above-nav',
      bottomCss: params.hasBottomRightGpsWidget
        ? 'calc(max(12px, env(safe-area-inset-bottom)) + 132px)'
        : 'calc(max(12px, env(safe-area-inset-bottom)) + 78px)'
    };
  }
  if (params.hasBottomRightGpsWidget) {
    return {
      mode: 'above-gps',
      bottomCss: 'max(76px, calc(env(safe-area-inset-bottom) + 64px))'
    };
  }
  return {
    mode: 'bottom-right',
    bottomCss: 'max(18px, env(safe-area-inset-bottom))'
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fillRef = useRef<HTMLSpanElement | null>(null);
  const sceneRef = useRef<SpaceScene | null>(null);

  const { isHidden: isBottomNavHidden, isKeyboardOpen } = useBottomNavVisibility();
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [hasGpsWidget, setHasGpsWidget] = useState<boolean>(false);

  const isExpanded = Boolean(activeOperation?.isExpanded);
  const opState = activeOperation?.state;
  const isOpActive = activeOperation ? isActiveOperationState(activeOperation.state) : !isDone;
  const isCompleted = activeOperation ? activeOperation.state === 'completed' : isDone;
  const isPartial = activeOperation?.state === 'partial_success';
  const isFailed = activeOperation?.state === 'failed';
  const isIndeterminate = activeOperation
    ? activeOperation.isIndeterminate && isOpActive
    : !isDone && (typeof progress !== 'number' || !Number.isFinite(progress));

  const resolvedProgressFraction: number | null = activeOperation
    ? activeOperation.state === 'completed'
      ? 1
      : activeOperation.progressPercent !== null
      ? clamp(activeOperation.progressPercent / 100, 0, 1)
      : null
    : isDone
    ? 1
    : typeof progress === 'number' && Number.isFinite(progress)
    ? clamp(progress, 0, 1)
    : null;

  const stateRef = useRef<{
    on: boolean;
    hideSceneTimer: number | null;
  }>({
    on: false,
    hideSceneTimer: null
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setIsCompactViewport(window.innerWidth < 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new SpaceScene(canvas, 'micro');
    sceneRef.current = scene;
    const unregScene = spaceLoop.registerScene(scene);

    return () => {
      if (stateRef.current.hideSceneTimer !== null) {
        window.clearTimeout(stateRef.current.hideSceneTimer);
      }
      unregScene();
      scene.dispose();
      sceneRef.current = null;
      if (typeof document !== 'undefined') {
        document.body.classList.remove('mj-f-open');
      }
    };
  }, []);

  useEffect(() => {
    const st = stateRef.current;
    const scene = sceneRef.current;

    if (st.hideSceneTimer !== null) {
      window.clearTimeout(st.hideSceneTimer);
      st.hideSceneTimer = null;
    }

    if (isVisible) {
      st.on = true;
      if (scene) {
        scene.resize();
        scene.active = true;
      }
      spaceLoop.wake();
      if (typeof document !== 'undefined') {
        document.body.classList.add('mj-f-open');
      }
    } else {
      st.on = false;
      if (typeof document !== 'undefined') {
        document.body.classList.remove('mj-f-open');
      }
      st.hideSceneTimer = window.setTimeout(() => {
        if (sceneRef.current && !stateRef.current.on) {
          sceneRef.current.active = false;
        }
      }, 500);
    }
  }, [isVisible]);

  useEffect(() => {
    if (fillRef.current && resolvedProgressFraction !== null) {
      fillRef.current.style.transform = `scaleX(${resolvedProgressFraction})`;
    }
  }, [resolvedProgressFraction, isVisible]);

  const placement = computeFloatingIndicatorLayout({
    isBottomNavHidden,
    isKeyboardOpen,
    isCompactViewport,
    hasBottomRightGpsWidget: hasGpsWidget
  });

  // Compute Title & Subtitle strictly from real backend state
  let displayTitle: string;
  let displaySub: string;
  let displayDetailLine: string | null = null;

  if (activeOperation) {
    displayTitle = activeOperation.title;
    if (activeOperation.kind === 'permanent_delete' && activeOperation.deleteMetrics) {
      const dm = activeOperation.deleteMetrics;
      const countText = formatProcessedCountText(dm.processedCount, dm.totalCount);
      const pctText =
        activeOperation.progressPercent !== null ? ` · ${activeOperation.progressPercent}%` : '';
      displaySub = isOpActive ? activeOperation.subtitle : countText;
      displayDetailLine = isOpActive
        ? `${countText}${pctText}`
        : `Berhasil: ${dm.succeededCount} · Terhapus: ${dm.alreadyDeletedCount} · FK: ${dm.blockedCount} · Gagal: ${dm.failedCount}`;
    } else if (activeOperation.kind === 'data_loading' && activeOperation.loadingMetrics) {
      const lm = activeOperation.loadingMetrics;
      displaySub = isOpActive
        ? `${lm.moduleName} · ${lm.stage}`
        : activeOperation.subtitle;
      if (isOpActive) {
        if (lm.loadedCount !== null && lm.totalCount !== null) {
          const pctSuffix =
            activeOperation.progressPercent !== null ? ` (${activeOperation.progressPercent}%)` : '';
          displayDetailLine = `${lm.loadedCount.toLocaleString('id-ID')} dari ${lm.totalCount.toLocaleString('id-ID')} data${pctSuffix}`;
        } else if (lm.loadedCount !== null) {
          displayDetailLine = `${lm.loadedCount.toLocaleString('id-ID')} data dimuat`;
        } else {
          displayDetailLine = activeOperation.subtitle;
        }
      }
    } else {
      displaySub = activeOperation.subtitle;
    }
  } else {
    displayTitle = isDone
      ? 'Selesai ✓'
      : totalCount > 1
      ? `${label} (${totalCount})`
      : label;
    if (isDone) {
      displaySub = `${label.replace(/…|\.{3}$/g, '').trim()} · 100%`;
    } else if (resolvedProgressFraction !== null) {
      displaySub = `${subLabel} · ${Math.floor(resolvedProgressFraction * 100)}%`;
    } else {
      displaySub = subLabel;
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
      onDismiss();
    }
  };

  const stateClass = isCompleted
    ? 'done'
    : isPartial
    ? 'partial'
    : isFailed
    ? 'failed'
    : '';

  return (
    <div
      className={`mj-floating-indicator ${isVisible ? 'show' : ''} ${stateClass} ${
        isExpanded ? 'expanded' : ''
      }`}
      role="status"
      aria-live="polite"
      aria-hidden={!isVisible}
      data-testid="floating-loading-indicator"
      data-placement={placement.mode}
      data-op-kind={activeOperation?.kind || 'generic'}
      data-op-state={opState || (isDone ? 'completed' : 'running')}
      style={
        {
          '--mj-float-bottom': placement.bottomCss,
          ...(placement.topCss ? { top: placement.topCss } : {})
        } as React.CSSProperties
      }
    >
      <div className="mj-f-head">
        <canvas ref={canvasRef} aria-hidden="true" />
        <div className="mj-f-text">
          <div className="mj-f-label-row">
            <div className="mj-f-label" title={displayTitle}>
              {displayTitle}
            </div>
            {visibleOpsCount > 1 && activeOperation && (
              <div className="mj-f-pager" aria-label="Pilih operasi aktif">
                <button
                  type="button"
                  className="mj-f-icon-btn"
                  onClick={() => cycleOperation(-1)}
                  aria-label="Operasi sebelumnya"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <span className="tabular-nums">
                  {activeOpIdx + 1}/{visibleOpsCount}
                </span>
                <button
                  type="button"
                  className="mj-f-icon-btn"
                  onClick={() => cycleOperation(1)}
                  aria-label="Operasi berikutnya"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          <div className="mj-f-sub" title={displaySub}>
            {displaySub}
          </div>

          {displayDetailLine && (
            <div className="mj-f-meta-line tabular-nums" title={displayDetailLine}>
              {displayDetailLine}
            </div>
          )}

          {isIndeterminate ? (
            <div className="mj-f-line mj-f-indet" aria-label="Proses sedang berjalan">
              <span />
            </div>
          ) : (
            <div className="mj-f-line">
              <span ref={fillRef} />
            </div>
          )}
        </div>

        <div className="mj-f-controls">
          {activeOperation && onToggleExpand && (
            <button
              type="button"
              className="mj-f-icon-btn"
              data-testid="floating-op-expand-btn"
              onClick={() => onToggleExpand(activeOperation.operationId)}
              aria-label={isExpanded ? 'Ciutkan detail operasi' : 'Perluas detail operasi'}
              title={isExpanded ? 'Collapse' : 'Expand'}
            >
              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          )}
          {(onDismiss || onDismissOperation) && (
            <button
              type="button"
              className="mj-f-close"
              data-testid="floating-op-dismiss-btn"
              onClick={handleDismissClick}
              aria-label="Sembunyikan indikator"
              title="Sembunyikan indikator (proses tetap berjalan)"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Compact inline View Details action when collapsed & terminal or active */}
      {!isExpanded && activeOperation && onViewDetails && (
        <div className="mj-f-compact-actions">
          <button
            type="button"
            data-testid="floating-op-view-details-btn"
            onClick={() => onViewDetails(activeOperation.operationId)}
            className="mj-f-detail-pill"
          >
            <Eye className="w-3 h-3" />
            <span>Lihat Detail</span>
          </button>
          <span className="mj-f-status-chip">{getOperationStatusLabel(activeOperation.state)}</span>
        </div>
      )}

      {/* Expanded Detail Card */}
      {isExpanded && activeOperation && (
        <div className="mj-f-expanded-body" data-testid="floating-op-expanded-panel">
          {activeOperation.kind === 'permanent_delete' && activeOperation.deleteMetrics && (
            <div className="mj-f-detail-grid">
              <div className="mj-f-stat ok">
                <span>Berhasil</span>
                <strong>{activeOperation.deleteMetrics.succeededCount}</strong>
              </div>
              <div className="mj-f-stat info">
                <span>Sudah Terhapus</span>
                <strong>{activeOperation.deleteMetrics.alreadyDeletedCount}</strong>
              </div>
              <div className="mj-f-stat warn">
                <span>Diblokir FK</span>
                <strong>{activeOperation.deleteMetrics.blockedCount}</strong>
              </div>
              <div className="mj-f-stat err">
                <span>Gagal</span>
                <strong>{activeOperation.deleteMetrics.failedCount}</strong>
              </div>
            </div>
          )}

          {activeOperation.kind === 'data_loading' && activeOperation.loadingMetrics && (
            <div className="mj-f-loading-details">
              <div className="mj-f-kv">
                <span>Modul</span>
                <strong>{activeOperation.loadingMetrics.moduleName}</strong>
              </div>
              <div className="mj-f-kv">
                <span>Tahapan</span>
                <strong>{activeOperation.loadingMetrics.stage}</strong>
              </div>
              <div className="mj-f-kv">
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

          <div className="mj-f-expanded-footer">
            <span className="mj-f-op-id" title={activeOperation.operationId}>
              ID: {activeOperation.operationId}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleExpand && (
                <button
                  type="button"
                  onClick={() => onToggleExpand(activeOperation.operationId)}
                  className="mj-f-detail-pill"
                >
                  Ciutkan
                </button>
              )}
              {onViewDetails && (
                <button
                  type="button"
                  data-testid="floating-op-view-details-expanded-btn"
                  onClick={() => onViewDetails(activeOperation.operationId)}
                  className="mj-f-detail-pill primary"
                >
                  <Eye className="w-3 h-3" />
                  <span>Lihat Detail</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
