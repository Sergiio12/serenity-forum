/**
 * Staff-side contracts: reports, sanctions, appeals, quarantine, word filters,
 * warnings and safety signals. Re-exported from `api.models.ts`, so features
 * keep importing from there; this file only keeps the main catalogue readable.
 */
import type { MemberCard, ReportStatus } from './api.models';

// ---- Reports and sanctions (staff) ----

/** The reported message or wall post, flattened for the queue. */
export interface ReportedContent {
  authorUsername: string;
  excerpt: string;
  createdAt: string;
  sensitive: boolean;
}

export interface Report {
  id: number;
  postId: number;
  postKey?: string | null;
  threadId: number | null;
  threadTitle: string | null;
  reporterUsername: string;
  reason: string;
  category: 'RULE_BREAK' | 'SPAM';
  status: ReportStatus;
  resolutionNote: string | null;
  handledByUsername: string | null;
  createdAt: string;
  handledAt: string | null;
  /** Where the reported content lives: a thread, a member wall, or nowhere once deleted. */
  contextType?: 'HILO' | 'MURO' | 'ELIMINADO';
  contextLabel?: string | null;
  contextOwner?: string | null;
  /** The reported content itself, so the queue can be read in place. */
  content?: ReportedContent | null;
}

/** Verdict applied to a batch of queued reports. */
export type BulkReportAction = 'RESOLVE' | 'DISMISS';

/** Outcome of a batch verdict. */
export interface BulkReportResult {
  requested: number;
  processed: number;
  skipped: number;
}

/** Staff dossier of one member, shown next to a complaint. */
export interface MemberContext {
  username: string;
  role: string;
  staff: boolean;
  joinedAt: string;
  warningPoints: number;
  warningCount: number;
  noteCount: number;
  contentReports: number;
  openContentReports: number;
  reportsFiled: number;
  banned: boolean;
  bannedUntil: string | null;
  muted: boolean;
  mutedUntil: string | null;
  isolationCount: number;
}

export interface MemberNote {
  id: number;
  authorUsername: string;
  note: string;
  createdAt: string;
}

export interface LogEntry {
  id: number;
  moderatorUsername: string;
  action: string;
  targetType: string;
  targetLabel: string;
  detail: string | null;
  createdAt: string;
}

export interface ModerationOverview {
  openReports: number;
  resolvedReports: number;
  bannedUsers: number;
  mutedUsers: number;
  deletedThreads: number;
  logEntries: number;
  activeBans: number;
  openAppeals: number;
  isolations: number;
  warnings: number;
  /** Messages held in the quarantine, waiting for a verdict. */
  quarantined: number;
  /** Everything waiting for a human verdict: open reports + open appeals + quarantined. */
  pending: number;
}

export interface Ban {
  id: number;
  username: string;
  issuedByUsername: string;
  reason: string;
  createdAt: string;
  expiresAt: string | null;
  /** -1 = permanente; 0 = ya vencida; n = segundos restantes. */
  remainingSeconds: number;
  liftedAt: string | null;
  liftedByUsername: string | null;
  liftNote: string | null;
  avatarUrl?: string | null;
}

export interface Appeal {
  id: number;
  username: string;
  banId: number;
  message: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  assignedToUsername: string | null;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  banReason: string;
  banCreatedAt: string;
  banExpiresAt: string | null;
}

export interface Isolation {
  id: number;
  username: string;
  targetUsername: string;
  reason: string | null;
  issuedByUsername: string;
  createdAt: string;
  avatarUrl?: string | null;
}

export interface SanctionAppeal {
  id: number;
  message: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  assignedToUsername: string | null;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface SanctionView {
  banned: boolean;
  /** Identifies the decision shown, so a draft cannot be sent against a later sanction. */
  banId?: number | null;
  reason: string | null;
  issuedByUsername: string | null;
  createdAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number;
  appeal: SanctionAppeal | null;
  isolatedFrom: string[];
}

/** A message waiting in the anti-spam quarantine (staff queue). */
export interface QuarantinedPost {
  postId: number;
  postKey?: string;
  threadId: number;
  threadKey?: string;
  threadTitle: string;
  author: MemberCard;
  content: string;
  createdAt: string;
  /** The author marked it as sensitive: the queue covers it until the reviewer asks. */
  sensitiveContent?: boolean;
}

/** What a word filter does with the message that trips it. */
export type WordFilterAction = 'QUARANTINE' | 'BLOCK';

/** An automoderation rule, with how many messages it has already caught. */
export interface WordFilter {
  id: number;
  pattern: string;
  action: WordFilterAction;
  enabled: boolean;
  hits: number;
  createdByUsername: string | null;
  createdAt: string;
}

/** Staff-only hint of a possibly related account. */
export interface RelatedAccount {
  member: MemberCard;
  sharesLastAddress: boolean;

  /** How many login addresses back the hypothesis (server counts them). */
  sharedAccesses?: number;
}

export interface Warning {
  id: number;
  username: string;
  issuedByUsername: string;
  reason: string;
  points: number;
  createdAt: string;
  avatarUrl?: string | null;
}

// ---- Safety signals (staff) ----

export type SafetySeverity = 'HIGH' | 'MEDIUM';
export type SafetySignalSource = 'LEXICON' | 'MEMBER_REPORT';
export type SafetyContentType = 'POST' | 'PROFILE_POST' | 'PROFILE_COMMENT';
export type SafetySignalStatus = 'OPEN' | 'REVIEWED';
export type SafetyOutcome = 'SUPPORT_OFFERED' | 'NO_ACTION' | 'FALSE_POSITIVE' | 'ESCALATED';

/** One entry of the safety queue (`GET /api/moderation/safety`). */
export interface SafetySignal {
  key: string;
  member: MemberCard;
  source: SafetySignalSource;
  severity: SafetySeverity;
  contentType: SafetyContentType;
  threadId: number | null;
  threadKey: string | null;
  threadTitle: string | null;
  postId: number | null;
  postKey: string | null;
  profilePostId: number | null;
  profileCommentId: number | null;
  profileOwnerUsername: string | null;
  /** Live excerpt of the content; `null` when it was deleted. */
  excerpt: string | null;
  contentDeleted: boolean;
  matchedTerms: string[];
  reporterUsername: string | null;
  reporterNote: string | null;
  /** Who produced the verdict: `lexicon`, a classifier id such as `local-rules`, or `null` for member reports. */
  assessedBy: string | null;
  /** What the assessor wants the reviewer to know (a cue it saw, a severity it lowered). */
  assessmentNote: string | null;
  status: SafetySignalStatus;
  outcome: SafetyOutcome | null;
  reviewNote: string | null;
  reviewedByUsername: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

/** Counters of the safety queue. */
export interface SafetyOverview {
  open: number;
  openHigh: number;
  reviewed: number;
}

/** One entry of the safety lexicon (`/api/admin/safety-terms`). */
export interface SafetyTerm {
  id: number;
  pattern: string;
  severity: SafetySeverity;
  enabled: boolean;
  createdAt: string;
  /** Kept signals that named this term (within the retention window). */
  signals: number;
  /** Of those, how many a person closed as a false positive. */
  falsePositives: number;
}
