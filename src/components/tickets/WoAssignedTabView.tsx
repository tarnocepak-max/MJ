import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  Calendar,
  Clock,
  Filter,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  UserCheck,
  Wrench,
  X
} from 'lucide-react';
import { Ticket } from '../../types/index.ts';
import { useApp } from '../../context/AppContext';
import { useResponsiveViewport } from '../../hooks/useResponsiveViewport';
import { formatIndonesianWODate } from '../../services/woDateFilterEngine';
import {
  WoAssignedFilterState,
  WoAssignedRowItem,
  WoAssignedSortDirection,
  WoAssignedSortKey,
  filterAndSortWoAssignedTickets,
  scopeWoAssignedPool,
  toWoAssignedRow
} from '../../services/ticketMyRepublicHelpers';
import { StatusApprovalBadge, StatusBadge } from '../common/Badge';
import { PaginationBar } from '../common/PaginationBar';
import { LoadingSkeleton } from '../common/LoadingSkeleton';
import { AnimatedCount } from '../common/AnimatedCount';

export interface WoAssignedTabViewProps {
  onSelectTicket?: (ticket: Ticket, defaultTab?: 'overview' | 'report' | 'chat' | 'history') => void;
}

const DEFAULT_FILTERS: WoAssignedFilterState = {
  searchQuery: '',
  area: 'ALL',
  contractor: 'ALL',
  cluster: 'ALL',
  installer: 'ALL',
  tanggalWo: '',
  appointmentDate: ''
};

const COLUMNS: { key: WoAssignedSortKey; label: string; minWidth?: string }[] = [
  { key: 'woNumber', label: 'WO Number' },
  { key: 'tanggalWo', label: 'Tanggal WO' },
  { key: 'idCustomer', label: 'ID Customer' },
  { key: 'customerName', label: 'Customer Name' },
  { key: 'contractorName', label: 'Contractor Name' },
  { key: 'area', label: 'Area' },
  { key: 'cluster', label: 'Cluster' },
  { key: 'installer', label: 'Installer / Technician' },
  { key: 'appointmentDate', label: 'Appointment Date' },
  { key: 'slotTime', label: 'Slot Time' },
  { key: 'statusWo', label: 'Status WO' },
  { key: 'statusApproval', label: 'Status Approval / Verification' }
];

export const WoAssignedTabView: React.FC<WoAssignedTabViewProps> = ({ onSelectTicket }) => {
  const {
    tickets,
    scopedTickets,
    currentUser,
    isDataLoading,
    dataLoadError,
    refreshActiveTickets,
    contractorsList,
    areasList,
    isProgressiveHydrating
  } = useApp();
  const { isCompactUI } = useResponsiveViewport();

  const [filters, setFilters] = useState<WoAssignedFilterState>(DEFAULT_FILTERS);
  const [sortKey, setSortKey] = useState<WoAssignedSortKey>('appointmentDate');
  const [sortDir, setSortDir] = useState<WoAssignedSortDirection>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | 'ALL'>(25);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const assignedPool = useMemo(
    () => scopeWoAssignedPool(tickets, scopedTickets, currentUser?.role),
    [tickets, scopedTickets, currentUser?.role]
  );

  // Build dropdown options from live assigned pool merged with active master lists
  const filterOptions = useMemo(() => {
    const areas = new Set<string>();
    const contractors = new Set<string>();
    const clusters = new Set<string>();
    const installers = new Set<string>();

    for (const a of areasList || []) {
      const clean = String(a || '').trim();
      if (clean && clean !== '-') areas.add(clean);
    }
    for (const c of contractorsList || []) {
      const clean = String(c || '').trim();
      if (clean && clean !== '-') contractors.add(clean);
    }

    for (const t of assignedPool) {
      const row = toWoAssignedRow(t);
      if (row.area !== '-') areas.add(row.area);
      if (row.contractorName !== '-') contractors.add(row.contractorName);
      if (row.cluster !== '-') clusters.add(row.cluster);
      if (row.installer !== '-') installers.add(row.installer);
    }

    return {
      areas: Array.from(areas).sort((a, b) => a.localeCompare(b)),
      contractors: Array.from(contractors).sort((a, b) => a.localeCompare(b)),
      clusters: Array.from(clusters).sort((a, b) => a.localeCompare(b)),
      installers: Array.from(installers).sort((a, b) => a.localeCompare(b))
    };
  }, [assignedPool, areasList, contractorsList]);

  const filteredRows = useMemo<WoAssignedRowItem[]>(
    () => filterAndSortWoAssignedTickets(assignedPool, filters, sortKey, sortDir),
    [assignedPool, filters, sortKey, sortDir]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [filters, sortKey, sortDir, pageSize]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.searchQuery.trim()) count++;
    if (filters.area !== 'ALL') count++;
    if (filters.contractor !== 'ALL') count++;
    if (filters.cluster !== 'ALL') count++;
    if (filters.installer !== 'ALL') count++;
    if (filters.tanggalWo) count++;
    if (filters.appointmentDate) count++;
    return count;
  }, [filters]);

  const totalItems = filteredRows.length;
  const totalPages =
    pageSize === 'ALL' ? 1 : Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedRows = useMemo(() => {
    if (pageSize === 'ALL') return filteredRows;
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, pageSize, safePage]);

  const handleSortToggle = (key: WoAssignedSortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'appointmentDate' || key === 'tanggalWo' ? 'desc' : 'asc');
    }
  };

  const handleResetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setCurrentPage(1);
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

  const renderSortIcon = (key: WoAssignedSortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3.5 h-3.5 opacity-55 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-[#7135B5] dark:text-[#DAB9FF] shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-[#7135B5] dark:text-[#DAB9FF] shrink-0" />
    );
  };

  const renderApprovalCell = (row: WoAssignedRowItem) => {
    const t = row.ticket;
    if (t.dispatchApprovalStatus || t.approvalStatus) {
      return (
        <StatusApprovalBadge
          status={(t.dispatchApprovalStatus || t.approvalStatus || row.statusApproval) as any}
        />
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EDF3F8] text-[#52647A] border border-[#DDE6F0] dark:bg-[#2A164E] dark:text-[#CEC0E8] dark:border-[#4B2C8A] whitespace-nowrap">
        {row.statusApproval}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Search & Multi-Filter Control Card */}
      <div className="rounded-[22px] bg-white/85 dark:bg-[#1E1238] border border-[#E8DDF7] dark:border-[#3B1D78] shadow-[0_14px_36px_-12px_rgba(53,16,94,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-lg backdrop-blur-xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#F0EAFE] text-[#7135B5] border border-[#E8DDF7] dark:bg-[#35105E] dark:text-[#DAB9FF] dark:border-[#7135B5]/50">
              <Wrench className="w-3.5 h-3.5" />
              <span>WO Assigned</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-[#EEDBFF] border border-[#E8DDF7] dark:border-[#35105E] tabular-nums">
              <span>Total:</span>
              <AnimatedCount value={totalItems} />
              <span className="text-[#7A6A93] dark:text-[#A78BFA]">
                / <AnimatedCount value={assignedPool.length} /> WO
              </span>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex items-center min-w-0 sm:w-80">
              <Search className="w-4 h-4 text-[#81758F] dark:text-[#A78BFA] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={filters.searchQuery}
                onChange={e => setFilters(prev => ({ ...prev, searchQuery: e.target.value }))}
                placeholder="Cari WO Number, Customer Name, ID Customer..."
                aria-label="Cari WO Assigned berdasarkan WO Number, Customer Name, atau ID Customer"
                className="w-full pl-9 pr-8 py-2 min-h-[40px] rounded-xl text-xs bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white placeholder:text-[#8A7BA0] dark:placeholder:text-[#8E7AB8] border border-[#E8DDF7] dark:border-[#35105E] focus:outline-none focus:ring-2 focus:ring-[#7135B5]/35 dark:focus:ring-[#A380FE]/45"
              />
              {filters.searchQuery && (
                <button
                  type="button"
                  onClick={() => setFilters(prev => ({ ...prev, searchQuery: '' }))}
                  aria-label="Hapus pencarian WO Assigned"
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
                  const [k, d] = e.target.value.split(':') as [WoAssignedSortKey, WoAssignedSortDirection];
                  setSortKey(k);
                  setSortDir(d);
                }}
                aria-label="Urutkan WO Assigned"
                className="px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white border border-[#E8DDF7] dark:border-[#35105E] cursor-pointer"
              >
                <option value="appointmentDate:desc">Appointment Terbaru</option>
                <option value="appointmentDate:asc">Appointment Terlama</option>
                <option value="tanggalWo:desc">Tanggal WO Terbaru</option>
                <option value="woNumber:asc">WO Number (A–Z)</option>
                <option value="customerName:asc">Customer Name (A–Z)</option>
                <option value="installer:asc">Installer (A–Z)</option>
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

        {/* 6 Filter Controls + Reset Filters */}
        <div className="pt-3 border-t border-[#EFE6FA] dark:border-[#35105E] grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-7 gap-2.5 items-end">
          <label className="block space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#CEC0E8] flex items-center gap-1">
              <MapPin className="w-3 h-3 text-[#7135B5] dark:text-[#DAB9FF]" />
              Area
            </span>
            <select
              value={filters.area}
              onChange={e => setFilters(prev => ({ ...prev, area: e.target.value }))}
              aria-label="Filter Area"
              className="w-full px-2.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white border border-[#E8DDF7] dark:border-[#35105E] cursor-pointer"
            >
              <option value="ALL">Semua Area</option>
              {filterOptions.areas.map(area => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#CEC0E8] flex items-center gap-1">
              <Building2 className="w-3 h-3 text-[#7135B5] dark:text-[#DAB9FF]" />
              Contractor
            </span>
            <select
              value={filters.contractor}
              onChange={e => setFilters(prev => ({ ...prev, contractor: e.target.value }))}
              aria-label="Filter Contractor"
              className="w-full px-2.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white border border-[#E8DDF7] dark:border-[#35105E] cursor-pointer"
            >
              <option value="ALL">Semua Contractor</option>
              {filterOptions.contractors.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#CEC0E8] flex items-center gap-1">
              <Filter className="w-3 h-3 text-[#7135B5] dark:text-[#DAB9FF]" />
              Cluster
            </span>
            <select
              value={filters.cluster}
              onChange={e => setFilters(prev => ({ ...prev, cluster: e.target.value }))}
              aria-label="Filter Cluster"
              className="w-full px-2.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white border border-[#E8DDF7] dark:border-[#35105E] cursor-pointer"
            >
              <option value="ALL">Semua Cluster</option>
              {filterOptions.clusters.map(cl => (
                <option key={cl} value={cl}>
                  {cl}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#CEC0E8] flex items-center gap-1">
              <UserCheck className="w-3 h-3 text-[#7135B5] dark:text-[#DAB9FF]" />
              Installer
            </span>
            <select
              value={filters.installer}
              onChange={e => setFilters(prev => ({ ...prev, installer: e.target.value }))}
              aria-label="Filter Installer"
              className="w-full px-2.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white border border-[#E8DDF7] dark:border-[#35105E] cursor-pointer"
            >
              <option value="ALL">Semua Installer</option>
              {filterOptions.installers.map(inst => (
                <option key={inst} value={inst}>
                  {inst}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#CEC0E8] flex items-center gap-1">
              <Calendar className="w-3 h-3 text-[#7135B5] dark:text-[#DAB9FF]" />
              Tanggal WO
            </span>
            <input
              type="date"
              value={filters.tanggalWo}
              onChange={e => setFilters(prev => ({ ...prev, tanggalWo: e.target.value }))}
              aria-label="Filter Tanggal WO"
              className="w-full px-2.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white border border-[#E8DDF7] dark:border-[#35105E]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#CEC0E8] flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#7135B5] dark:text-[#DAB9FF]" />
              Appointment Date
            </span>
            <input
              type="date"
              value={filters.appointmentDate}
              onChange={e => setFilters(prev => ({ ...prev, appointmentDate: e.target.value }))}
              aria-label="Filter Appointment Date"
              className="w-full px-2.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold bg-[#FDFBFF] dark:bg-[#160D29] text-[#261442] dark:text-white border border-[#E8DDF7] dark:border-[#35105E]"
            />
          </label>

          <button
            type="button"
            onClick={handleResetFilters}
            disabled={activeFilterCount === 0}
            className="btn-3d-secondary px-3 py-2 min-h-[38px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed dark:bg-[#2A164E] dark:text-[#EEDBFF] dark:border-[#4B2C8A]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {dataLoadError && (
        <div className="rounded-2xl bg-[#FCE9EB] dark:bg-rose-950/40 border border-[#F3C5CA] dark:border-rose-800/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#9B2C37] dark:text-rose-200">
          <span className="font-semibold">Gagal memuat data terbaru: {dataLoadError}</span>
          <button
            type="button"
            onClick={handleRefresh}
            className="px-3 py-1.5 rounded-lg bg-white/80 dark:bg-rose-900/50 border border-[#F3C5CA] dark:border-rose-700 font-bold cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Main Data Container */}
      <div className="rounded-[22px] overflow-hidden bg-white/90 dark:bg-[#1E1238] border border-[#E8DDF7] dark:border-[#3B1D78] shadow-[0_14px_36px_-12px_rgba(53,16,94,0.10)] dark:shadow-lg">
        {isDataLoading && assignedPool.length === 0 ? (
          <div className="p-6">
            <LoadingSkeleton rows={6} />
          </div>
        ) : totalItems === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl mx-auto bg-[#F0EAFE] dark:bg-[#2A164E] border border-[#E8DDF7] dark:border-[#4B2C8A] flex items-center justify-center">
              <Wrench className="w-6 h-6 text-[#7135B5] dark:text-[#DAB9FF]" />
            </div>
            <h2 className="font-display text-base font-bold text-[#261442] dark:text-white">
              {activeFilterCount > 0
                ? 'Tidak ada WO Assigned yang cocok'
                : 'Belum ada Work Order berstatus Assigned'}
            </h2>
            <p className="text-xs text-[#5B4B73] dark:text-[#CEC0E8] max-w-md mx-auto">
              {activeFilterCount > 0
                ? 'Ubah atau reset filter pencarian untuk melihat Work Order yang sudah ditugaskan ke teknisi.'
                : 'Work Order yang sudah memiliki assignment teknisi/installer akan tampil di sini.'}
            </p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn-3d-lilac px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filter</span>
              </button>
            )}
          </div>
        ) : isCompactUI ? (
          /* Mobile Responsive Card View */
          <div className="p-3.5 space-y-3 bg-[#FDFBFF]/70 dark:bg-[#160D29]/50">
            {paginatedRows.map(row => (
              <article
                key={row.ticket.id}
                onClick={() => onSelectTicket?.(row.ticket)}
                className={`rounded-2xl bg-white dark:bg-[#1E1238] border border-[#E8DDF7] dark:border-[#3B1D78] p-4 space-y-3 shadow-sm ${
                  onSelectTicket ? 'cursor-pointer hover:border-[#7135B5]/50 dark:hover:border-[#A380FE]/50 transition-colors' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-[#261442] text-white dark:bg-[#35105E] dark:text-[#EEDBFF] inline-block">
                      {row.woNumber}
                    </span>
                    <h3 className="font-display text-sm font-extrabold text-[#261442] dark:text-white mt-1.5 truncate">
                      {row.customerName}
                    </h3>
                    <div className="font-mono text-[11px] text-[#5B4B73] dark:text-[#CEC0E8]">
                      ID Customer: {row.idCustomer} · Tanggal WO: {row.tanggalWo ? formatIndonesianWODate(row.tanggalWo) : '-'}
                    </div>
                  </div>
                  <div className="shrink-0">{renderApprovalCell(row)}</div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11.5px] bg-[#F8F4FE] dark:bg-[#160D29] rounded-xl p-3 border border-[#EFE6FA] dark:border-[#35105E]">
                  <div>
                    <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">Contractor</span>
                    <span className="font-semibold text-[#261442] dark:text-white truncate block">
                      {row.contractorName}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">Area / Cluster</span>
                    <span className="font-semibold text-[#261442] dark:text-white truncate block">
                      {row.area} · {row.cluster}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">Installer / Technician</span>
                    <span className="font-semibold text-[#261442] dark:text-white truncate block">
                      {row.installer}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA] block">Appointment &amp; Slot</span>
                    <span className="font-semibold text-[#261442] dark:text-white truncate block">
                      {row.appointmentDate ? formatIndonesianWODate(row.appointmentDate) : '-'} ({row.slotTime})
                    </span>
                  </div>
                  <div className="col-span-2 pt-1 border-t border-[#E8DDF7]/70 dark:border-[#35105E] flex items-center justify-between gap-2">
                    <span className="text-[10.5px] text-[#7A6A93] dark:text-[#A78BFA]">Status WO</span>
                    <StatusBadge status={row.statusWo} />
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          /* Desktop Table — Strictly 12 Required Columns in Exact Order */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1320px]">
              <thead>
                <tr className="bg-[#F6F1FE] dark:bg-[#160D29] border-b border-[#E8DDF7] dark:border-[#35105E] text-[11px] font-bold uppercase tracking-wider text-[#5B4B73] dark:text-[#DAB9FF]">
                  {COLUMNS.map(col => (
                    <th key={col.key} className="py-3.5 px-3.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortToggle(col.key)}
                        className="inline-flex items-center gap-1 hover:text-[#261442] dark:hover:text-white cursor-pointer"
                      >
                        <span>{col.label}</span>
                        {renderSortIcon(col.key)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6FA] dark:divide-[#2F1859] text-xs">
                {paginatedRows.map(row => (
                  <tr
                    key={row.ticket.id}
                    onClick={() => onSelectTicket?.(row.ticket)}
                    className={`hover:bg-[#F9F5FF] dark:hover:bg-[#241547]/70 transition-colors align-middle ${
                      onSelectTicket ? 'cursor-pointer' : ''
                    }`}
                  >
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span className="font-mono text-xs font-extrabold text-[#261442] dark:text-white">
                        {row.woNumber}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap font-mono text-[11px] text-[#5B4B73] dark:text-[#CEC0E8] tabular-nums">
                      {row.tanggalWo ? formatIndonesianWODate(row.tanggalWo) : '-'}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap font-mono text-[11px] font-semibold text-[#261442] dark:text-white tabular-nums">
                      {row.idCustomer}
                    </td>
                    <td className="py-3 px-3.5 max-w-[190px]">
                      <span className="font-bold text-[#261442] dark:text-white truncate block" title={row.customerName}>
                        {row.customerName}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 max-w-[165px]">
                      <span className="font-semibold text-[#261442] dark:text-white truncate block" title={row.contractorName}>
                        {row.contractorName}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 max-w-[140px]">
                      <span className="text-[#261442] dark:text-white truncate block" title={row.area}>
                        {row.area}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 max-w-[140px]">
                      <span className="text-[#5B4B73] dark:text-[#CEC0E8] truncate block" title={row.cluster}>
                        {row.cluster}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 max-w-[170px]">
                      <span className="font-semibold text-[#261442] dark:text-white truncate block" title={row.installer}>
                        {row.installer}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap font-semibold text-[#261442] dark:text-white">
                      {row.appointmentDate ? formatIndonesianWODate(row.appointmentDate) : '-'}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap font-mono text-[11px] text-[#5B4B73] dark:text-[#CEC0E8]">
                      {row.slotTime}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <StatusBadge status={row.statusWo} />
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">{renderApprovalCell(row)}</td>
                  </tr>
                ))}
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
            itemLabel="WO Assigned"
          />
        )}
      </div>
    </div>
  );
};
