import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { ErrorDetails, logSystemError } from '../services/errorSystem';
import { GlobalErrorAlert } from '../components/common/GlobalErrorAlert';
import { GlobalLoadingAnimation } from '../components/common/GlobalLoadingAnimation';
import {
  GlobalRefreshAnimation,
  type RefreshDisplayMode
} from '../components/common/GlobalRefreshAnimation';
import { FloatingLoadingIndicator } from '../components/common/FloatingLoadingIndicator';

export interface LoadingConfig {
  title?: string;
  subtitle?: string;
  fullScreen?: boolean;
  progressPercent?: number;
  statusMessage?: string;
}

export interface RefreshOptions {
  mode?: RefreshDisplayMode;
  steps?: string[];
  stayOpen?: boolean;
}

export interface FloatingLoadingEntry {
  key: string;
  label: string;
  count: number;
  startedAt: number;
  subLabel?: string;
}

export interface MoraJawsGlobalApi {
  loading: {
    show: (config?: LoadingConfig | string) => void;
    finish: () => void;
    hide: () => void;
    setProgress: (percent?: number) => void;
    setStatus: (message?: string) => void;
  };
  refresh: {
    show: (mode?: RefreshDisplayMode, message?: string, subMessage?: string) => void;
    hide: () => void;
  };
  floating: {
    show: (label?: string, subLabel?: string) => void;
    setProgress: (progress: number) => void;
    done: () => void;
    hide: () => void;
  };
}

declare global {
  interface Window {
    MoraJaws?: MoraJawsGlobalApi;
  }
}

const FLOATING_LEGACY_OP_KEY = '__operational_loading__';
const FLOATING_MANUAL_KEY = '__manual_floating__';

/**
 * Pure helper: increments or creates a ref-counted floating loading entry.
 */
export function upsertFloatingAction(
  prev: readonly FloatingLoadingEntry[],
  key: string,
  label: string,
  now: number = Date.now(),
  subLabel?: string
): FloatingLoadingEntry[] {
  const cleanKey = String(key || 'default').trim() || 'default';
  const cleanLabel = String(label || 'Memproses data...').trim() || 'Memproses data...';
  const existingIdx = prev.findIndex(item => item.key === cleanKey);
  if (existingIdx === -1) {
    return [
      ...prev,
      { key: cleanKey, label: cleanLabel, subLabel, count: 1, startedAt: now }
    ];
  }
  const next = [...prev];
  const current = next[existingIdx];
  next[existingIdx] = {
    ...current,
    label: cleanLabel,
    subLabel: subLabel !== undefined ? subLabel : current.subLabel,
    count: current.count + 1
  };
  return next;
}

/**
 * Pure helper: decrements ref-count (or removes entry when count reaches 0).
 */
export function removeFloatingActionByKey(
  prev: readonly FloatingLoadingEntry[],
  key: string
): FloatingLoadingEntry[] {
  const cleanKey = String(key || 'default').trim() || 'default';
  const existingIdx = prev.findIndex(item => item.key === cleanKey);
  if (existingIdx === -1) return [...prev];
  const current = prev[existingIdx];
  if (current.count > 1) {
    const next = [...prev];
    next[existingIdx] = { ...current, count: current.count - 1 };
    return next;
  }
  return prev.filter(item => item.key !== cleanKey);
}

/**
 * Pure helper: returns the latest active floating action to render cleanly.
 */
export function resolveActiveFloatingAction(
  entries: readonly FloatingLoadingEntry[]
): FloatingLoadingEntry | null {
  if (!entries || entries.length === 0) return null;
  return entries[entries.length - 1];
}

/**
 * Pure helper: decides safe floating loading placement so it never overlaps
 * Bottom Navigation, open soft keyboard, top-right Toasts, or bottom-right GPS widget.
 */
export function computeFloatingLoadingPlacement(params: {
  isBottomNavHidden: boolean;
  isKeyboardOpen: boolean;
  isCompactViewport: boolean;
}): 'top-center' | 'bottom-above-nav' | 'bottom-edge' {
  if (params.isKeyboardOpen && params.isCompactViewport) return 'top-center';
  if (!params.isBottomNavHidden && params.isCompactViewport) return 'bottom-above-nav';
  return 'bottom-edge';
}

interface AnimationContextType {
  // Global Error Alert Modal
  showGlobalError: (details: ErrorDetails) => void;
  closeGlobalError: () => void;
  activeError: ErrorDetails | null;

  // Global Loading System (Hero Space Loader)
  isLoading: boolean;
  isFinishingLoading: boolean;
  loadingConfig: LoadingConfig;
  startLoading: (config?: LoadingConfig | string) => void;
  stopLoading: (options?: { immediate?: boolean }) => void;
  setLoadingProgress: (percent?: number) => void;
  setLoadingStatus: (message?: string) => void;

  // Global Refresh Animation (Overlay + Top Banner Space Loader)
  isRefreshing: boolean;
  refreshMode: RefreshDisplayMode;
  refreshDone: boolean;
  refreshMessage: { message: string; subMessage: string; steps?: string[] };
  triggerRefresh: (
    action?: () => Promise<void> | void,
    message?: string,
    subMessage?: string,
    options?: RefreshOptions
  ) => Promise<void>;
  dismissRefresh: () => void;

  // Compact Floating Loading Indicator (Micro Space Pill, Ref-Counted + Progress)
  floatingActions: FloatingLoadingEntry[];
  activeFloatingAction: FloatingLoadingEntry | null;
  startFloatingLoading: (key: string, label: string, subLabel?: string) => () => void;
  stopFloatingLoading: (key: string) => void;
  setFloatingProgress: (progress: number) => void;
  markFloatingDone: () => void;
  hideFloatingLoading: () => void;
  withFloatingLoading: <T>(
    key: string,
    label: string,
    task: () => Promise<T>,
    subLabel?: string
  ) => Promise<T>;
}

const AnimationContext = createContext<AnimationContextType | undefined>(undefined);

export const AnimationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Error state
  const [activeError, setActiveError] = useState<ErrorDetails | null>(null);

  // Global Loading state (Hero mode)
  const [isLoading, setIsLoading] = useState(false);
  const [isFinishingLoading, setIsFinishingLoading] = useState(false);
  const [loadingConfig, setLoadingConfig] = useState<LoadingConfig>({
    title: 'MoraJaws',
    subtitle: 'Synchronizing Session',
    fullScreen: true
  });

  // Compact floating loading queue (ref-counted by action key) + done hold state
  const [floatingActions, setFloatingActions] = useState<FloatingLoadingEntry[]>([]);
  const [floatingProgress, setFloatingProgressState] = useState<number | undefined>(undefined);
  const [floatingDoneSnapshot, setFloatingDoneSnapshot] = useState<{
    label: string;
    subLabel?: string;
  } | null>(null);

  // Global Refresh state (Overlay + Banner mode)
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshMode, setRefreshMode] = useState<RefreshDisplayMode>('overlay');
  const [refreshDone, setRefreshDone] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState<{
    message: string;
    subMessage: string;
    steps?: string[];
  }>({
    message: 'Refreshing data...',
    subMessage: 'Menyelaraskan data Work Order & Schedule'
  });

  const isLoadingRef = useRef(false);
  const finishFailsafeTimerRef = useRef<number | null>(null);
  const refreshDoneTimerRef = useRef<number | null>(null);
  const refreshRunIdRef = useRef(0);
  const floatingDoneTimerRef = useRef<number | null>(null);
  const lastFloatingEntryRef = useRef<FloatingLoadingEntry | null>(null);

  const emitEventSound = (event: 'loading' | 'ready' | 'error') => {
    try {
      window.dispatchEvent(
        new CustomEvent('morajaws:event-sound', {
          detail: { event }
        })
      );
    } catch {}
  };

  useEffect(() => {
    return () => {
      if (finishFailsafeTimerRef.current !== null) {
        window.clearTimeout(finishFailsafeTimerRef.current);
      }
      if (refreshDoneTimerRef.current !== null) {
        window.clearTimeout(refreshDoneTimerRef.current);
      }
      if (floatingDoneTimerRef.current !== null) {
        window.clearTimeout(floatingDoneTimerRef.current);
      }
    };
  }, []);

  const showGlobalError = useCallback((details: ErrorDetails) => {
    setActiveError(details);
    emitEventSound('error');
    logSystemError(details).catch(() => {});
  }, []);

  const closeGlobalError = useCallback(() => {
    setActiveError(null);
  }, []);

  const clearFloatingDoneHold = useCallback(() => {
    if (floatingDoneTimerRef.current !== null) {
      window.clearTimeout(floatingDoneTimerRef.current);
      floatingDoneTimerRef.current = null;
    }
    setFloatingDoneSnapshot(null);
  }, []);

  const triggerFloatingDoneHold = useCallback(
    (snapshot: FloatingLoadingEntry | null) => {
      if (!snapshot) return;
      if (floatingDoneTimerRef.current !== null) {
        window.clearTimeout(floatingDoneTimerRef.current);
      }
      setFloatingDoneSnapshot({ label: snapshot.label, subLabel: snapshot.subLabel });
      floatingDoneTimerRef.current = window.setTimeout(() => {
        setFloatingDoneSnapshot(null);
        setFloatingProgressState(undefined);
        floatingDoneTimerRef.current = null;
      }, 950);
    },
    []
  );

  const stopFloatingLoading = useCallback(
    (key: string) => {
      setFloatingActions(prev => {
        const next = removeFloatingActionByKey(prev, key);
        if (prev.length > 0 && next.length === 0) {
          const finished = prev.find(e => e.key === key) || prev[prev.length - 1];
          lastFloatingEntryRef.current = finished;
          queueMicrotask(() => triggerFloatingDoneHold(finished));
        }
        return next;
      });
    },
    [triggerFloatingDoneHold]
  );

  const startFloatingLoading = useCallback(
    (key: string, label: string, subLabel?: string): (() => void) => {
      clearFloatingDoneHold();
      setFloatingProgressState(undefined);
      setFloatingActions(prev => upsertFloatingAction(prev, key, label, Date.now(), subLabel));
      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        stopFloatingLoading(key);
      };
    },
    [clearFloatingDoneHold, stopFloatingLoading]
  );

  const withFloatingLoading = useCallback(
    async <T,>(
      key: string,
      label: string,
      task: () => Promise<T>,
      subLabel?: string
    ): Promise<T> => {
      const stop = startFloatingLoading(key, label, subLabel);
      try {
        return await task();
      } finally {
        stop();
      }
    },
    [startFloatingLoading]
  );

  const setFloatingProgress = useCallback((progress: number) => {
    setFloatingProgressState(Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0)));
  }, []);

  const markFloatingDone = useCallback(() => {
    setFloatingProgressState(1);
    setFloatingActions(prev => {
      const target = prev[prev.length - 1] || lastFloatingEntryRef.current;
      if (target) {
        queueMicrotask(() => triggerFloatingDoneHold(target));
      }
      return [];
    });
  }, [triggerFloatingDoneHold]);

  const hideFloatingLoading = useCallback(() => {
    clearFloatingDoneHold();
    setFloatingProgressState(undefined);
    setFloatingActions([]);
  }, [clearFloatingDoneHold]);

  const finalizeLoadingOverlay = useCallback(() => {
    if (finishFailsafeTimerRef.current !== null) {
      window.clearTimeout(finishFailsafeTimerRef.current);
      finishFailsafeTimerRef.current = null;
    }
    setIsFinishingLoading(false);
    setIsLoading(false);
  }, []);

  const startLoading = useCallback((config?: LoadingConfig | string) => {
    if (finishFailsafeTimerRef.current !== null) {
      window.clearTimeout(finishFailsafeTimerRef.current);
      finishFailsafeTimerRef.current = null;
    }

    const resolved: LoadingConfig =
      typeof config === 'string'
        ? {
            title: config,
            subtitle: 'Mohon tunggu, memproses data...',
            fullScreen: false
          }
        : config
        ? {
            title: config.title || 'MoraJaws',
            subtitle: config.subtitle || 'Synchronizing Session',
            fullScreen: config.fullScreen === true,
            progressPercent: config.progressPercent,
            statusMessage: config.statusMessage
          }
        : {
            title: 'MoraJaws',
            subtitle: 'Synchronizing Session',
            fullScreen: true
          };

    setLoadingConfig(resolved);
    if (!isLoadingRef.current) {
      isLoadingRef.current = true;
      emitEventSound('loading');
    }

    if (resolved.fullScreen) {
      setIsFinishingLoading(false);
      setIsLoading(true);
    } else {
      const shortLabel = (resolved.title || 'Memproses data...')
        .replace(/\.{3}$/, '')
        .trim();
      clearFloatingDoneHold();
      setFloatingActions(prev =>
        upsertFloatingAction(
          prev.filter(item => item.key !== FLOATING_LEGACY_OP_KEY),
          FLOATING_LEGACY_OP_KEY,
          shortLabel ? `${shortLabel}...` : 'Memproses data...',
          Date.now(),
          resolved.subtitle
        )
      );
    }
  }, [clearFloatingDoneHold]);

  const stopLoading = useCallback(
    (options?: { immediate?: boolean }) => {
      if (isLoadingRef.current) {
        isLoadingRef.current = false;
        emitEventSound('ready');
      }
      setFloatingActions(prev => prev.filter(item => item.key !== FLOATING_LEGACY_OP_KEY));

      if (!isLoading) return;

      if (options?.immediate) {
        finalizeLoadingOverlay();
        return;
      }

      setIsFinishingLoading(true);
      if (finishFailsafeTimerRef.current !== null) {
        window.clearTimeout(finishFailsafeTimerRef.current);
      }
      // Guarantee overlay closes even if tab is backgrounded and rAF slows down
      finishFailsafeTimerRef.current = window.setTimeout(() => {
        finalizeLoadingOverlay();
      }, 2400);
    },
    [finalizeLoadingOverlay, isLoading]
  );

  const setLoadingProgress = useCallback((percent?: number) => {
    setLoadingConfig(prev => ({ ...prev, progressPercent: percent }));
  }, []);

  const setLoadingStatus = useCallback((message?: string) => {
    setLoadingConfig(prev => ({ ...prev, statusMessage: message }));
  }, []);

  const dismissRefresh = useCallback(() => {
    if (refreshDoneTimerRef.current !== null) {
      window.clearTimeout(refreshDoneTimerRef.current);
      refreshDoneTimerRef.current = null;
    }
    refreshRunIdRef.current += 1;
    setRefreshDone(false);
    setIsRefreshing(false);
  }, []);

  const finishManualRefresh = useCallback(() => {
    const runId = ++refreshRunIdRef.current;
    setRefreshDone(true);
    if (refreshDoneTimerRef.current !== null) {
      window.clearTimeout(refreshDoneTimerRef.current);
    }
    refreshDoneTimerRef.current = window.setTimeout(() => {
      if (refreshRunIdRef.current === runId) {
        setIsRefreshing(false);
        setRefreshDone(false);
        refreshDoneTimerRef.current = null;
      }
    }, 900);
  }, []);

  const triggerRefresh = useCallback(
    async (
      action?: () => Promise<void> | void,
      message: string = 'Refreshing data...',
      subMessage: string = 'Menyelaraskan data Work Order & Schedule',
      options?: RefreshOptions
    ) => {
      const runId = ++refreshRunIdRef.current;
      if (refreshDoneTimerRef.current !== null) {
        window.clearTimeout(refreshDoneTimerRef.current);
        refreshDoneTimerRef.current = null;
      }

      const conciseLabel =
        message.replace(/^[A-Z0-9\s\-]{12,}$/, s =>
          s.charAt(0) + s.slice(1).toLowerCase()
        ) || 'Refreshing data...';

      setRefreshMode(options?.mode || 'overlay');
      setRefreshMessage({
        message: conciseLabel,
        subMessage,
        steps: options?.steps
      });
      setRefreshDone(false);
      setIsRefreshing(true);

      try {
        if (action) {
          await Promise.resolve(action());
        }
        if (options?.stayOpen) return;

        if (refreshRunIdRef.current === runId) {
          setRefreshDone(true);
          refreshDoneTimerRef.current = window.setTimeout(() => {
            if (refreshRunIdRef.current === runId) {
              setIsRefreshing(false);
              setRefreshDone(false);
              refreshDoneTimerRef.current = null;
            }
          }, 900);
        }
      } catch (err) {
        if (refreshRunIdRef.current === runId) {
          setRefreshDone(false);
          setIsRefreshing(false);
        }
        throw err;
      }
    },
    []
  );

  // Register window.MoraJaws public API pointing cleanly to live context actions
  const apiRef = useRef<{
    startLoading: typeof startLoading;
    stopLoading: typeof stopLoading;
    setLoadingProgress: typeof setLoadingProgress;
    setLoadingStatus: typeof setLoadingStatus;
    triggerRefresh: typeof triggerRefresh;
    finishManualRefresh: typeof finishManualRefresh;
    startFloatingLoading: typeof startFloatingLoading;
    setFloatingProgress: typeof setFloatingProgress;
    markFloatingDone: typeof markFloatingDone;
    hideFloatingLoading: typeof hideFloatingLoading;
  }>({
    startLoading,
    stopLoading,
    setLoadingProgress,
    setLoadingStatus,
    triggerRefresh,
    finishManualRefresh,
    startFloatingLoading,
    setFloatingProgress,
    markFloatingDone,
    hideFloatingLoading
  });

  apiRef.current = {
    startLoading,
    stopLoading,
    setLoadingProgress,
    setLoadingStatus,
    triggerRefresh,
    finishManualRefresh,
    startFloatingLoading,
    setFloatingProgress,
    markFloatingDone,
    hideFloatingLoading
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const api: MoraJawsGlobalApi = {
      loading: {
        show: config => {
          if (typeof config === 'string') {
            apiRef.current.startLoading({ fullScreen: true, title: config });
          } else {
            apiRef.current.startLoading({ fullScreen: true, ...config });
          }
        },
        finish: () => apiRef.current.stopLoading({ immediate: false }),
        hide: () => apiRef.current.stopLoading({ immediate: true }),
        setProgress: pct => apiRef.current.setLoadingProgress(pct),
        setStatus: msg => apiRef.current.setLoadingStatus(msg)
      },
      refresh: {
        show: (mode = 'overlay', msg, sub) => {
          void apiRef.current.triggerRefresh(undefined, msg, sub, {
            mode,
            stayOpen: true
          });
        },
        hide: () => apiRef.current.finishManualRefresh()
      },
      floating: {
        show: (label = 'Memproses data...', subLabel) => {
          apiRef.current.startFloatingLoading(FLOATING_MANUAL_KEY, label, subLabel);
        },
        setProgress: progress => apiRef.current.setFloatingProgress(progress),
        done: () => apiRef.current.markFloatingDone(),
        hide: () => apiRef.current.hideFloatingLoading()
      }
    };
    window.MoraJaws = api;
    return () => {
      if (window.MoraJaws === api) {
        delete window.MoraJaws;
      }
    };
  }, []);

  const activeFloatingAction = resolveActiveFloatingAction(floatingActions);
  const isFloatingVisible = Boolean(activeFloatingAction || floatingDoneSnapshot);
  const floatingLabel =
    activeFloatingAction?.label || floatingDoneSnapshot?.label || 'Memproses data...';
  const floatingSub =
    activeFloatingAction?.subLabel ||
    floatingDoneSnapshot?.subLabel ||
    'Proses berjalan di latar belakang';
  const isFloatingDone = Boolean(!activeFloatingAction && floatingDoneSnapshot);

  return (
    <AnimationContext.Provider
      value={{
        showGlobalError,
        closeGlobalError,
        activeError,
        isLoading,
        isFinishingLoading,
        loadingConfig,
        startLoading,
        stopLoading,
        setLoadingProgress,
        setLoadingStatus,
        isRefreshing,
        refreshMode,
        refreshDone,
        refreshMessage,
        triggerRefresh,
        dismissRefresh,
        floatingActions,
        activeFloatingAction,
        startFloatingLoading,
        stopFloatingLoading,
        setFloatingProgress,
        markFloatingDone,
        hideFloatingLoading,
        withFloatingLoading
      }}
    >
      {children}

      {/* Komponen 1: Global Loading Hero Space Overlay */}
      <GlobalLoadingAnimation
        isOpen={isLoading && loadingConfig.fullScreen === true}
        fullScreen={true}
        title={loadingConfig.title}
        subtitle={loadingConfig.subtitle}
        progressPercent={loadingConfig.progressPercent}
        statusMessage={loadingConfig.statusMessage}
        isFinishing={isFinishingLoading}
        onFinishComplete={finalizeLoadingOverlay}
        onDismiss={() => stopLoading({ immediate: true })}
      />

      {/* Komponen 2: Global Refresh (Overlay & Top Slide-Down Banner) */}
      <GlobalRefreshAnimation
        isVisible={isRefreshing}
        mode={refreshMode}
        isDone={refreshDone}
        message={refreshMessage.message}
        subMessage={refreshMessage.subMessage}
        steps={refreshMessage.steps}
        onDismiss={dismissRefresh}
      />

      {/* Komponen 3: Compact Space Floating Indicator */}
      <FloatingLoadingIndicator
        isVisible={isFloatingVisible}
        label={floatingLabel}
        subLabel={floatingSub}
        progress={floatingProgress}
        isDone={isFloatingDone}
        totalCount={floatingActions.length}
        onDismiss={hideFloatingLoading}
      />

      {/* Global Error Alert Modal */}
      <GlobalErrorAlert
        error={activeError}
        isOpen={Boolean(activeError)}
        onClose={closeGlobalError}
      />
    </AnimationContext.Provider>
  );
};

export const useAnimation = (): AnimationContextType => {
  const context = useContext(AnimationContext);
  if (!context) {
    throw new Error('useAnimation must be used within an AnimationProvider');
  }
  return context;
};
