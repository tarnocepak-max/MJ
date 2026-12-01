import React, { useEffect, useRef, useState } from 'react';
import { SpaceScene, clamp, spaceLoop } from './animations/SpaceScene';
import { useBottomNavVisibility } from '../../hooks/useModalLayer';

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
  label: string;
  subLabel?: string;
  /** Progress value between 0 and 1. When undefined, advances organically toward 0.92 until done. */
  progress?: number;
  isDone?: boolean;
  totalCount?: number;
  onDismiss?: () => void;
}

export const FloatingLoadingIndicator: React.FC<FloatingLoadingIndicatorProps> = ({
  isVisible,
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
  const [displaySub, setDisplaySub] = useState<string>(`${subLabel} · 0%`);

  const stateRef = useRef<{
    on: boolean;
    done: boolean;
    p: number;
    hideSceneTimer: number | null;
    label: string;
    subLabel: string;
    externalProgress?: number;
  }>({
    on: false,
    done: false,
    p: 0,
    hideSceneTimer: null,
    label,
    subLabel,
    externalProgress: progress
  });

  stateRef.current.label = label;
  stateRef.current.subLabel = subLabel;
  stateRef.current.externalProgress = progress;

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

    const unsubTick = spaceLoop.subscribeTick(dt => {
      const st = stateRef.current;
      if (!st.on) return;

      if (st.done) {
        st.p = 1;
      } else if (typeof st.externalProgress === 'number' && Number.isFinite(st.externalProgress)) {
        st.p = clamp(st.externalProgress, 0, 1);
      } else if (st.p < 0.92) {
        // Asymptotic smooth progress while awaiting async completion
        const remaining = 0.92 - st.p;
        st.p = Math.min(0.92, st.p + Math.max(dt * 0.08, remaining * dt * 0.65));
      }

      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${st.p})`;
      }

      const pct = Math.floor(st.p * 100);
      const nextSub = st.done
        ? `${st.label.replace(/…|\.{3}$/g, '').trim()} · 100%`
        : `${st.subLabel} · ${pct}%`;
      setDisplaySub(prev => (prev === nextSub ? prev : nextSub));
    });

    return () => {
      if (stateRef.current.hideSceneTimer !== null) {
        window.clearTimeout(stateRef.current.hideSceneTimer);
      }
      unsubTick();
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
      const wasOff = !st.on;
      st.on = true;
      st.done = isDone;
      if (wasOff) {
        st.p = typeof progress === 'number' ? clamp(progress, 0, 1) : 0;
      } else if (typeof progress === 'number') {
        st.p = clamp(progress, 0, 1);
      }
      if (isDone) st.p = 1;

      if (scene) {
        scene.resize();
        scene.active = true;
      }
      spaceLoop.wake();
      if (typeof document !== 'undefined') {
        document.body.classList.add('mj-f-open');
      }
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${st.p})`;
      }
    } else {
      st.on = false;
      st.done = false;
      if (typeof document !== 'undefined') {
        document.body.classList.remove('mj-f-open');
      }
      st.hideSceneTimer = window.setTimeout(() => {
        if (sceneRef.current && !stateRef.current.on) {
          sceneRef.current.active = false;
        }
      }, 500);
    }
  }, [isVisible, isDone, progress, label]);

  const placement = computeFloatingIndicatorLayout({
    isBottomNavHidden,
    isKeyboardOpen,
    isCompactViewport,
    hasBottomRightGpsWidget: hasGpsWidget
  });

  const displayTitle = isDone
    ? 'Selesai ✓'
    : totalCount > 1
    ? `${label} (${totalCount})`
    : label;

  return (
    <div
      className={`mj-floating-indicator ${isVisible ? 'show' : ''} ${
        isDone ? 'done' : ''
      }`}
      role="status"
      aria-live="polite"
      aria-hidden={!isVisible}
      data-testid="floating-loading-indicator"
      data-placement={placement.mode}
      style={
        {
          '--mj-float-bottom': placement.bottomCss,
          ...(placement.topCss ? { top: placement.topCss } : {})
        } as React.CSSProperties
      }
    >
      <canvas ref={canvasRef} aria-hidden="true" />
      <div className="mj-f-text">
        <div className="mj-f-label">{displayTitle}</div>
        <div className="mj-f-sub">{displaySub}</div>
        <div className="mj-f-line">
          <span ref={fillRef} />
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          className="mj-f-close"
          onClick={onDismiss}
          aria-label="Sembunyikan indikator"
        >
          ×
        </button>
      )}
    </div>
  );
};
