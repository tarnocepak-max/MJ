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
  latestReopen: ReopenHistoryEntry | null;
  reopenCount: number;
}

export function evaluateTicketMyRepublicStatus(
  ticket: Ticket | null | undefined,
  actorRole?: UserRole | string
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
      latestReopen: null,
      reopenCount: 0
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

  const includeInTicketMyRepublic = isCurrentlyApproved || hasReopenHistory;
  const isEligibleForReopen = isCurrentlyApproved;
  const isAuthorizedActor = actorRole === 'dispatch' || actorRole === 'super_admin';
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
    latestApproval,
    latestReopen,
    reopenCount: Math.max(reopenList.length, Number(ticket.reopenCount || 0))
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
}

function toWibDateOnly(isoStr?: string | null): string {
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
    return isoStr.slice(0, 10);
  }
}

export function computeTicketMyRepublicSummary(
  tickets: Ticket[],
  todayWIB: string,
  actorRole?: UserRole | string
): TicketMyRepublicSummary {
  let totalInCenter = 0;
  let totalApproved = 0;
  let totalEligibleForReopen = 0;
  let totalAlreadyReopened = 0;
  let approvedTodayWIB = 0;
  let reopenedTodayWIB = 0;

  for (const t of tickets || []) {
    const evalState = evaluateTicketMyRepublicStatus(t, actorRole);
    if (!evalState.includeInTicketMyRepublic) continue;

    totalInCenter++;
    if (evalState.isCurrentlyApproved) totalApproved++;
    if (evalState.isEligibleForReopen) totalEligibleForReopen++;
    if (evalState.hasReopenHistory) totalAlreadyReopened++;

    if (evalState.latestApproval?.timestamp && toWibDateOnly(evalState.latestApproval.timestamp) === todayWIB) {
      approvedTodayWIB++;
    }
    if (evalState.latestReopen?.timestamp && toWibDateOnly(evalState.latestReopen.timestamp) === todayWIB) {
      reopenedTodayWIB++;
    }
  }

  return {
    totalInCenter,
    totalApproved,
    totalEligibleForReopen,
    totalAlreadyReopened,
    approvedTodayWIB,
    reopenedTodayWIB
  };
}

export function getTicketMyRepublicAppointmentDate(ticket: Ticket): string {
  return getTicketAppointmentDate(ticket) || '';
}
