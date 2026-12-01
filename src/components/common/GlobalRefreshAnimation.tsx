import React, { useEffect, useRef, useState } from 'react';
import { SpaceScene, spaceLoop } from './animations/SpaceScene';

export type RefreshDisplayMode = 'overlay' | 'banner';

export interface GlobalRefreshAnimationProps {
  isVisible: boolean;
  mode?: RefreshDisplayMode;
  isDone?: boolean;
  message?: string;
  subMessage?: string;
  steps?: string[];
  onDismiss?: () => void;
}

const DEFAULT_REFRESH_STEPS = [
  'Menghubungkan ke server',
  'Mengambil data terbaru',
  'Menggabungkan perubahan',
  'Memperbarui tampilan'
];

export const GlobalRefreshAnimation: React.FC<GlobalRefreshAnimationProps> = ({
  isVisible,
  mode = 'overlay',
  isDone = false,
  message = 'Refreshing data...',
  subMessage,
  steps,
  onDismiss
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<SpaceScene | null>(null);
  const [liveSubText, setLiveSubText] = useState<string>(
    subMessage || DEFAULT_REFRESH_STEPS[0]
  );

  const stateRef = useRef<{
    on: boolean;
    done: boolean;
    t: number;
    hideSceneTimer: number | null;
    steps: string[];
  }>({
    on: false,
    done: false,
    t: 0,
    hideSceneTimer: null,
    steps: DEFAULT_REFRESH_STEPS
  });

  stateRef.current.steps =
    steps && steps.length > 0
      ? steps
      : subMessage
      ? [subMessage, ...DEFAULT_REFRESH_STEPS.slice(1)]
      : DEFAULT_REFRESH_STEPS;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new SpaceScene(canvas, 'mini');
    sceneRef.current = scene;
    const unregScene = spaceLoop.registerScene(scene);

    const unsubTick = spaceLoop.subscribeTick(dt => {
      const st = stateRef.current;
      if (!st.on || st.done) return;
      st.t += dt;
      const list = st.steps;
      const idx = Math.floor(st.t / 1.8) % list.length;
      const dots = '.'.repeat(1 + (Math.floor(st.t * 2.5) % 3));
      const cleanBase = list[idx].replace(/\.+$/, '');
      const next = `${cleanBase}${dots}`;
      setLiveSubText(prev => (prev === next ? prev : next));
    });

    return () => {
      if (stateRef.current.hideSceneTimer !== null) {
        window.clearTimeout(stateRef.current.hideSceneTimer);
      }
      unsubTick();
      unregScene();
      scene.dispose();
      sceneRef.current = null;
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
      if (!st.on) {
        st.t = 0;
      }
      st.on = true;
      st.done = isDone;
      if (scene) {
        scene.resize();
        scene.active = true;
      }
      spaceLoop.wake();
      if (isDone) {
        setLiveSubText('Semua perubahan sudah sinkron');
      } else {
        setLiveSubText(st.steps[0]);
      }
    } else {
      st.on = false;
      st.done = false;
      st.hideSceneTimer = window.setTimeout(() => {
        if (sceneRef.current && !stateRef.current.on) {
          sceneRef.current.active = false;
        }
      }, 500);
    }
  }, [isVisible, isDone, mode]);

  const titleText = isDone ? 'Data diperbarui' : message;
  const isBanner = mode === 'banner';

  return (
    <div
      className={`mj-global-refresh ${isBanner ? 'banner' : ''} ${
        isVisible ? 'show' : ''
      } ${isDone ? 'done' : ''}`}
      role="status"
      aria-live="polite"
      aria-hidden={!isVisible}
      data-testid="global-refresh-animation"
      data-refresh-mode={mode}
    >
      <div className="mj-r-card">
        <canvas ref={canvasRef} aria-hidden="true" />
        <div className="mj-r-body">
          <div className="mj-r-title">{titleText}</div>
          <div className="mj-r-sub">{liveSubText}</div>
          <div className="mj-indet" />
          {!isBanner && onDismiss && !isDone && (
            <button
              type="button"
              className="mj-load-chip"
              onClick={onDismiss}
            >
              Sembunyikan
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
