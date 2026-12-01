import React, { useEffect, useRef, useState } from 'react';
import {
  SpaceScene,
  clamp,
  lerp,
  resolvePhaseLabel,
  spaceLoop,
  spaceSettings
} from './animations/SpaceScene';

export interface GlobalLoadingAnimationProps {
  isOpen?: boolean;
  fullScreen?: boolean;
  title?: string;
  subtitle?: string;
  progressPercent?: number;
  statusMessage?: string;
  isFinishing?: boolean;
  onFinishComplete?: () => void;
  onDismiss?: () => void;
  className?: string;
}

const DEFAULT_MESSAGES: ReadonlyArray<[number, string]> = [
  [0, 'Menyiapkan ruang kerja antariksa...'],
  [18, 'Menyalakan mesin pendorong...'],
  [38, 'Memuat modul inti MoraJaws...'],
  [58, 'Menyinkronkan orbit data...'],
  [78, 'Menyiapkan antarmuka operasional...'],
  [92, 'Hampir sampai...']
];

const HERO_DURATION_SEC = 6.5;

export const GlobalLoadingAnimation: React.FC<GlobalLoadingAnimationProps> = ({
  isOpen = true,
  fullScreen = true,
  title = 'MoraJaws',
  subtitle = 'Synchronizing Session',
  progressPercent,
  statusMessage,
  isFinishing = false,
  onFinishComplete,
  onDismiss,
  className = ''
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pillBarRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<HTMLSpanElement | null>(null);
  const pctRef = useRef<HTMLElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<SpaceScene | null>(null);

  const [displayStatus, setDisplayStatus] = useState<string>(
    statusMessage || DEFAULT_MESSAGES[0][1]
  );
  const [isSwapping, setIsSwapping] = useState(false);

  const stateRef = useRef<{
    open: boolean;
    finishing: boolean;
    phaseState: 'idle' | 'loading' | 'finishing' | 'done';
    progress: number;
    elapsed: number;
    barW: number;
    msg: string;
    boostTimer: number | null;
    closeTimer: number | null;
    swapTimer: number | null;
    hideSceneTimer: number | null;
  }>({
    open: false,
    finishing: false,
    phaseState: 'idle',
    progress: 0,
    elapsed: 0,
    barW: 360,
    msg: statusMessage || DEFAULT_MESSAGES[0][1],
    boostTimer: null,
    closeTimer: null,
    swapTimer: null,
    hideSceneTimer: null
  });

  const externalProgressRef = useRef<number | undefined>(progressPercent);
  externalProgressRef.current = progressPercent;

  const externalStatusRef = useRef<string | undefined>(statusMessage);
  externalStatusRef.current = statusMessage;

  const onFinishCompleteRef = useRef(onFinishComplete);
  onFinishCompleteRef.current = onFinishComplete;

  const clearTimers = () => {
    const st = stateRef.current;
    if (st.boostTimer !== null) window.clearTimeout(st.boostTimer);
    if (st.closeTimer !== null) window.clearTimeout(st.closeTimer);
    if (st.swapTimer !== null) window.clearTimeout(st.swapTimer);
    if (st.hideSceneTimer !== null) window.clearTimeout(st.hideSceneTimer);
    st.boostTimer = null;
    st.closeTimer = null;
    st.swapTimer = null;
    st.hideSceneTimer = null;
  };

  const commitStatus = (nextText: string, instant = false) => {
    const st = stateRef.current;
    if (nextText === st.msg && !instant) return;
    st.msg = nextText;
    if (st.swapTimer !== null) {
      window.clearTimeout(st.swapTimer);
      st.swapTimer = null;
    }
    if (instant) {
      setIsSwapping(false);
      setDisplayStatus(nextText);
      return;
    }
    setIsSwapping(true);
    st.swapTimer = window.setTimeout(() => {
      setDisplayStatus(nextText);
      setIsSwapping(false);
      st.swapTimer = null;
    }, 220);
  };

  const syncBarDom = () => {
    const st = stateRef.current;
    const p = clamp(st.progress, 0, 100);
    const pct = Math.floor(p);

    if (fillRef.current) {
      fillRef.current.style.clipPath = `inset(0 ${100 - p}% 0 0 round 99px)`;
    }
    if (headRef.current) {
      headRef.current.style.transform = `translateX(${(st.barW * p) / 100}px)`;
      headRef.current.style.opacity = p > 0.5 && p < 100 ? '1' : '0';
    }
    if (pctRef.current) {
      pctRef.current.textContent = `${pct}%`;
    }
    if (barRef.current) {
      barRef.current.setAttribute('aria-valuenow', String(pct));
    }
    if (phaseRef.current) {
      const heroT = sceneRef.current?.t ?? 0;
      phaseRef.current.textContent = resolvePhaseLabel(heroT, st.phaseState);
    }
  };

  // Mount Canvas SpaceScene + ResizeObserver for pillBar + shared rAF tick subscription
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new SpaceScene(canvas, 'hero');
    sceneRef.current = scene;
    const unregScene = spaceLoop.registerScene(scene);

    let barRo: ResizeObserver | null = null;
    if (pillBarRef.current && typeof ResizeObserver !== 'undefined') {
      const updateBarW = () => {
        if (pillBarRef.current) {
          stateRef.current.barW = Math.max(0, pillBarRef.current.clientWidth - 8);
        }
      };
      updateBarW();
      barRo = new ResizeObserver(updateBarW);
      barRo.observe(pillBarRef.current);
    }

    const unsubTick = spaceLoop.subscribeTick(dt => {
      const st = stateRef.current;
      if (!st.open || st.phaseState === 'done') return;

      st.elapsed += dt;
      const extPct = externalProgressRef.current;

      if (st.phaseState === 'loading') {
        if (typeof extPct === 'number' && Number.isFinite(extPct)) {
          const target = clamp(extPct, 0, 100);
          st.progress = Math.max(st.progress, lerp(st.progress, target, 1 - Math.exp(-dt * 9)));
        } else {
          // Organic curve matching reference: brisk arrival, gentle cruise up to 92% awaiting completion
          const k = clamp(st.elapsed / HERO_DURATION_SEC);
          const curve = k + Math.sin(k * Math.PI * 4) * 0.025;
          const target = Math.min(curve * 100, 92);
          st.progress = Math.max(st.progress, lerp(st.progress, target, 1 - Math.exp(-dt * 7)));
        }

        if (st.finishing || (typeof extPct === 'number' && extPct >= 100)) {
          st.phaseState = 'finishing';
        } else {
          const nextMsg =
            externalStatusRef.current ||
            DEFAULT_MESSAGES.filter(m => st.progress >= m[0]).pop()?.[1] ||
            DEFAULT_MESSAGES[0][1];
          commitStatus(nextMsg);
        }
      }

      if (st.phaseState === 'finishing') {
        st.progress = Math.min(100, st.progress + dt * Math.max(55, (100 - st.progress) * 4.5));
        if (st.progress >= 100) {
          st.phaseState = 'done';
          commitStatus('Siap meluncur!');
          const spd = Math.max(0.5, spaceSettings.speed);
          st.boostTimer = window.setTimeout(() => {
            if (sceneRef.current) {
              sceneRef.current.boost = 0;
            }
            st.closeTimer = window.setTimeout(() => {
              onFinishCompleteRef.current?.();
            }, Math.round(520 / spd));
          }, Math.round(320 / spd));
        }
      }

      syncBarDom();
    });

    return () => {
      barRo?.disconnect();
      unsubTick();
      unregScene();
      scene.dispose();
      sceneRef.current = null;
      clearTimers();
      if (typeof document !== 'undefined') {
        document.body.classList.remove('mj-g-open');
      }
      spaceLoop.setHeroCoversOverlay(false);
    };
  }, []);

  // React to open / finishing transitions
  useEffect(() => {
    const st = stateRef.current;
    const scene = sceneRef.current;

    if (isOpen) {
      if (!st.open) {
        clearTimers();
        st.open = true;
        st.finishing = isFinishing;
        st.phaseState = isFinishing ? 'finishing' : 'loading';
        st.progress = 0;
        st.elapsed = 0;
        if (scene) {
          scene.reset();
          scene.resize();
          scene.active = true;
        }
        spaceLoop.setHeroCoversOverlay(true);
        spaceLoop.wake();
        if (typeof document !== 'undefined') {
          document.body.classList.add('mj-g-open');
        }
        commitStatus(externalStatusRef.current || DEFAULT_MESSAGES[0][1], true);
        syncBarDom();
      } else {
        st.finishing = isFinishing;
        if (isFinishing && st.phaseState === 'loading') {
          st.phaseState = 'finishing';
        }
      }
    } else if (st.open) {
      st.open = false;
      st.finishing = false;
      st.phaseState = 'idle';
      clearTimers();
      spaceLoop.setHeroCoversOverlay(false);
      if (typeof document !== 'undefined') {
        document.body.classList.remove('mj-g-open');
      }
      st.hideSceneTimer = window.setTimeout(() => {
        if (sceneRef.current && !stateRef.current.open) {
          sceneRef.current.active = false;
        }
      }, 650);
    }
  }, [isOpen, isFinishing]);

  // Reflect explicit status updates when provided externally
  useEffect(() => {
    if (isOpen && statusMessage && stateRef.current.phaseState === 'loading') {
      commitStatus(statusMessage);
    }
  }, [isOpen, statusMessage]);

  const showBrandTitle = !title || title === 'LOADING APPLICATION...' || title === 'MoraJaws';

  return (
    <div
      className={`mj-global-loader ${isOpen ? 'show' : ''} ${
        fullScreen ? '' : 'rounded-2xl !position-relative !w-full !h-[420px]'
      } ${className}`}
      role="dialog"
      aria-modal={fullScreen ? 'true' : undefined}
      aria-hidden={!isOpen}
      aria-busy={isOpen}
      aria-label="Memuat MoraJaws"
      data-testid="global-loading-animation"
    >
      <canvas ref={canvasRef} aria-hidden="true" />

      {onDismiss && isOpen && (
        <div className="mj-g-tools">
          <button
            type="button"
            className="mj-load-chip"
            onClick={onDismiss}
            aria-label="Tutup tampilan pemuatan"
          >
            ✕
          </button>
        </div>
      )}

      <div className="mj-g-ui">
        <div className="mj-g-title">
          {showBrandTitle ? (
            <>
              <span>Mora</span>
              <span className="bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#38BDF8] dark:from-[#C084FC] dark:via-[#A855F7] dark:to-[#38BDF8] bg-clip-text text-transparent">
                Jaws
              </span>
            </>
          ) : (
            title
          )}
        </div>
        {subtitle && <div className="mj-g-subtitle">{subtitle}</div>}
        <div
          className={`mj-g-status ${isSwapping ? 'swap' : ''}`}
          aria-live="polite"
        >
          {displayStatus}
        </div>
        <div
          ref={barRef}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
        >
          <div ref={pillBarRef} className="mj-pill-bar">
            <div className="mj-pill-track">
              <div ref={fillRef} className="mj-pill-grad" />
            </div>
            <div ref={headRef} className="mj-pill-head" />
          </div>
        </div>
        <div className="mj-g-meta">
          <span ref={phaseRef}>Fase 1 · Meluncur dari jauh</span>
          <b ref={pctRef}>0%</b>
        </div>
      </div>
    </div>
  );
};
