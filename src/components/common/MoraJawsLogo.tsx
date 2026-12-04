import React from 'react';

export type MoraJawsLogoVariant = 'full' | 'symbol' | 'monochrome';
export type MoraJawsLogoTheme = 'auto' | 'light' | 'dark';
export type MoraJawsLogoTone = 'default' | 'light' | 'dark';

export interface MoraJawsLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
  variant?: MoraJawsLogoVariant;
  theme?: MoraJawsLogoTheme;
  tone?: MoraJawsLogoTone;
  showText?: boolean;
  showSubtitle?: boolean;
  textSubtitle?: string;
  showPoweredBy?: boolean;
  isRotating?: boolean;
  animated?: boolean;
  withGlow?: boolean;
  layout?: 'horizontal' | 'stacked';
  className?: string;
}

const SIZE_MAP: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', number> = {
  xs: 22,
  sm: 30,
  md: 42,
  lg: 60,
  xl: 76
};

export const MoraJawsLogo: React.FC<MoraJawsLogoProps> = ({
  size = 'md',
  variant,
  theme = 'auto',
  tone = 'default',
  showText = false,
  showSubtitle = false,
  textSubtitle,
  showPoweredBy = false,
  isRotating = false,
  animated = false,
  withGlow = true,
  layout = 'horizontal',
  className = ''
}) => {
  const uniqueId = React.useId().replace(/:/g, '');
  const resolvedVariant: MoraJawsLogoVariant = variant ?? (showText ? 'full' : 'symbol');
  const symbolSize = typeof size === 'number' ? size : SIZE_MAP[size] ?? 42;
  const shouldShowWordmark = resolvedVariant === 'full' || (resolvedVariant === 'monochrome' && showText);
  const isMono = resolvedVariant === 'monochrome';

  const monoColor =
    tone === 'light'
      ? '#FFFFFF'
      : tone === 'dark'
      ? '#261442'
      : theme === 'dark'
      ? '#FFFFFF'
      : theme === 'light'
      ? '#261442'
      : 'currentColor';

  const moraTextColorClass = isMono
    ? ''
    : theme === 'dark'
    ? 'text-white'
    : theme === 'light'
    ? 'text-[#261442]'
    : 'text-[#261442] dark:text-white';

  const subtitleTextColorClass = isMono
    ? 'opacity-80'
    : theme === 'dark'
    ? 'text-[#CBD5E1]'
    : theme === 'light'
    ? 'text-[#81758F]'
    : 'text-[#81758F] dark:text-[#CBD5E1]';

  const jawsGradientStyle: React.CSSProperties = isMono
    ? {}
    : theme === 'dark'
    ? {
        backgroundImage: 'linear-gradient(135deg, #C084FC 0%, #60A5FA 52%, #F472B6 100%)'
      }
    : {
        backgroundImage: 'linear-gradient(135deg, #7135B5 0%, #2563EB 54%, #D946EF 100%)'
      };

  const wordmarkSizeClass =
    symbolSize >= 70
      ? 'text-3xl sm:text-[34px]'
      : symbolSize >= 56
      ? 'text-2xl sm:text-[28px]'
      : symbolSize >= 38
      ? 'text-lg sm:text-xl'
      : 'text-sm sm:text-base';

  const subtitleSizeClass =
    symbolSize >= 56 ? 'text-[11px] sm:text-xs tracking-[0.14em]' : 'text-[9.5px] tracking-[0.12em]';

  const renderSymbolSvg = () => (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{
        width: symbolSize,
        height: symbolSize
      }}
    >
      {withGlow && !isMono && (
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-2xl blur-md opacity-70 pointer-events-none transition-opacity duration-300"
          style={{
            background:
              'radial-gradient(circle at 28% 30%, rgba(139, 92, 246, 0.44) 0%, rgba(37, 99, 235, 0.30) 44%, rgba(217, 70, 239, 0.24) 72%, transparent 86%)',
            transform: 'scale(1.22)'
          }}
        />
      )}

      <svg
        viewBox="0 0 64 64"
        width={symbolSize}
        height={symbolSize}
        className="relative z-10 overflow-visible"
        role="img"
        aria-label="MoraJaws Geometric MJ Monogram"
      >
        <defs>
          {/* Left & Center M Facet: Deep Purple -> Violet -> Electric Blue */}
          <linearGradient id={`mjMonoM-${uniqueId}`} x1="8" y1="52" x2="42" y2="12" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#261442" />
            <stop offset="44%" stopColor="#7135B5" />
            <stop offset="80%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>

          {/* Interlocking J Spine & Hook Facet: Electric Blue -> Violet -> Magenta */}
          <linearGradient id={`mjMonoJ-${uniqueId}`} x1="36" y1="12" x2="55" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="46%" stopColor="#8B5CF6" />
            <stop offset="82%" stopColor="#D946EF" />
            <stop offset="100%" stopColor="#EC4899" />
          </linearGradient>

          {/* Crystalline Bridge Unifying M & J */}
          <linearGradient id={`mjMonoBridge-${uniqueId}`} x1="40" y1="14" x2="50" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="55%" stopColor="#D946EF" />
            <stop offset="100%" stopColor="#EC4899" />
          </linearGradient>

          {/* Layered 3D Glass Mid-Sheen */}
          <linearGradient id={`mjGlassSheen-${uniqueId}`} x1="9" y1="12" x2="48" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.44" />
            <stop offset="48%" stopColor="#E0F2FE" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#D946EF" stopOpacity="0" />
          </linearGradient>

          {/* Crisp Top Glossy Specular Edge for Glass Legibility */}
          <linearGradient id={`mjMonoSpec-${uniqueId}`} x1="9" y1="14" x2="55" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.78" />
            <stop offset="55%" stopColor="#E0F2FE" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#F5D0FE" stopOpacity="0.06" />
          </linearGradient>

          {/* 3D Extruded Glass Depth Base */}
          <linearGradient id={`mjGlassDepth-${uniqueId}`} x1="10" y1="14" x2="54" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#261442" stopOpacity="0.52" />
            <stop offset="55%" stopColor="#1D4ED8" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#86198F" stopOpacity="0.44" />
          </linearGradient>

          <filter id={`mjMonoShadow-${uniqueId}`} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2.2" stdDeviation="2" floodColor="#261442" floodOpacity="0.28" />
          </filter>
        </defs>

        <g
          filter={isMono ? undefined : `url(#mjMonoShadow-${uniqueId})`}
          style={{
            transformOrigin: '32px 32px',
            animation: isRotating
              ? 'morajaws-spin-clockwise 2.8s linear infinite'
              : animated
              ? 'morajaws-fiber-pulse 3.6s ease-in-out infinite'
              : undefined
          }}
        >
          {/* Layered 3D Glass Extrusion Depth Silhouette */}
          {!isMono && (
            <g transform="translate(0, 2.3)" opacity="0.75">
              <path
                d="M 9 50 L 9 14 L 18.5 14 L 29.5 29 L 40.5 14 L 40.5 27.5 L 29.5 41.5 L 18 26.5 L 18 50 Z"
                fill={`url(#mjGlassDepth-${uniqueId})`}
              />
              <path
                d="M 40.5 14 L 55 14 L 55 21.5 L 49.5 21.5 L 49.5 42.5 C 49.5 49.4 44.5 53.5 37.5 53.5 L 28.5 53.5 L 24 46 L 37 46 C 39.6 46 40.5 44.8 40.5 42.2 Z"
                fill={`url(#mjGlassDepth-${uniqueId})`}
              />
            </g>
          )}

          {/* Geometric M Pillar + Center Chevron (interlocks directly into shared J spine) */}
          <path
            d="M 9 50 L 9 14 L 18.5 14 L 29.5 29 L 40.5 14 L 40.5 27.5 L 29.5 41.5 L 18 26.5 L 18 50 Z"
            fill={isMono ? monoColor : `url(#mjMonoM-${uniqueId})`}
            stroke={isMono ? undefined : 'rgba(255,255,255,0.28)'}
            strokeWidth={isMono ? undefined : 0.65}
            strokeLinejoin="round"
          />

          {/* Interconnected Geometric J Stem, Top Bar & Hook */}
          <path
            d="M 40.5 14 L 55 14 L 55 21.5 L 49.5 21.5 L 49.5 42.5 C 49.5 49.4 44.5 53.5 37.5 53.5 L 28.5 53.5 L 24 46 L 37 46 C 39.6 46 40.5 44.8 40.5 42.2 Z"
            fill={isMono ? monoColor : `url(#mjMonoJ-${uniqueId})`}
            stroke={isMono ? undefined : 'rgba(255,255,255,0.28)'}
            strokeWidth={isMono ? undefined : 0.65}
            strokeLinejoin="round"
          />

          {/* Crystalline Diagonal Bridge Accent unifying M & J */}
          <polygon
            points="40.5,14 49.5,14 49.5,21.5 40.5,27.5"
            fill={isMono ? monoColor : `url(#mjMonoBridge-${uniqueId})`}
            fillOpacity={isMono ? 0.85 : 0.96}
          />

          {/* Layered 3D Frosted Glass Facet Sheen */}
          {!isMono && (
            <path
              d="M 9 32 L 9 14 L 18.5 14 L 29.5 29 L 40.5 14 L 55 14 L 55 21.5 L 43.5 21.5 L 29.5 36.2 L 18 21.5 L 18 28.5 Z"
              fill={`url(#mjGlassSheen-${uniqueId})`}
            />
          )}

          {/* Crisp Glossy Top-Edge Highlight */}
          {!isMono && (
            <path
              d="M 9 14 L 18.5 14 L 29.5 29 L 40.5 14 L 55 14 L 55 17.2 L 40.8 17.2 L 29.5 32.2 L 18.2 17.2 L 9 17.2 Z"
              fill={`url(#mjMonoSpec-${uniqueId})`}
            />
          )}
        </g>
      </svg>
    </div>
  );

  const resolvedSubtitle = textSubtitle || (showSubtitle ? 'Operations Control Center' : '');

  return (
    <div
      className={`inline-flex ${
        layout === 'stacked' ? 'flex-col text-center' : 'flex-row items-center text-left'
      } items-center justify-center select-none ${
        layout === 'stacked' ? 'gap-2' : 'gap-2.5 sm:gap-3'
      } ${className}`}
    >
      {renderSymbolSvg()}

      {shouldShowWordmark && (
        <div
          className={`flex flex-col ${
            layout === 'stacked' ? 'items-center' : 'items-start'
          } leading-none`}
        >
          <div className={`font-display font-extrabold tracking-tight flex items-baseline ${wordmarkSizeClass}`}>
            <span
              className={moraTextColorClass}
              style={isMono ? { color: monoColor } : undefined}
            >
              Mora
            </span>
            <span
              className={isMono ? '' : 'bg-clip-text text-transparent'}
              style={isMono ? { color: monoColor, opacity: 0.92 } : jawsGradientStyle}
            >
              Jaws
            </span>
          </div>

          {resolvedSubtitle && (
            <div
              className={`mt-1.5 flex items-center gap-2 font-medium ${subtitleSizeClass} ${subtitleTextColorClass}`}
              style={isMono ? { color: monoColor } : undefined}
            >
              <span aria-hidden="true" className="w-3 sm:w-4 h-px bg-current opacity-35" />
              <span className="whitespace-nowrap">{resolvedSubtitle}</span>
              <span aria-hidden="true" className="w-3 sm:w-4 h-px bg-current opacity-35" />
            </div>
          )}

          {showPoweredBy && (
            <span
              className={`mt-1 text-[9.5px] font-semibold tracking-wider uppercase opacity-75 ${subtitleTextColorClass}`}
              style={isMono ? { color: monoColor } : undefined}
            >
              Powered by MoraRepublic Technology Ecosystem
            </span>
          )}
        </div>
      )}
    </div>
  );
};
