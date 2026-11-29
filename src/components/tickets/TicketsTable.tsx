import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Ticket as TicketIcon,
  UserCheck,
  X
} from 'lucide-react';
import { Ticket } from '../../types/index.ts';
import { useApp } from '../../context/AppContext';
import { useResponsiveViewport } from '../../hooks/useResponsiveViewport';
import { getTicketAppointmentDate } from '../../services/appointmentDateParser';
import { formatIndonesianWODate } from '../../services/woDateFilterEngine';
import { formatJakartaTimestamp } from '../../services/workSessionService';
import { KPI_FILTER_LABELS, matchesKpiFilter } from '../../services/woLifecycleService';
import {
  TicketMyRepublicEvaluation,
  computeTicketMyRepublicSummary,
  evaluateTicketMyRepublicStatus
} from '../../services/ticketMyRepublicHelpers';
import { StatusApprovalBadge, getNeonBadgeToneClasses } from '../common/Badge';
import { PaginationBar } from '../common/PaginationBar';
import { LoadingSkeleton } from '../common/LoadingSkeleton';
import { DispatchApprovalReviewModal } from './DispatchApprovalReviewModal';
import { ReopenTicketModal } from './ReopenTicketModal';

interface TicketsTableProps {
  onSelectTicket?: (ticket: Ticket, defaultTab?: 'overview' | 'report' | 'chat' | 'history') => void;
  onOpenWhatsApp?: (ticket: Ticket) => void;
  onNavigate?: (tab: string) => void;
}

type SortKey =
  | 'approvalDate'
  | 'woNumber'
  | 'customerName'
  | 'appointmentDate'
  | 'contractor'
  | 'area';

type SortDirection = 'asc' | 'desc';

interface EvaluatedRow {
  ticket: Ticket;
  evalState: TicketMyRepublicEvaluation;
  appointmentDate: string;
  contractor: string;
  area: string;
  installer: string;
  leader: string;
  approvalTimestampMs: number;
}

function cleanText(value: unknown): string {
  if (value === undefined || value === null) return '';
  const str = String(value).trim();
  if (!str || str === '-' || str === 'null' || str === 'undefined') return '';
  return str;
}

export const TicketsTable: React.FC<TicketsTableProps> = () => {
  const {
    tickets,
    scopedTickets,
    currentUser,
    todayWIB,
    refreshActiveTickets,
    reopenTicket,
    activeKpiDrilldown,
    setActiveKpiDrilldown,
    isDataLoading,
    isProgressiveHydrating
  } = useApp();
  const { isCompactUI } = useResponsiveViewport();

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('approvalDate');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | 'ALL'>(25);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [reviewTicketId, setReviewTicketId] = useState<string | null>(null);
  const [reopenTargetTicketId, setReopenTargetTicketId] = useState<string | null>(null);

  const baseTicketsPool = useMemo(() => {
    const canViewAllDates =
      currentUser.role === 'super_admin' || currentUser.role === 'dispatch';
    return canViewAllDates ? tickets : scopedTickets;
  }, [currentUser.role, tickets, scopedTickets]);

  const summary = useMemo(
    () => computeTicketMyRepublicSummary(baseTicketsPool, todayWIB, currentUser.role),
    [baseTicketsPool, todayWIB, currentUser.role]
  );

  const evaluatedRows = useMemo<EvaluatedRow[]>(() => {
    const rows: EvaluatedRow[] = [];
    for (const ticket of baseTicketsPool) {
      const evalState = evaluateTicketMyRepublicStatus(ticket, currentUser.role);
      if (!evalState.includeInTicketMyRepublic) continue;

      if (activeKpiDrilldown && !matchesKpiFilter(ticket, activeKpiDrilldown.filterKey)) {
        continue;
      }

      const approvalTs = evalState.latestApproval?.timestamp || ticket.approvedAt || ticket.updatedAt || '';
      const approvalMs = approvalTs ? new Date(approvalTs).getTime() : 0;

      rows.push({
        ticket,
        evalState,
        appointmentDate: getTicketAppointmentDate(ticket) || '',
        contractor: cleanText(ticket.contactorName || ticket.contractorName) || '-',
        area: cleanText(ticket.area || ticket.city || ticket.clusterName) || '-',
        installer: cleanText(ticket.installerName) || '-',
        leader: cleanText(ticket.leaderName) || '-',
        approvalTimestampMs: Number.isFinite(approvalMs) ? approvalMs : 0
      });
    }
    return rows;
  }, [baseTicketsPool, currentUser.role, activeKpiDrilldown, todayWIB]);

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? evaluatedRows.filter(row => {
          const wo = String(row.ticket.woNumber || '').toLowerCase();
          const custId = String(row.ticket.idCustomer || '').toLowerCase();
          const custName = String(row.ticket.customerName || '').toLowerCase();
          return wo.includes(q) || custId.includes(q) || custName.includes(q);
        })
      : evaluatedRows;

    const dirMultiplier = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case 'woNumber':
          return String(a.ticket.woNumber || '').localeCompare(String(b.ticket.woNumber || '')) * dirMultiplier;
        case 'customerName':
          return String(a.ticket.customerName || '').localeCompare(String(b.ticket.customerName || '')) * dirMultiplier;
        case 'appointmentDate':
          return a.appointmentDate.localeCompare(b.appointmentDate) * dirMultiplier;
        case 'contractor':
          return a.contractor.localeCompare(b.contractor) * dirMultiplier;
        case 'area':
          return a.area.localeCompare(b.area) * dirMultiplier;
        case 'approvalDate':
        default: {
          const diff = (a.approvalTimestampMs - b.approvalTimestampMs) * dirMultiplier;
          if (diff !== 0) return diff;
          return String(a.ticket.woNumber || '').localeCompare(String(b.ticket.woNumber || ''));
        }
      }
    });
  }, [evaluatedRows, searchQuery, sortKey, sortDir]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, sortKey, sortDir, pageSize, activeKpiDrilldown]);

  const totalItems = filteredAndSortedRows.length;
  const totalPages =
    pageSize === 'ALL' ? 1 : Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedRows = useMemo(() => {
    if (pageSize === 'ALL') return filteredAndSortedRows;
    const start = (safePage - 1) * pageSize;
    return filteredAndSortedRows.slice(start, start + pageSize);
  }, [filteredAndSortedRows, pageSize, safePage]);

  const reviewTicket = useMemo(
    () => (reviewTicketId ? baseTicketsPool.find(t => t.id === reviewTicketId) || null : null),
    [reviewTicketId, baseTicketsPool]
  );

  const reopenTargetTicket = useMemo(
    () => (reopenTargetTicketId ? baseTicketsPool.find(t => t.id === reopenTargetTicketId) || null : null),
    [reopenTargetTicketId, baseTicketsPool]
  );

  const handleSortToggle = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'approvalDate' || key === 'appointmentDate' ? 'desc' : 'asc');
    }
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshActiveTickets();
    } finally {
      setIsRefreshing(false);
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3.5 h-3.5 opacity-55" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-[#7135B5] dark:text-[#DAB9FF]" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-[#7135B5] dark:text-[#DAB9FF]" />
    );
  };

  const renderTicketStatusBadge = (row: EvaluatedRow) => {
    const { evalState } = row;
    if (evalState.isCurrentlyReopened) {
      const amberStyle = getNeonBadgeToneClasses('amber_neon');
      return (
        <div className="space-y-1">
          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border whitespace-nowrap transition-all duration-200 backdrop-blur-sm ${amberStyle.container}`}>
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span>Re-opened (Active)</span>
          </span>
          {evalState.latestReopen && (
            <div className="text-[10.5px] text-[#7A6A93] dark:text-[#CEC0E8] leading-snug">
              {formatJakartaTimestamp(evalState.latestReopen.timestamp)}
            </div>
          )}
        </div>
      );
    }

    const emeraldStyle = getNeonBadgeToneClasses('emerald_neon');
    return (
      <div className="space-y-1">
        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border whitespace-nowrap transition-all duration-200 backdrop-blur-sm ${emeraldStyle.container}`}>
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>Approved / Closed</span>
        </span>
        {evalState.reopenCount > 0 && (
          <div className="text-[10.5px] text-[#7A6A93] dark:text-[#CEC0E8]">
            Pernah di-reopen {evalState.reopenCount}x
          </div>
        )}
      </div>
    );
  };

  const renderRowActions = (row: EvaluatedRow, layout: 'table' | 'card') => {
    const { ticket, evalState } = row;
    const containerClass =
      layout === 'card'
        ? 'flex flex-col sm:flex-row sm:items-center gap-2 pt-3 border-t border-[#E8DDF7] dark:border-[#35105E]'
        : 'flex flex-col items-start gap-1.5';

    return (
      <div className={containerClass}>
        <div className="flex flex-wrap items-center gap-1.5">
          {evalState.hasDispatchApprovalData && (
            <button
              type="button"
              onClick={() => setReviewTicketId(ticket.id)}
              className="btn-3d-lilac px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap dark:bg-[#2A164E] dark:text-[#EEDBFF] dark:border-[#4B2C8A]"
            >
              <Eye className="w-3.5 h-3.5 text-[#7135B5] dark:text-[#DAB9FF]" />
              <span>Review Approval</span>
            </button>
          )}

          {evalState.canActorReopen && (
            <button
              type="button"
              onClick={() => setReopenTargetTicketId(ticket.id)}
              className="btn-3d-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap text-[#9D661F] border-[#F2CF95] bg-[#FFF8EB] hover:bg-[#FEF0D1] dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Re-open Ticket</span>
            </button>
          )}
        </div>

        {evalState.isCurrentlyReopened && evalState.latestReopen && (
          <div
            className="text-[10.5px] text-[#8B5A19] dark:text-amber-200/90 leading-snug max-w-[230px]"
            title={evalState.latestReopen.reason}
          >
            <span className="font-semibold">
              Sudah di-reopen • {evalState.latestReopen.performedBy}
            </span>
            <p className="truncate opacity-85">{evalState.latestReopen.reason}</p>
          </div>
        )}

        {!evalState.isCurrentlyReopened && !evalState.canActorReopen && evalState.ineligibleReason && (
          <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] leading-snug max-w-[220px]">
            {evalState.ineligibleReason}
          </span>
        )}
      </div>
    );
  };

  return (
    <section
      aria-label="Ticket MyRepublic — Dispatch Approval Review & Re-open Center"
      className="space-y-5 overflow-x-hidden pb-6"
    >
      {/* 1. Header */}
      <div className="rounded-[22px] bg-white/85 dark:bg-[#1E1238] border border-[#E8DDF7] dark:border-[#3B1D78] shadow-[0_14px_36px_-12px_rgba(53,16,94,0.10),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-lg backdrop-blur-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#F0EAFE] text-[#7135B5] border border-[#E8DDF7] dark:bg-[#35105E] dark:text-[#DAB9FF] dark:border-[#7135B5]/50">
                <ShieldCheck className="w-3.5 h-3.5" />
                Dispatch Approval Review &amp; Re-open Center
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#FDFBFF] dark:bg-[#160D29] text-[#5B4B73] dark:text-[#CEC0E8] border border-[#E8DDF7] dark:border-[#35105E] font-mono text-[10.5px] font-bold tabular-nums">
                WIB: {todayWIB}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#261442] dark:text-white tracking-tight">
              Ticket MyRepublic
            </h1>
            <p className="text-xs sm:text-sm text-[#5B4B73] dark:text-[#CEC0E8] max-w-2xl">
              Pusat peninjauan hasil approval Dispatch dan pengelolaan pembukaan kembali ticket.
            </p>
          </div>

          {/* Search & Refresh Controls ONLY */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <div className="relative flex items-center min-w-0 sm:w-72">
              <Search className="w-4 h-4 text-[#81758F] dark:text-[#A78BFA] absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Cari WO Number, Customer ID, Nama..."
                aria-label="Cari Ticket MyRepublic berdasarkan WO Number, Customer ID, atau Nama Pelanggan"
                className="w-full pl-9 pr-8 py-2 min-h-[40px] rounded-xl text-xs bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white placeholder:text-[#8A7BA0] dark:placeholder:text-[#8E7AB8] border border-[#E8DDF7] dark:border-[#35105E] focus:outline-none focus:ring-2 focus:ring-[#7135B5]/35 dark:focus:ring-[#A380FE]/45"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 p-1 rounded-md text-[#7A6A93] hover:text-[#261442] dark:text-[#A78BFA] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isCompactUI && (
              <select
                value={`${sortKey}:${sortDir}`}
                onChange={e => {
                  const [k, d] = e.target.value.split(':') as [SortKey, SortDirection];
                  setSortKey(k);
                  setSortDir(d);
                }}
                aria-label="Urutkan Ticket MyRepublic"
                className="px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white border border-[#E8DDF7] dark:border-[#35105E] cursor-pointer"
              >
                <option value="approvalDate:desc">Approval Terbaru</option>
                <option value="approvalDate:asc">Approval Terlama</option>
                <option value="appointmentDate:desc">Appointment Terbaru</option>
                <option value="woNumber:asc">WO Number (A–Z)</option>
                <option value="customerName:asc">Customer (A–Z)</option>
              </select>
            )}

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing || isDataLoading}
              className="btn-3d-lilac px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 dark:bg-[#2A164E] dark:text-white dark:border-[#4B2C8A]"
            >
              <RefreshCw
                className={`w-4 h-4 text-[#7135B5] dark:text-[#DAB9FF] ${
                  isRefreshing || isDataLoading || isProgressiveHydrating ? 'animate-spin' : ''
                }`}
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {activeKpiDrilldown && (
          <div className="mt-4 pt-3 border-t border-[#E8DDF7] dark:border-[#35105E] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0EAFE] dark:bg-[#2A164E] text-[#58149C] dark:text-[#EEDBFF] font-semibold">
              Filter Dashboard Aktif:{' '}
              {KPI_FILTER_LABELS[activeKpiDrilldown.filterKey] || activeKpiDrilldown.filterKey}
            </span>
            <button
              type="button"
              onClick={() => setActiveKpiDrilldown(null)}
              className="text-xs font-bold text-[#7135B5] dark:text-[#DAB9FF] hover:underline cursor-pointer"
            >
              Reset Filter Dashboard
            </button>
          </div>
        )}
      </div>

      {/* 2. Summary Cards (100% Real Data) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-[20px] bg-white/85 dark:bg-[#1E1238] border border-[#E8DDF7] dark:border-[#3B1D78] p-4 sm:p-5 shadow-[0_12px_30px_-10px_rgba(53,16,94,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#CEC0E8]">
              Total Ticket Approved
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#E4F5EC] dark:bg-emerald-950/60 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4 text-[#16A36A] dark:text-emerald-400" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display text-3xl sm:text-4xl font-extrabold text-[#261442] dark:text-white tabular-nums">
              {summary.totalApproved}
            </span>
            <span className="text-xs font-bold text-[#7135B5] dark:text-[#DAB9FF]">Ticket</span>
          </div>
          <div className="mt-2 text-[11.5px] text-[#5B4B73] dark:text-[#CEC0E8] tabular-nums">
            {summary.approvedTodayWIB} disetujui hari ini ({todayWIB})
          </div>
        </div>

        <div className="rounded-[20px] bg-gradient-to-br from-[#F4EEFE] via-white/95 to-[#F0EAFE] dark:from-[#261447] dark:via-[#1E1238] dark:to-[#180E30] border border-[#DFD0FA] dark:border-[#4B2C8A] p-4 sm:p-5 shadow-[0_12px_30px_-10px_rgba(113,53,181,0.14),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#58149C] dark:text-[#DAB9FF]">
              Ticket Eligible for Re-open
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#F0EAFE] dark:bg-[#35105E] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-[#7135B5] dark:text-[#DAB9FF]" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display text-3xl sm:text-4xl font-extrabold text-[#261442] dark:text-white tabular-nums">
              {summary.totalEligibleForReopen}
            </span>
            <span className="text-xs font-bold text-[#7135B5] dark:text-[#DAB9FF]">Siap Review</span>
          </div>
          <div className="mt-2 text-[11.5px] text-[#5B4B73] dark:text-[#CEC0E8]">
            {currentUser.role === 'dispatch' || currentUser.role === 'super_admin'
              ? 'Dapat dibuka kembali oleh Dispatch / Superadmin'
              : 'Hanya dapat dibuka kembali oleh Dispatch / Superadmin'}
          </div>
        </div>

        <div className="rounded-[20px] bg-white/85 dark:bg-[#1E1238] border border-[#E8DDF7] dark:border-[#3B1D78] p-4 sm:p-5 shadow-[0_12px_30px_-10px_rgba(53,16,94,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#CEC0E8]">
              Ticket Already Re-opened
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#FFF2D9] dark:bg-amber-950/60 flex items-center justify-center">
              <RotateCcw className="w-4 h-4 text-[#B45309] dark:text-amber-400" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display text-3xl sm:text-4xl font-extrabold text-[#261442] dark:text-white tabular-nums">
              {summary.totalAlreadyReopened}
            </span>
            <span className="text-xs font-bold text-[#9D661F] dark:text-amber-300">Re-opened</span>
          </div>
          <div className="mt-2 text-[11.5px] text-[#5B4B73] dark:text-[#CEC0E8] tabular-nums">
            {summary.reopenedTodayWIB} di-reopen hari ini ({todayWIB})
          </div>
        </div>
      </div>

      {/* 3. Main Data Container */}
      <div className="rounded-[22px] overflow-hidden bg-white/90 dark:bg-[#1E1238] border border-[#E8DDF7] dark:border-[#3B1D78] shadow-[0_14px_36px_-12px_rgba(53,16,94,0.10)] dark:shadow-lg">
        {isDataLoading && baseTicketsPool.length === 0 ? (
          <div className="p-6">
            <LoadingSkeleton rows={6} />
          </div>
        ) : totalItems === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl mx-auto bg-[#F0EAFE] dark:bg-[#2A164E] border border-[#E8DDF7] dark:border-[#4B2C8A] flex items-center justify-center">
              <TicketIcon className="w-6 h-6 text-[#7135B5] dark:text-[#DAB9FF]" />
            </div>
            <h2 className="font-display text-base font-bold text-[#261442] dark:text-white">
              {searchQuery
                ? 'Ticket tidak ditemukan'
                : 'Belum ada Ticket Approved Dispatch'}
            </h2>
            <p className="text-xs text-[#5B4B73] dark:text-[#CEC0E8] max-w-md mx-auto">
              {searchQuery
                ? `Tidak ada ticket pada Ticket MyRepublic yang cocok dengan pencarian "${searchQuery}".`
                : 'Work Order yang telah disetujui (APPROVED) oleh Dispatch pada Antrean Verifikasi QC akan muncul otomatis di sini.'}
            </p>
          </div>
        ) : isCompactUI ? (
          /* Mobile Responsive Card View (Strictly Read-Only Review + Eligible Re-open ONLY) */
          <div className="p-3.5 space-y-3 bg-[#FDFBFF]/70 dark:bg-[#160D29]/50">
            {paginatedRows.map(row => {
              const { ticket, evalState, appointmentDate, contractor, area, installer, leader } = row;
              const approvalDateStr = evalState.latestApproval?.timestamp
                ? formatJakartaTimestamp(evalState.latestApproval.timestamp)
                : '-';

              return (
                <article
                  key={ticket.id}
                  className="rounded-2xl bg-white dark:bg-[#1E1238] border border-[#E8DDF7] dark:border-[#3B1D78] p-4 space-y-3 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-[#261442] text-white dark:bg-[#35105E] dark:text-[#EEDBFF] inline-block">
                        {ticket.woNumber}
                      </span>
                      <h3 className="font-display text-sm font-extrabold text-[#261442] dark:text-white mt-1.5 truncate">
                        {ticket.customerName}
                      </h3>
                      <div className="font-mono text-[11px] text-[#5B4B73] dark:text-[#CEC0E8]">
                        ID: {ticket.idCustomer || '-'}
                      </div>
                    </div>
                    <div className="shrink-0">{renderTicketStatusBadge(row)}</div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11.5px] bg-[#F8F4FE] dark:bg-[#160D29] rounded-xl p-3 border border-[#EFE6FA] dark:border-[#35105E]">
                    <div>
                      <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">Appointment</span>
                      <span className="font-semibold text-[#261442] dark:text-white">
                        {appointmentDate ? formatIndonesianWODate(appointmentDate) : '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">Contractor</span>
                      <span className="font-semibold text-[#261442] dark:text-white truncate block">
                        {contractor}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">Area</span>
                      <span className="font-semibold text-[#261442] dark:text-white truncate block">{area}</span>
                    </div>
                    <div>
                      <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">Installer / Leader</span>
                      <span className="font-semibold text-[#261442] dark:text-white truncate block">
                        {installer} / {leader}
                      </span>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-[#E8DDF7]/70 dark:border-[#35105E] flex flex-wrap items-center justify-between gap-1.5">
                      <div>
                        <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">
                          Dispatch Approval
                        </span>
                        <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <StatusApprovalBadge
                            status={ticket.approvalStatus || 'APPROVED'}
                            dispatchApprovalStatus={
                              evalState.latestApproval?.dispatchApprovalStatus || ticket.dispatchApprovalStatus
                            }
                            woAgentStatus={evalState.latestApproval?.woAgentStatus || ticket.statusWOAgent}
                            reportStatus={ticket.reportStatusLabel}
                          />
                          {evalState.latestApproval?.approvedBy && (
                            <span className="text-[10.5px] font-semibold text-[#5B4B73] dark:text-[#CEC0E8]">
                              oleh {evalState.latestApproval.approvedBy}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">
                          Approval Date
                        </span>
                        <span className="font-mono text-[10.5px] font-semibold text-[#261442] dark:text-white">
                          {approvalDateStr}
                        </span>
                      </div>
                    </div>
                  </div>

                  {renderRowActions(row, 'card')}
                </article>
              );
            })}
          </div>
        ) : (
          /* Desktop Table (10 Required Columns) */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1080px]">
              <thead>
                <tr className="bg-[#F6F1FE] dark:bg-[#160D29] border-b border-[#E8DDF7] dark:border-[#35105E] text-[11px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#DAB9FF]">
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('woNumber')}
                      className="inline-flex items-center gap-1 hover:text-[#261442] dark:hover:text-white cursor-pointer"
                    >
                      <span>WO Number</span>
                      {renderSortIcon('woNumber')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('customerName')}
                      className="inline-flex items-center gap-1 hover:text-[#261442] dark:hover:text-white cursor-pointer"
                    >
                      <span>Customer / Customer ID</span>
                      {renderSortIcon('customerName')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('appointmentDate')}
                      className="inline-flex items-center gap-1 hover:text-[#261442] dark:hover:text-white cursor-pointer"
                    >
                      <span>Appointment Date</span>
                      {renderSortIcon('appointmentDate')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('contractor')}
                      className="inline-flex items-center gap-1 hover:text-[#261442] dark:hover:text-white cursor-pointer"
                    >
                      <span>Contractor / Vendor</span>
                      {renderSortIcon('contractor')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('area')}
                      className="inline-flex items-center gap-1 hover:text-[#261442] dark:hover:text-white cursor-pointer"
                    >
                      <span>Area</span>
                      {renderSortIcon('area')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Installer / Leader</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Dispatch Approval</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('approvalDate')}
                      className="inline-flex items-center gap-1 hover:text-[#261442] dark:hover:text-white cursor-pointer"
                    >
                      <span>Approval Date</span>
                      {renderSortIcon('approvalDate')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Ticket Status</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6FA] dark:divide-[#2F1859] text-xs">
                {paginatedRows.map(row => {
                  const { ticket, evalState, appointmentDate, contractor, area, installer, leader } = row;
                  return (
                    <tr
                      key={ticket.id}
                      className="hover:bg-[#F9F5FF] dark:hover:bg-[#241547]/70 transition-colors align-top"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-mono text-xs font-extrabold text-[#261442] dark:text-white">
                          {ticket.woNumber}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 max-w-[220px]">
                        <div className="font-bold text-[#261442] dark:text-white truncate" title={ticket.customerName}>
                          {ticket.customerName}
                        </div>
                        <div className="font-mono text-[11px] text-[#7A6A93] dark:text-[#CEC0E8] mt-0.5">
                          {ticket.idCustomer || '-'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-[#261442] dark:text-white">
                          <Calendar className="w-3.5 h-3.5 text-[#7135B5] dark:text-[#DAB9FF] shrink-0" />
                          <span>{appointmentDate ? formatIndonesianWODate(appointmentDate) : '-'}</span>
                        </div>
                        {cleanText(ticket.slotTime) && (
                          <div className="text-[11px] text-[#7A6A93] dark:text-[#CEC0E8] mt-0.5">
                            {ticket.slotTime}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-[170px]">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-[#261442] dark:text-white truncate max-w-full" title={contractor}>
                          <Building2 className="w-3.5 h-3.5 text-[#7135B5] dark:text-[#DAB9FF] shrink-0" />
                          <span className="truncate">{contractor}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-[150px]">
                        <div className="inline-flex items-center gap-1.5 text-[#261442] dark:text-white truncate max-w-full" title={area}>
                          <MapPin className="w-3.5 h-3.5 text-[#7135B5] dark:text-[#DAB9FF] shrink-0" />
                          <span className="truncate">{area}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-[180px]">
                        <div className="font-semibold text-[#261442] dark:text-white truncate" title={installer}>
                          {installer}
                        </div>
                        <div className="text-[11px] text-[#7A6A93] dark:text-[#CEC0E8] truncate mt-0.5" title={leader}>
                          Leader: {leader}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="space-y-1">
                          <StatusApprovalBadge
                            status={ticket.approvalStatus || 'APPROVED'}
                            dispatchApprovalStatus={
                              evalState.latestApproval?.dispatchApprovalStatus || ticket.dispatchApprovalStatus
                            }
                            woAgentStatus={evalState.latestApproval?.woAgentStatus || ticket.statusWOAgent}
                            reportStatus={ticket.reportStatusLabel}
                          />
                          {evalState.latestApproval?.approvedBy && (
                            <div className="inline-flex items-center gap-1 text-[11px] text-[#5B4B73] dark:text-[#CEC0E8] block">
                              <UserCheck className="w-3 h-3 shrink-0" />
                              <span>{evalState.latestApproval.approvedBy}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#261442] dark:text-white tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-[#7135B5] dark:text-[#DAB9FF] shrink-0" />
                          <span>
                            {evalState.latestApproval?.timestamp
                              ? formatJakartaTimestamp(evalState.latestApproval.timestamp)
                              : '-'}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">{renderTicketStatusBadge(row)}</td>

                      <td className="py-3.5 px-4">{renderRowActions(row, 'table')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalItems > 0 && (
          <PaginationBar
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            pageSizeOptions={[10, 25, 50]}
            onPageChange={setCurrentPage}
            onPageSizeChange={size => {
              setPageSize(size);
              setCurrentPage(1);
            }}
            itemLabel="ticket"
          />
        )}
      </div>

      {/* Read-only Dispatch Approval Review Modal */}
      <DispatchApprovalReviewModal
        ticket={reviewTicket}
        onClose={() => setReviewTicketId(null)}
      />

      {/* Re-open Ticket Confirmation Modal */}
      <ReopenTicketModal
        ticket={reopenTargetTicket}
        onClose={() => setReopenTargetTicketId(null)}
        onConfirm={async reason => {
          if (!reopenTargetTicket) {
            return { success: false, error: 'Ticket tidak ditemukan.' };
          }
          const res = await reopenTicket(reopenTargetTicket.id, reason);
          return { success: res.success, error: res.error };
        }}
      />
    </section>
  );
};
