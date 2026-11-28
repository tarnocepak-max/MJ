import React, { useState } from 'react';
import { Activity, AlertTriangle, ChevronDown, Database, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Ticket } from '../../types';
import {
  SlaTelemetryDashboardView,
  SlaTelemetryMetaSummary
} from '../sla/SlaTelemetryDashboardView';

interface SlaAnalyticsAccordionProps {
  isOpen: boolean;
  hasOpened: boolean;
  onToggle: () => void;
  onNavigate: (tab: string) => void;
  onSelectTicket?: (ticket: Ticket, defaultTab?: 'overview' | 'report' | 'chat' | 'history') => void;
}

export const SlaAnalyticsAccordion: React.FC<SlaAnalyticsAccordionProps> = ({
  isOpen,
  hasOpened,
  onToggle,
  onNavigate,
  onSelectTicket
}) => {
  const { realtimeConnectionState, databaseStatus } = useApp();
  const [meta, setMeta] = useState<SlaTelemetryMetaSummary | null>(null);

  const isLiveSse = realtimeConnectionState === 'connected';
  const isReconnecting =
    realtimeConnectionState === 'reconnecting' || realtimeConnectionState === 'connecting';

  const statusTone = !meta?.autoSync && meta !== null
    ? 'bg-[#FFF2D9] text-[#9D661F] border-[#F2CF95] dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
    : isLiveSse
    ? 'bg-[#E4F5EC] text-[#218A63] border-[#B7E4CC] dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60'
    : isReconnecting
    ? 'bg-[#FFF2D9] text-[#9D661F] border-[#F2CF95] dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
    : 'bg-[#FCE9EB] text-[#9B2C37] border-[#F3C5CA] dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60';

  const dotTone = !meta?.autoSync && meta !== null
    ? 'bg-[#C88735]'
    : isLiveSse
    ? 'bg-[#218A63] dark:bg-emerald-400 animate-pulse'
    : isReconnecting
    ? 'bg-[#C88735] animate-pulse'
    : 'bg-[#D45B66]';

  const statusLabel = !meta?.autoSync && meta !== null
    ? 'Auto-Sync Paused'
    : isLiveSse
    ? 'Live Telemetry'
    : isReconnecting
    ? 'Syncing'
    : databaseStatus === 'connected'
    ? 'Polling Mode'
    : 'Disconnected';

  return (
    <section
      aria-label="SLA Analytics & Vendor Telemetry"
      data-testid="sla-analytics-accordion"
      className="rounded-2xl border border-[#E8DDF7] dark:border-[#3b1d78] bg-[#FDFBFF] dark:bg-[#190B2E]/92 shadow-[0_4px_18px_-6px_rgba(38,20,66,0.08)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] overflow-hidden transition-colors"
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls="sla-analytics-accordion-panel"
        className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-[#F0EAFE]/55 dark:hover:bg-[#241145]/60 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7135B5] focus-visible:ring-inset"
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#F0EAFE] dark:bg-[#35105E] border border-[#E8DDF7] dark:border-[#5B35B1] text-[#7135B5] dark:text-[#D8B4FE] flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-extrabold tracking-tight text-[#261442] dark:text-white leading-snug">
                SLA Analytics &amp; Vendor Telemetry
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold uppercase tracking-wide whitespace-nowrap ${statusTone}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${dotTone}`} />
                <span>{statusLabel}</span>
              </span>
            </div>
            <p className="text-xs text-[#52647A] dark:text-[#CEC0E8] mt-0.5 leading-snug">
              Monitoring performa SLA, risiko keterlambatan, dan telemetry vendor
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0 pl-12 sm:pl-0">
          {meta ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0EAFE] dark:bg-[#2E1459] border border-[#E8DDF7] dark:border-[#5B35B1] text-[11px] font-mono font-bold text-[#7135B5] dark:text-[#D8B4FE] tabular-nums whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  SLA{' '}
                  {meta.globalComplianceRate !== null
                    ? `${meta.globalComplianceRate.toFixed(1)}%`
                    : '0.0%'}
                  <span className="text-[#52647A] dark:text-[#CABDE8] font-normal">
                    {' '}
                    / {meta.globalTarget.toFixed(0)}%
                  </span>
                </span>
              </span>
              {meta.criticalBreachCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FCE9EB] dark:bg-rose-950/60 border border-[#F3C5CA] dark:border-rose-800/70 text-[11px] font-mono font-bold text-[#9B2C37] dark:text-rose-300 tabular-nums whitespace-nowrap">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>{meta.criticalBreachCount} Kritis</span>
                </span>
              )}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F0EAFE]/80 dark:bg-[#2E1459]/70 border border-[#E8DDF7] dark:border-[#5B35B1]/60 text-[11px] font-mono font-semibold text-[#52647A] dark:text-[#CABDE8] whitespace-nowrap">
              <Database className="w-3 h-3 text-[#7135B5] dark:text-[#A380FE]" />
              <span>{isOpen ? 'Memuat SLA...' : 'Klik untuk buka analitik'}</span>
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-colors whitespace-nowrap ${
              isOpen
                ? 'bg-[#7135B5] text-white border-[#7135B5] dark:bg-[#7135B5] dark:border-[#A380FE]/50'
                : 'bg-white dark:bg-[#241145] text-[#261442] dark:text-[#E9D5FF] border-[#E8DDF7] dark:border-[#5B35B1]'
            }`}
          >
            <span>{isOpen ? 'Tutup' : 'Buka'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                isOpen ? 'rotate-180' : 'rotate-0'
              }`}
            />
          </span>
        </div>
      </button>

      <div
        id="sla-analytics-accordion-panel"
        aria-hidden={!isOpen}
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          isOpen
            ? 'grid-rows-[1fr] opacity-100'
            : 'grid-rows-[0fr] opacity-0 pointer-events-none'
        }`}
      >
        <div className="overflow-hidden min-h-0">
          {hasOpened && (
            <div className="px-3 sm:px-5 pt-4 pb-2 border-t border-[#E8DDF7] dark:border-[#35105E] bg-[#FDFBFF]/70 dark:bg-[#140D2D]/45">
              <SlaTelemetryDashboardView
                viewContext="dashboard_monitoring"
                paused={!isOpen}
                onTelemetryMetaChange={setMeta}
                onNavigate={onNavigate}
                onSelectTicket={onSelectTicket}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
