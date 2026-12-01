import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { ErrorDetails, logSystemError } from '../services/errorSystem';
import { GlobalErrorAlert } from '../components/common/GlobalErrorAlert';
import { GlobalLoadingAnimation } from '../components/common/GlobalLoadingAnimation';
import { RocketLoadingToast } from '../components/common/animations/RocketLoadingToast';
import { useBottomNavVisibility } from '../hooks/useModalLayer';

export interface LoadingConfig {
  title?: string;
  subtitle?: string;
  fullScreen?: boolean;
}

export interface FloatingLoadingEntry {
  key: string;
  label: string;
  count: number;
  startedAt: number;
}

const FLOATING_REFRESH_KEY = '__global_refresh__';
const FLOATING_LEGACY_OP_KEY = '__operational_loading__';

/**
 * Pure helper: increments or creates a ref-counted floating loading entry.
 */
export function upsertFloatingAction(
  prev: readonly FloatingLoadingEntry[],
  key: string,
  label: string,
  now: number = Date.now()
): FloatingLoadingEntry[] {
  const cleanKey = String(key || 'default').trim() || 'default';
  const cleanLabel = String(label || 'Memproses data...').trim() || 'Memproses data...';
  const existingIdx = prev.findIndex(item => item.key === cleanKey);
  if (existingIdx === -1) {
    return [...prev, { key: cleanKey, label: cleanLabel, count: 1, startedAt: now }];
  }
  const next = [...prev];
  const current = next[existingIdx];
  next[existingIdx] = {
    ...current,
    label: cleanLabel,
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

  // Global Loading System (fullScreen reserved for auth boot; non-fullScreen uses Floating Loading)
  isLoading: boolean;
  loadingConfig: LoadingConfig;
  startLoading: (config?: LoadingConfig | string) => void;
  stopLoading: () => void;

  // Global Refresh Animation (non-blocking floating indicator)
  isRefreshing: boolean;
  refreshMessage: { message: string; subMessage: string };
  triggerRefresh: (
    action?: () => Promise<void> | void,
    message?: string,
    subMessage?: string
  ) => Promise<void>;

  // Compact Floating Loading Indicator (Scoped, Non-Blocking, Ref-Counted)
  floatingActions: FloatingLoadingEntry[];
  activeFloatingAction: FloatingLoadingEntry | null;
  startFloatingLoading: (key: string, label: string) => () => void;
  stopFloatingLoading: (key: string) => void;
  withFloatingLoading: <T>(key: string, label: string, task: () => Promise<T>) => Promise<T>;
}

const AnimationContext = createContext<AnimationContextType | undefined>(undefined);

const FloatingLoadingIndicator: React.FC<{
  activeAction: FloatingLoadingEntry | null;
  totalCount: number;
}> = ({ activeAction, totalCount }) => {
  const { isHidden: isBottomNavHidden, isKeyboardOpen } = useBottomNavVisibility();
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setIsCompactViewport(window.innerWidth < 1024);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (!activeAction) return null;

  const placement = computeFloatingLoadingPlacement({
    isBottomNavHidden,
    isKeyboardOpen,
    isCompactViewport
  });

  const positionClass =
    placement === 'top-center'
      ? 'top-[calc(env(safe-area-inset-top,0px)+14px)]'
      : placement === 'bottom-above-nav'
      ? 'bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+76px)]'
      : 'bottom-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-6';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="floating-loading-indicator"
      data-placement={placement}
      className={`fixed left-1/2 -translate-x-1/2 z-[11000] pointer-events-none select-none transition-[top,bottom,opacity,transform] duration-200 ease-out animate-in fade-in slide-in-from-bottom-2 ${positionClass}`}
    >
      <div className="mj-ios-toast rounded-full px-3.5 py-2 flex items-center gap-2.5 max-w-[min(calc(100vw-2rem),320px)]">
        <span className="w-5 h-5 rounded-full bg-[#261442]/12 dark:bg-[#261442]/90 border border-[#A380FE]/25 dark:border-[#A380FE]/40 flex items-center justify-center shrink-0">
          <RocketLoadingToast size="pill" />
        </span>
        <span className="text-[11.5px] font-semibold text-[var(--theme-text-primary)] dark:text-[#F3EAFF] truncate tracking-tight">
          {activeAction.label}
        </span>
        {totalCount > 1 && (
          <span className="px-1.5 py-0.5 rounded-full bg-[var(--theme-primary-soft)] dark:bg-[#35105E] text-[var(--theme-primary-deep)] dark:text-[#DAB9FF] font-mono text-[9.5px] font-bold tabular-nums shrink-0">
            {totalCount}
          </span>
        )}
      </div>
    </div>
  );
};

export const AnimationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Error state
  const [activeError, setActiveError] = useState<ErrorDetails | null>(null);

  // Loading state
  const [isLoading, setIsLoading] = useState(false);
  const [loadingConfig, setLoadingConfig] = useState<LoadingConfig>({
    title: 'LOADING APPLICATION...',
    subtitle: 'Synchronizing your workspace',
    fullScreen: true
  });

  // Compact floating loading queue (ref-counted by action key)
  const [floatingActions, setFloatingActions] = useState<FloatingLoadingEntry[]>([]);

  // Refresh state (kept for compatibility, rendered non-blockingly via FloatingLoadingIndicator)
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState({
    message: 'Menyinkronkan data...',
    subMessage: 'Menyelaraskan data Work Order & Schedule'
  });

  const isLoadingRef = useRef(false);

  const emitEventSound = (event: 'loading' | 'ready' | 'error') => {
    try {
      window.dispatchEvent(
        new CustomEvent('morajaws:event-sound', {
          detail: { event }
        })
      );
    } catch {}
  };

  const showGlobalError = useCallback((details: ErrorDetails) => {
    setActiveError(details);
    emitEventSound('error');
    // Asynchronously log incident to backend PostgreSQL without blocking user
    logSystemError(details).catch(() => {});
  }, []);

  const closeGlobalError = useCallback(() => {
    setActiveError(null);
  }, []);

  const stopFloatingLoading = useCallback((key: string) => {
    setFloatingActions(prev => removeFloatingActionByKey(prev, key));
  }, []);

  const startFloatingLoading = useCallback(
    (key: string, label: string): (() => void) => {
      setFloatingActions(prev => upsertFloatingAction(prev, key, label));
      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        setFloatingActions(prev => removeFloatingActionByKey(prev, key));
      };
    },
    []
  );

  const withFloatingLoading = useCallback(
    async <T,>(key: string, label: string, task: () => Promise<T>): Promise<T> => {
      const stop = startFloatingLoading(key, label);
      try {
        return await task();
      } finally {
        stop();
      }
    },
    [startFloatingLoading]
  );

  const startLoading = useCallback((config?: LoadingConfig | string) => {
    const resolved: LoadingConfig =
      typeof config === 'string'
        ? {
            title: config,
            subtitle: 'Mohon tunggu, memproses data...',
            fullScreen: false
          }
        : config
        ? {
            title: config.title || 'Memproses data...',
            subtitle: config.subtitle || 'Synchronizing your workspace',
            fullScreen: config.fullScreen === true
          }
        : {
            title: 'LOADING APPLICATION...',
            subtitle: 'Synchronizing your workspace',
            fullScreen: true
          };

    setLoadingConfig(resolved);
    if (!isLoadingRef.current) {
      isLoadingRef.current = true;
      emitEventSound('loading');
    }
    setIsLoading(true);

    if (!resolved.fullScreen) {
      const shortLabel = (resolved.title || 'Memproses data...')
        .replace(/\.{3}$/, '')
        .trim();
      setFloatingActions(prev =>
        upsertFloatingAction(
          prev.filter(item => item.key !== FLOATING_LEGACY_OP_KEY),
          FLOATING_LEGACY_OP_KEY,
          shortLabel ? `${shortLabel}...` : 'Memproses data...'
        )
      );
    }
  }, []);

  const stopLoading = useCallback(() => {
    if (isLoadingRef.current) {
      isLoadingRef.current = false;
      emitEventSound('ready');
    }
    setIsLoading(false);
    setFloatingActions(prev => prev.filter(item => item.key !== FLOATING_LEGACY_OP_KEY));
  }, []);

  const triggerRefresh = useCallback(
    async (
      action?: () => Promise<void> | void,
      message: string = 'Menyinkronkan data...',
      subMessage: string = 'Menyelaraskan data Work Order & Schedule'
    ) => {
      const conciseLabel =
        message.replace(/^[A-Z\s]{12,}$/, s =>
          s.charAt(0) + s.slice(1).toLowerCase()
        ) || 'Menyinkronkan data...';

      setRefreshMessage({ message: conciseLabel, subMessage });
      setIsRefreshing(true);
      const stop = startFloatingLoading(FLOATING_REFRESH_KEY, conciseLabel);

      try {
        if (action) {
          await Promise.resolve(action());
        }
      } finally {
        stop();
        setIsRefreshing(false);
      }
    },
    [startFloatingLoading]
  );

  const activeFloatingAction = resolveActiveFloatingAction(floatingActions);

  return (
    <AnimationContext.Provider
      value={{
        showGlobalError,
        closeGlobalError,
        activeError,
        isLoading,
        loadingConfig,
        startLoading,
        stopLoading,
        isRefreshing,
        refreshMessage,
        triggerRefresh,
        floatingActions,
        activeFloatingAction,
        startFloatingLoading,
        stopFloatingLoading,
        withFloatingLoading
      }}
    >
      {children}

      {/* Non-blocking compact floating loading indicator */}
      <FloatingLoadingIndicator
        activeAction={activeFloatingAction}
        totalCount={floatingActions.length}
      />

      {/* Fullscreen loading overlay reserved strictly for fullScreen auth/boot */}
      {isLoading && loadingConfig.fullScreen === true && (
        <GlobalLoadingAnimation
          fullScreen={true}
          title={loadingConfig.title}
          subtitle={loadingConfig.subtitle}
        />
      )}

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
