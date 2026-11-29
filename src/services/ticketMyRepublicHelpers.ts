import {
  Ticket,
  DispatchApprovalHistoryEntry,
  ReopenHistoryEntry,
  UserRole
} from '../types';
import {
  getTicketCanonicalApprovalStatus,
  getDispatchApprovalOutcomeLabel,
  normalizeDispatchWoAgentStatus,
  isTicketClosed
} from './woLifecycleService';
import { getTicketAppointmentDate } from './appointmentDateParser';

export const MIN_REOPEN_REASON_LENGTH = 10;

export interface ReopenReasonValidationResult {
  valid: boolean;
  trimmed: string;
  error?: string;
}

export function validateReopenReason(rawReason: unknown): ReopenReasonValidationResult {
  const trimmed = typeof rawReason === 'string' ? rawReason.trim() : '';
  if (!trimmed) {
    return {
      valid: false,
      trimmed: '',
      error: 'Alasan pembukaan kembali ticket (Reason for Re-open) wajib diisi.'
    };
  }
  if (trimmed.length < MIN_REOPEN_REASON_LENGTH) {
    return {
      valid: false,
      trimmed,
      error: `Alasan Re-open minimal ${MIN_REOPEN_REASON_LENGTH} karakter (saat ini ${trimmed.length} karakter).`
    };
  }
  return { valid: true, trimmed };
}

export interface WibDayBounds {
  dateWIB: string;
  startIso: string;
  endIso: string;
  startMs: number;
  endMs: number;
  label: string;
}

/**
 * Computes exact UTC timestamps for a calendar day in Asia/Jakarta (WIB, fixed UTC+7):
 * [YYYY-MM-DD 00:00:00.000 WIB, YYYY-MM-DD 23:59:59.999 WIB]
 */
export function getWibDayBoundsIso(dateWib: string): WibDayBounds {
  const clean = /^\d{4}-\d{2}-\d{2}$/.test(String(dateWib || '').trim())
    ? String(dateWib).trim()
    : toWibDateOnly(new Date().toISOString()) || '1970-01-01';
  const startDate = new Date(`${clean}T00:00:00.000+07:00`);
  const endDate = new Date(`${clean}T23:59:59.999+07:00`);
  return {
    dateWIB: clean,
    startIso: startDate.toISOString(),
    endIso: endDate.toISOString(),
    startMs: startDate.getTime(),
    endMs: endDate.getTime(),
    label: '00:00:00 – 23:59:59 WIB'
  };
}

export function toWibDateOnly(isoStr?: string | null): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(d);
  } catch {
    return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  }
}

export function isTimestampInWibDate(
  isoStr: string | null | undefined,
  targetDateWIB: string
): boolean {
  if (!isoStr || !targetDateWIB) return false;
  const parsed = new Date(isoStr);
  const ms = parsed.getTime();
  if (Number.isNaN(ms)) return false;
  const bounds = getWibDayBoundsIso(targetDateWIB);
  return ms >= bounds.startMs && ms <= bounds.endMs;
}

/**
 * Extracts chronological Dispatch Approval history (newest first), preserving legacy single-field approvals.
 */
export function getDispatchApprovalHistoryList(ticket: Ticket | null | undefined): DispatchApprovalHistoryEntry[] {
  if (!ticket) return [];

  const history: DispatchApprovalHistoryEntry[] = Array.isArray(ticket.approvalHistory)
    ? [...ticket.approvalHistory].filter(Boolean)
    : [];

  // Backfill from active ticket fields if approvalHistory is empty (legacy records)
  const isApprovedNow = getTicketCanonicalApprovalStatus(ticket) === 'APPROVED';
  if (
    history.length === 0 &&
    (isApprovedNow || Boolean(ticket.approvedAt) || Boolean(ticket.dispatchApprovalStatus))
  ) {
    const inferredAgent =
      normalizeDispatchWoAgentStatus(ticket.statusWOAgent) ||
      normalizeDispatchWoAgentStatus(ticket.dispatchApprovalStatus) ||
      'Done';
    history.push({
      id: `legacy_app_${ticket.id}`,
      timestamp: ticket.approvedAt || ticket.closedAt || ticket.updatedAt || ticket.createdAt,
      approvedBy: ticket.approvedBy || ticket.closedBy || 'Dispatch',
      approvedById: ticket.approvedById || ticket.closedById,
      approvalStatus: 'APPROVED',
      dispatchApprovalStatus:
        ticket.dispatchApprovalStatus || getDispatchApprovalOutcomeLabel(inferredAgent),
      woAgentStatus: ticket.statusWOAgent || inferredAgent,
      ticketResult: ticket.ticketResult || 'Closed',
      approvalNotes: ticket.approvalNotes || ticket.closeNotes || '',
      reportStatusLabel: ticket.reportStatusLabel
    });
  }

  // Also backfill from reopenHistory previousApprovedAt if still empty (safety fallback)
  if (history.length === 0 && Array.isArray(ticket.reopenHistory) && ticket.reopenHistory.length > 0) {
    for (const r of ticket.reopenHistory) {
      if (r && (r.previousApprovedAt || r.previousApprovedBy || r.previousDispatchApprovalStatus)) {
        const inferredAgent =
          normalizeDispatchWoAgentStatus(r.previousWoAgentStatus) ||
          normalizeDispatchWoAgentStatus(r.previousDispatchApprovalStatus) ||
          'Done';
        history.push({
          id: `reopen_prev_app_${r.id}`,
          timestamp: r.previousApprovedAt || r.timestamp,
          approvedBy: r.previousApprovedBy || 'Dispatch',
          approvedById: (r as any).previousApprovedById || ticket.approvedById || ticket.closedById,
          approvalStatus: 'APPROVED',
          dispatchApprovalStatus:
            r.previousDispatchApprovalStatus || getDispatchApprovalOutcomeLabel(inferredAgent),
          woAgentStatus: r.previousWoAgentStatus || inferredAgent,
          ticketResult: r.previousTicketResult || 'Closed',
          approvalNotes: r.previousApprovalNotes || ''
        });
      }
    }
  }

  // Also recover from progressReports if an earlier version was approved
  if (history.length === 0 && Array.isArray(ticket.progressReports)) {
    const approvedReport = ticket.progressReports.find(
      p => p && String(p.approvalStatus || '').trim().toUpperCase() === 'APPROVED'
    );
    if (approvedReport) {
      const inferredAgent =
        normalizeDispatchWoAgentStatus((approvedReport as any).finalWoStatus) ||
        normalizeDispatchWoAgentStatus((approvedReport as any).dispatchApprovalStatus) ||
        'Done';
      history.push({
        id: `rep_app_${approvedReport.id}`,
        timestamp: approvedReport.approvedAt || approvedReport.timestamp,
        approvedBy: approvedReport.approvedBy || 'Dispatch',
        approvedById: approvedReport.approvedById,
        approvalStatus: 'APPROVED',
        dispatchApprovalStatus:
          (approvedReport as any).dispatchApprovalStatus || getDispatchApprovalOutcomeLabel(inferredAgent),
        woAgentStatus: (approvedReport as any).finalWoStatus || inferredAgent,
        ticketResult: (approvedReport as any).ticketResult || 'Closed',
        approvalNotes: approvedReport.approvalNotes || '',
        reportStatusLabel: approvedReport.reportStatusLabel || approvedReport.reportStatus
      });
    }
  }

  return history.sort(
    (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
  );
}

export function getLatestDispatchApprovalRecord(
  ticket: Ticket | null | undefined
): DispatchApprovalHistoryEntry | null {
  const list = getDispatchApprovalHistoryList(ticket);
  return list.length > 0 ? list[0] : null;
}

/**
 * Extracts chronological Re-open history (newest first).
 */
export function getReopenHistoryList(ticket: Ticket | null | undefined): ReopenHistoryEntry[] {
  if (!ticket) return [];

  const list: ReopenHistoryEntry[] = Array.isArray(ticket.reopenHistory)
    ? [...ticket.reopenHistory].filter(Boolean)
    : [];

  if (list.length === 0 && (ticket.reopenedAt || (ticket.reopenReason && String(ticket.reopenReason).trim()))) {
    list.push({
      id: `legacy_reopen_${ticket.id}`,
      timestamp: ticket.reopenedAt || ticket.updatedAt || ticket.createdAt,
      performedBy: ticket.reopenedBy || ticket.updatedBy || 'Dispatch',
      performedById: ticket.reopenedById,
      reason: ticket.reopenReason || 'Ticket dibuka kembali',
      newApprovalStatus: ticket.approvalStatus,
      newWoAgentStatus: ticket.statusWOAgent,
      newTicketResult: ticket.ticketResult
    });
  }

  return list.sort(
    (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
  );
}

/**
 * Strictly compares the approval's Dispatch account identity (`approvedById`)
 * against the logged-in user's stable account identifiers (never display name).
 */
export function matchesDispatchApproverIdentity(
  approval: DispatchApprovalHistoryEntry | null | undefined,
  actorIds: Array<string | undefined | null>
): boolean {
  if (!approval) return false;
  const approvedById = String(approval.approvedById || '').trim();
  if (!approvedById) return false;

  const validActorIds = new Set(
    actorIds
      .map(id => String(id || '').trim())
      .filter(Boolean)
  );
  if (validActorIds.size === 0) return false;
  return validActorIds.has(approvedById);
}

export interface EvaluateTicketMyRepublicOptions {
  todayWIB?: string;
  enforceTodayWIB?: boolean;
  actorUserId?: string;
  actorAuthUserId?: string;
  actorUserIds?: Array<string | undefined | null>;
  enforceActorScope?: boolean;
}

export interface TicketMyRepublicEvaluation {
  includeInTicketMyRepublic: boolean;
  hasDispatchApprovalData: boolean;
  isCurrentlyApproved: boolean;
  hasReopenHistory: boolean;
  isCurrentlyReopened: boolean;
  isEligibleForReopen: boolean;
  canActorReopen: boolean;
  ineligibleReason: string | null;
  latestApproval: DispatchApprovalHistoryEntry | null;
  latestTodayApproval: DispatchApprovalHistoryEntry | null;
  latestReopen: ReopenHistoryEntry | null;
  reopenCount: number;
  approvedOnTodayWIB: boolean;
  matchesActorDispatchScope: boolean;
}

export function evaluateTicketMyRepublicStatus(
  ticket: Ticket | null | undefined,
  actorRole?: UserRole | string,
  options: EvaluateTicketMyRepublicOptions = {}
): TicketMyRepublicEvaluation {
  if (!ticket || ticket.isDeleted || ticket.isArchived) {
    return {
      includeInTicketMyRepublic: false,
      hasDispatchApprovalData: false,
      isCurrentlyApproved: false,
      hasReopenHistory: false,
      isCurrentlyReopened: false,
      isEligibleForReopen: false,
      canActorReopen: false,
      ineligibleReason: 'Ticket tidak tersedia atau telah diarsipkan.',
      latestApproval: null,
      latestTodayApproval: null,
      latestReopen: null,
      reopenCount: 0,
      approvedOnTodayWIB: false,
      matchesActorDispatchScope: false
    };
  }

  const canonicalApproval = getTicketCanonicalApprovalStatus(ticket);
  const ticketResultLower = String(ticket.ticketResult || '').trim().toLowerCase();
  const isCurrentlyApproved = canonicalApproval === 'APPROVED' && ticketResultLower !== 'open';

  const approvalList = getDispatchApprovalHistoryList(ticket);
  const reopenList = getReopenHistoryList(ticket);
  const latestApproval = approvalList[0] || null;
  const latestReopen = reopenList[0] || null;
  const hasDispatchApprovalData = Boolean(latestApproval);
  const hasReopenHistory = reopenList.length > 0;
  const isCurrentlyReopened = !isCurrentlyApproved && hasReopenHistory;

  const targetTodayWIB = String(options.todayWIB || '').trim();
  const latestTodayApproval = targetTodayWIB
    ? approvalList.find(a => isTimestampInWibDate(a.timestamp, targetTodayWIB)) || null
    : null;
  const approvedOnTodayWIB = Boolean(latestTodayApproval);

  const actorIds = [
    options.actorUserId,
    options.actorAuthUserId,
    ...(Array.isArray(options.actorUserIds) ? options.actorUserIds : [])
  ].filter((v): v is string => Boolean(v && String(v).trim()));

  const isDispatchRole = actorRole === 'dispatch';
  const isSuperAdminRole = actorRole === 'super_admin';
  const shouldEnforceToday = Boolean(options.enforceTodayWIB && targetTodayWIB);
  const shouldEnforceActorScope =
    isDispatchRole && Boolean(options.enforceActorScope || actorIds.length > 0);

  const activeApprovalForScope = shouldEnforceToday ? latestTodayApproval : latestApproval;
  const matchesActorDispatchScope = isSuperAdminRole
    ? true
    : isDispatchRole
    ? shouldEnforceActorScope
      ? matchesDispatchApproverIdentity(activeApprovalForScope, actorIds)
      : true
    : true;

  let includeInTicketMyRepublic = isCurrentlyApproved || hasReopenHistory;

  if (shouldEnforceToday) {
    // Only include WOs with actual Dispatch approval/verification timestamp today (WIB)
    includeInTicketMyRepublic = includeInTicketMyRepublic && approvedOnTodayWIB;
  }

  if (shouldEnforceActorScope) {
    includeInTicketMyRepublic = includeInTicketMyRepublic && matchesActorDispatchScope;
  }

  const isEligibleForReopen = isCurrentlyApproved;
  const isAuthorizedActor = isDispatchRole || isSuperAdminRole;
  const canActorReopen = isEligibleForReopen && isAuthorizedActor;

  let ineligibleReason: string | null = null;
  if (isCurrentlyReopened) {
    ineligibleReason = 'Ticket sudah dibuka kembali (Re-opened) dan sedang aktif di proses operasional.';
  } else if (!isEligibleForReopen) {
    ineligibleReason = 'Ticket belum berstatus Approved Dispatch.';
  } else if (!isAuthorizedActor) {
    ineligibleReason = 'Hanya role Dispatch atau Super Admin yang dapat melakukan Re-open Ticket.';
  }

  return {
    includeInTicketMyRepublic,
    hasDispatchApprovalData,
    isCurrentlyApproved,
    hasReopenHistory,
    isCurrentlyReopened,
    isEligibleForReopen,
    canActorReopen,
    ineligibleReason,
    latestApproval: activeApprovalForScope || latestApproval,
    latestTodayApproval,
    latestReopen,
    reopenCount: Math.max(reopenList.length, Number(ticket.reopenCount || 0)),
    approvedOnTodayWIB,
    matchesActorDispatchScope
  };
}

/**
 * Antrean Verifikasi QC strictly excludes APPROVED and Closed tickets.
 * Approved tickets move immediately to Ticket MyRepublic and only return if legitimately Re-opened.
 */
export function isEligibleForVerificationQueue(ticket: Ticket | null | undefined): boolean {
  if (!ticket || ticket.isDeleted || ticket.isArchived) return false;
  if (getTicketCanonicalApprovalStatus(ticket) === 'APPROVED') return false;
  if (isTicketClosed(ticket)) return false;
  return true;
}

export interface TicketMyRepublicSummary {
  totalInCenter: number;
  totalApproved: number;
  totalEligibleForReopen: number;
  totalAlreadyReopened: number;
  approvedTodayWIB: number;
  reopenedTodayWIB: number;
  approvedDone: number;
  approvedPending: number;
  approvedReschedule: number;
  approvedCancel: number;
}

export function computeTicketMyRepublicSummary(
  tickets: Ticket[],
  todayWIB: string,
  actorRole?: UserRole | string,
  options: EvaluateTicketMyRepublicOptions = {}
): TicketMyRepublicSummary {
  let totalInCenter = 0;
  let totalApproved = 0;
  let totalEligibleForReopen = 0;
  let totalAlreadyReopened = 0;
  let approvedTodayWIB = 0;
  let reopenedTodayWIB = 0;
  let approvedDone = 0;
  let approvedPending = 0;
  let approvedReschedule = 0;
  let approvedCancel = 0;

  const evalOptions: EvaluateTicketMyRepublicOptions = {
    ...options,
    todayWIB: options.todayWIB || todayWIB
  };

  for (const t of tickets || []) {
    const evalState = evaluateTicketMyRepublicStatus(t, actorRole, evalOptions);
    if (!evalState.includeInTicketMyRepublic) continue;

    totalInCenter++;
    if (evalState.isCurrentlyApproved) {
      totalApproved++;
      const outcome =
        normalizeDispatchWoAgentStatus(evalState.latestApproval?.woAgentStatus) ||
        normalizeDispatchWoAgentStatus(evalState.latestApproval?.dispatchApprovalStatus) ||
        normalizeDispatchWoAgentStatus(t.statusWOAgent) ||
        normalizeDispatchWoAgentStatus(t.dispatchApprovalStatus) ||
        'Done';
      if (outcome === 'Done') approvedDone++;
      else if (outcome === 'Pending') approvedPending++;
      else if (outcome === 'Reschedule') approvedReschedule++;
      else if (outcome === 'Cancel') approvedCancel++;
    }
    if (evalState.isEligibleForReopen) totalEligibleForReopen++;
    if (evalState.hasReopenHistory) totalAlreadyReopened++;

    if (evalState.latestApproval?.timestamp && isTimestampInWibDate(evalState.latestApproval.timestamp, todayWIB)) {
      approvedTodayWIB++;
    }
    if (evalState.latestReopen?.timestamp && isTimestampInWibDate(evalState.latestReopen.timestamp, todayWIB)) {
      reopenedTodayWIB++;
    }
  }

  return {
    totalInCenter,
    totalApproved,
    totalEligibleForReopen,
    totalAlreadyReopened,
    approvedTodayWIB,
    reopenedTodayWIB,
    approvedDone,
    approvedPending,
    approvedReschedule,
    approvedCancel
  };
}

export function getTicketMyRepublicAppointmentDate(ticket: Ticket): string {
  return getTicketAppointmentDate(ticket) || '';
}

function cleanDisplayText(value: unknown): string {
  if (value === undefined || value === null) return '';
  const str = String(value).trim();
  if (!str || str === '-' || str === 'null' || str === 'undefined') return '';
  return str;
}

export function getTicketReportInstallerLabel(ticket: Ticket): string {
  const latestReport = Array.isArray(ticket.progressReports) ? ticket.progressReports[0] : undefined;
  return (
    cleanDisplayText(
      ticket.reportStatusLabel ||
        latestReport?.reportStatusLabel ||
        latestReport?.reportStatus ||
        ticket.technicalReport?.workResult ||
        ticket.statusWOInstaller
    ) || '-'
  );
}

export function getTicketRemarksInstallerText(ticket: Ticket): string {
  const latestReport = Array.isArray(ticket.progressReports) ? ticket.progressReports[0] : undefined;
  return (
    cleanDisplayText(
      ticket.remarksWOInstaller ||
        latestReport?.remarksReport ||
        ticket.technicalReport?.additionalNotes ||
        ticket.technicalReport?.technicalDescription
    ) || '-'
  );
}

export function getTicketRemarksDispatchText(
  ticket: Ticket,
  latestApproval?: DispatchApprovalHistoryEntry | null
): string {
  return (
    cleanDisplayText(
      latestApproval?.approvalNotes ||
        ticket.approvalNotes ||
        ticket.remarksAgent ||
        ticket.closeNotes
    ) || '-'
  );
}

export function getTicketCustomerAddressText(ticket: Ticket): string {
  return (
    cleanDisplayText(ticket.streetName || ticket.address || ticket.streetAlternatif) || '-'
  );
}

export type TicketMyRepublicSortKey =
  | 'approvalDate'
  | 'woNumber'
  | 'customerName'
  | 'appointmentDate'
  | 'contractor'
  | 'area'
  | 'picDispatch';

export interface TicketMyRepublicDailyQueryParams {
  search?: string;
  sortBy?: TicketMyRepublicSortKey | string;
  sortDir?: 'asc' | 'desc' | string;
  page?: number;
  limit?: number | 'ALL' | string;
}

export interface TicketMyRepublicDailyMonitoringResult {
  tickets: Ticket[];
  total: number;
  totalAuthorizedToday: number;
  page: number;
  limit: number | 'ALL';
  totalPages: number;
  summary: TicketMyRepublicSummary;
  operationalDateWIB: string;
  wibRange: {
    startIso: string;
    endIso: string;
    label: string;
  };
  roleScope: 'ALL_DISPATCH' | 'PERSONAL_DISPATCH';
}

/**
 * Authoritative daily Ticket MyRepublic filter, deduplicator, KPI summary builder, sorter, and paginator.
 * Used identically on the Express backend (source of truth) and in unit tests.
 */
export function buildTicketMyRepublicDailyMonitoringPayload(
  rawTickets: Ticket[],
  actor: { role: UserRole | string; id: string; authUserId?: string; firebaseUid?: string },
  todayWIB: string,
  query: TicketMyRepublicDailyQueryParams = {}
): TicketMyRepublicDailyMonitoringResult {
  const bounds = getWibDayBoundsIso(todayWIB);
  const evalOptions: EvaluateTicketMyRepublicOptions = {
    todayWIB,
    enforceTodayWIB: true,
    actorUserId: actor.id,
    actorAuthUserId: actor.authUserId || actor.firebaseUid,
    enforceActorScope: actor.role === 'dispatch'
  };

  // Deduplicate by ticket.id / woNumber while filtering strictly to today's WIB approvals within role scope
  const deduped = new Map<string, { ticket: Ticket; evalState: TicketMyRepublicEvaluation }>();
  for (const ticket of rawTickets || []) {
    if (!ticket || !ticket.id) continue;
    const evalState = evaluateTicketMyRepublicStatus(ticket, actor.role, evalOptions);
    if (!evalState.includeInTicketMyRepublic) continue;

    const dedupeKey = String(ticket.id || ticket.woNumber).trim();
    if (!deduped.has(dedupeKey)) {
      deduped.set(dedupeKey, { ticket, evalState });
    }
  }

  const authorizedItems = Array.from(deduped.values());
  const authorizedTickets = authorizedItems.map(item => item.ticket);
  const summary = computeTicketMyRepublicSummary(authorizedTickets, todayWIB, actor.role, evalOptions);

  const q = String(query.search || '').trim().toLowerCase();
  const filteredItems = q
    ? authorizedItems.filter(({ ticket, evalState }) => {
        const fields = [
          ticket.woNumber,
          ticket.idCustomer,
          ticket.customerId,
          ticket.customerName,
          ticket.streetName,
          ticket.address,
          ticket.area,
          ticket.city,
          ticket.clusterName,
          ticket.contactorName,
          ticket.contractorName,
          ticket.installerName,
          evalState.latestApproval?.approvedBy,
          ticket.approvedBy,
          getTicketReportInstallerLabel(ticket),
          getTicketRemarksInstallerText(ticket),
          getTicketRemarksDispatchText(ticket, evalState.latestApproval),
          ticket.statusWOAgent
        ];
        return fields.some(val => String(val || '').toLowerCase().includes(q));
      })
    : authorizedItems;

  const validSortKeys: TicketMyRepublicSortKey[] = [
    'approvalDate',
    'woNumber',
    'customerName',
    'appointmentDate',
    'contractor',
    'area',
    'picDispatch'
  ];
  const sortBy: TicketMyRepublicSortKey = validSortKeys.includes(query.sortBy as TicketMyRepublicSortKey)
    ? (query.sortBy as TicketMyRepublicSortKey)
    : 'approvalDate';
  const sortDir: 'asc' | 'desc' =
    String(query.sortDir || '').toLowerCase() === 'asc' ? 'asc' : 'desc';
  const dirMultiplier = sortDir === 'asc' ? 1 : -1;

  const sortedItems = [...filteredItems].sort((a, b) => {
    switch (sortBy) {
      case 'woNumber':
        return String(a.ticket.woNumber || '').localeCompare(String(b.ticket.woNumber || '')) * dirMultiplier;
      case 'customerName':
        return String(a.ticket.customerName || '').localeCompare(String(b.ticket.customerName || '')) * dirMultiplier;
      case 'appointmentDate':
        return (
          (getTicketAppointmentDate(a.ticket) || '').localeCompare(
            getTicketAppointmentDate(b.ticket) || ''
          ) * dirMultiplier
        );
      case 'contractor':
        return (
          String(a.ticket.contactorName || a.ticket.contractorName || '').localeCompare(
            String(b.ticket.contactorName || b.ticket.contractorName || '')
          ) * dirMultiplier
        );
      case 'area':
        return (
          String(a.ticket.area || a.ticket.city || '').localeCompare(
            String(b.ticket.area || b.ticket.city || '')
          ) * dirMultiplier
        );
      case 'picDispatch':
        return (
          String(a.evalState.latestApproval?.approvedBy || a.ticket.approvedBy || '').localeCompare(
            String(b.evalState.latestApproval?.approvedBy || b.ticket.approvedBy || '')
          ) * dirMultiplier
        );
      case 'approvalDate':
      default: {
        const aMs = new Date(a.evalState.latestApproval?.timestamp || a.ticket.approvedAt || a.ticket.updatedAt || 0).getTime() || 0;
        const bMs = new Date(b.evalState.latestApproval?.timestamp || b.ticket.approvedAt || b.ticket.updatedAt || 0).getTime() || 0;
        const diff = (aMs - bMs) * dirMultiplier;
        if (diff !== 0) return diff;
        return String(a.ticket.woNumber || '').localeCompare(String(b.ticket.woNumber || ''));
      }
    }
  });

  const isAllLimit = String(query.limit || '').trim().toUpperCase() === 'ALL';
  const numericLimit = isAllLimit
    ? Math.max(1, sortedItems.length)
    : Math.min(500, Math.max(1, Number(query.limit || 25) || 25));
  const total = sortedItems.length;
  const totalPages = isAllLimit ? 1 : Math.max(1, Math.ceil(total / numericLimit));
  const requestedPage = Math.max(1, Number(query.page || 1) || 1);
  const safePage = Math.min(requestedPage, totalPages);

  const pagedTickets = isAllLimit
    ? sortedItems.map(item => item.ticket)
    : sortedItems
        .slice((safePage - 1) * numericLimit, safePage * numericLimit)
        .map(item => item.ticket);

  return {
    tickets: pagedTickets,
    total,
    totalAuthorizedToday: authorizedTickets.length,
    page: safePage,
    limit: isAllLimit ? 'ALL' : numericLimit,
    totalPages,
    summary,
    operationalDateWIB: todayWIB,
    wibRange: {
      startIso: bounds.startIso,
      endIso: bounds.endIso,
      label: bounds.label
    },
    roleScope: actor.role === 'super_admin' ? 'ALL_DISPATCH' : 'PERSONAL_DISPATCH'
  };
}

