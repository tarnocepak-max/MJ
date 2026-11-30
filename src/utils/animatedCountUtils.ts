export function parseNumericCount(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const normalized = String(value).replace(/,/g, '').trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function easeOutCubic(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return 1 - Math.pow(1 - clamped, 3);
}

export function interpolateCount(from: number, to: number, rawProgress: number): number {
  if (!Number.isFinite(from) || !Number.isFinite(to)) {
    return Number.isFinite(to) ? to : 0;
  }
  if (from === to) return to;
  const eased = easeOutCubic(rawProgress);
  return from + (to - from) * eased;
}

export interface FormatAnimatedCountOptions {
  decimals?: number;
  formatNumber?: boolean;
  locale?: string;
  padStartZero?: number;
  prefix?: string;
  suffix?: string;
}

export function formatAnimatedCountValue(
  value: number,
  options: FormatAnimatedCountOptions = {}
): string {
  const {
    decimals = 0,
    formatNumber = true,
    locale = 'id-ID',
    padStartZero = 0,
    prefix = '',
    suffix = ''
  } = options;

  const safeDecimals = Math.max(0, Math.min(6, Math.floor(decimals)));
  const factor = Math.pow(10, safeDecimals);
  const rounded = safeDecimals === 0 ? Math.round(value) : Math.round(value * factor) / factor;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;

  let formatted: string;
  if (padStartZero > 0 && safeDecimals === 0 && normalized >= 0) {
    formatted = String(Math.round(normalized)).padStart(padStartZero, '0');
  } else if (formatNumber) {
    try {
      formatted = new Intl.NumberFormat(locale, {
        minimumFractionDigits: safeDecimals,
        maximumFractionDigits: safeDecimals
      }).format(normalized);
    } catch {
      formatted = safeDecimals > 0 ? normalized.toFixed(safeDecimals) : String(normalized);
    }
  } else {
    formatted = safeDecimals > 0 ? normalized.toFixed(safeDecimals) : String(normalized);
  }

  return `${prefix}${formatted}${suffix}`;
}
