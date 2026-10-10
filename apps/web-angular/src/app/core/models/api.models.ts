/**
 * Data Transfer Objects mirroring the backend REST API responses.
 * Kept in one place so features stay in sync with the API contract.
 */

export interface MemberCard {
  username: string;
  role: 'MEMBER' | 'STAFF' | 'ADMIN';
  title: string;
  trophyPoints: number;
  postCount: number;
  likesReceived: number;
  staff: boolean;
  online: boolean;
  createdAt: string;
  banned: boolean;
  mutedUntil: string | null;
  lastSeenAt: string | null;
  /** Relative public endpoint; null when the member has no uploaded avatar. */
  avatarUrl?: string | null;
}

export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

/** `CONCERN` is «me preocupa esta persona»: it also opens a safety signal. */
export type ReportCategory = 'RULE_BREAK' | 'SPAM' | 'CONCERN';

export type NotificationType = 'REPLY' | 'LIKE' | 'THANK' | 'MESSAGE' | 'PROFILE_POST' | 'THREAD_MODERATED' | 'SANCTION'
  | 'SANCTION_LIFTED' | 'ROLE_CHANGE' | 'REPORT_CLOSED' | 'MENTION' | 'FOLLOW' | 'WARNING' | 'SAFETY_SIGNAL';

/** A comment under a profile wall post, likeable on its own. */
export interface ProfilePostComment {
  id: number;
  /** Random public identifier; the actions travel with it. */
  publicKey?: string;
  author: MemberCard;
  body: string;
  likeCount: number;
  likedByMe: boolean;
  likesUsernames: string[];
  createdAt: string;
}

export interface ProfilePost {
  id: number;
  /** Random public identifier; the actions travel with it. */
  publicKey?: string;
  author: MemberCard;
  body: string;
  likeCount: number;
  likedByMe: boolean;
  likesUsernames: string[];
  comments: ProfilePostComment[];
  createdAt: string;
  /** Only in the answer to a write: show the author the support card. */
  supportOffered?: boolean;
}

export interface PollOption {
  id: number;
  label: string;
  votes: number;
}

export interface Poll {
  id: number;
  question: string;
  closed: boolean;
  options: PollOption[];
  myVotedOptionId: number | null;
  totalVotes: number;
  canVote: boolean;
}

export interface NewPoll {
  question: string;
  options: string[];
}

export interface AppNotification {
  id: number;
  actorUsername: string | null;
  type: NotificationType;
  threadId: number | null;
  threadKey: string | null;
  /** Message the event happened on (reply, reaction, thanks, mention, solution), when it still exists. */
  postId?: number | null;
  postKey?: string | null;
  threadTitle: string | null;
  message: string;
  read: boolean;
  createdAt: string;
}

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
  reason: string | null;
  issuedByUsername: string | null;
  createdAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number;
  appeal: SanctionAppeal | null;
  isolatedFrom: string[];
}

export interface PermissionInfo {
  key: string;
  label: string;
  defaultRoles: string[];
}

export interface PermissionOverride {
  permission: string;
  allowed: boolean;
}

export interface UserPermissions {
  effective: string[];
  overrides: PermissionOverride[];
}

export interface SelfUser extends Omit<MemberCard, 'role'> {
  id: number;
  email: string;
  role: 'MEMBER' | 'STAFF' | 'ADMIN';
  bio: string | null;
  location: string | null;
  signature: string | null;
  birthDate: string | null;
  gender: string | null;
  /** Whether the TOTP second factor is active for the account. */
  totpEnabled?: boolean;
  /** End of the wellbeing pause (ISO instant), or null/absent when there is none. */
  quietUntil?: string | null;
  /** Day the account will be erased unless the member cancels (ADR 0018); absent when nothing is pending. */
  deletionScheduledFor?: string | null;
}

/** A member with an upcoming birthday, for the widget. */
export interface BirthdayEntry {
  card: MemberCard;
  birthDate: string;
  birthdayToday: boolean;
  daysUntilBirthday: number;
  turningAge: number;
}

/**
 * Latest message the community can read in a board. `postId`/`postKey` open
 * the thread on the page of that message; both are null when the only content
 * of the thread is still held in the quarantine, and the preview then names
 * the thread and its author.
 */
export interface LatestPost {
  threadId: number;
  threadKey?: string | null;
  threadTitle: string;
  postId?: number | null;
  postKey?: string | null;
  authorUsername: string;
  at: string;
  authorAvatarUrl?: string | null;
}

export interface Category {
  slug: string;
  name: string;
  description: string | null;
  threadsCount: number;
  messagesCount: number;
  latestPost: LatestPost | null;

  /** Node with content newer than the member's last visit. */
  unread?: boolean;

  /** Threads the member has not seen yet in this board. */
  newThreads?: number;
}

export interface CategoryGroup {
  slug: string;
  name: string;
  description: string | null;
  forums: Category[];
}

/** Label a thread can wear, with its own visual styling (XenForo prefixes). */
export interface ThreadPrefix {
  key: string;
  title: string;
  cssClass: string;
}

/** Free-form keyword attached to threads. */
/** One day of the member's private mood journal. */
export interface MoodDay {
  date: string;
  mood: number;
  note: string | null;
}

/** Overview of the journal: today, streaks and the last 30 days. */
export interface MoodSummary {
  today: MoodDay | null;
  streak: number;
  longest: number;
  recent: MoodDay[];
}

export interface Tag {
  slug: string;
  title: string;
  useCount: number;
}

/** Staff catalogue entry for canonical tags, aliases and merge actions. */
export interface ManagedTag extends Tag {
  aliases: string[];
}

/** Watch state of a tag for the viewer, plus how many members watch it. */
export interface TagWatchState {
  watching: boolean;
  watchers: number;
}

/** A tag in the member's watch list. */
export interface WatchedTag extends Tag {
  since: string;
}

export interface ThreadListItem {
  id: number;
  /** Random public identifier used in URLs instead of the internal PK. */
  publicKey?: string;
  title: string;
  sticky: boolean;
  locked: boolean;
  replyCount: number;
  viewCount: number;
  createdAt: string;
  lastPostAt: string;
  solved: boolean;
  author: MemberCard;
  categorySlug: string;
  categoryName: string;
  prefix: ThreadPrefix | null;
  tags: Tag[];
  /** Author of the newest visible message; null while nothing of the thread is visible. */
  lastPostAuthorUsername?: string | null;
  /** Public key of that message, to open the thread on its page. */
  lastPostKey?: string | null;
  /** Relative public avatar URL of that newest visible message author. */
  lastPostAvatarUrl?: string | null;
}

export type ReactionKind = 'LIKE' | 'LOVE' | 'HAHA' | 'WOW' | 'SAD' | 'ANGRY';

export interface ReactionCount {
  type: ReactionKind;
  count: number;
}

export interface ThanksResult {
  thanksCount: number;
  thankedByMe: boolean;
}

export interface Post {
  id: number;
  /** Random public identifier; actions over a post travel with it. */
  publicKey?: string;
  content: string;
  createdAt: string;
  author: MemberCard;
  authorSignature: string | null;
  reactionScore: number;
  myReaction: ReactionKind | null;
  reactions: ReactionCount[];
  /** Independent appreciation, separate from the reaction kind and score. */
  thanksCount?: number;
  thankedByMe?: boolean;
  pinned: boolean;
  editCount: number;
  editReason: string | null;
  ignoredByViewer: boolean;
  /** When set, the message is covered until the reader reveals it. */
  sensitiveContent?: boolean;
  /** Anti-spam quarantine: visible only to its author and the staff. */
  quarantined?: boolean;
  /** Only in the answer to a write or an edit: show the author the support card. */
  supportOffered?: boolean;
}

/** Answer of `GET /api/posts/{ref}/location`: the page a message sits on. */
export interface PostLocation {
  threadId: number;
  threadKey: string | null;
  postId: number;
  postKey: string | null;
  /** Zero-based page for `pageSize`, counted the way the thread page orders messages. */
  page: number;
  pageSize: number;
  /** Zero-based position within the whole thread, for this viewer. */
  position: number;
  quarantined: boolean;
}

/** Live dropdown results of the header search. */
export interface QuickResults {
  threads: QuickThread[];
  members: QuickMember[];
}

/** One thread hit of the live dropdown. */
export interface QuickThread {
  id: number;
  title: string;
  categorySlug: string;
  replyCount: number;
}

/** One member hit of the live dropdown. */
export interface QuickMember {
  username: string;
  role: string;
  trophyPoints: number;
}

/** The one-time TOTP secret shown when setting the second factor up. */
export interface TotpSetup {
  secret: string;
  otpauthUri: string;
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

/** One saved revision of the edit history of a message. */
export interface EditRevision {
  id: number;
  editor: MemberCard;
  editedAt: string;
  previousContent: string;
  editReason: string | null;
}

/** A plain-text wiki page attached to one forum board. */
export interface ForumResource {
  publicKey: string;
  categorySlug: string;
  categoryName: string;
  title: string;
  summary: string;
  body: string;
  externalUrl: string | null;
  author: MemberCard;
  createdAt: string;
  updatedAt: string | null;
}

/** Payload for creating or updating a forum resource. */
export interface ForumResourcePayload {
  title: string;
  summary: string;
  body: string;
  externalUrl: string | null;
}

/** Public calendar entry, with a stable reference instead of the database id. */
export interface CommunityEvent {
  publicKey: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  meetingUrl: string | null;
  cancelled: boolean;
  organizer: MemberCard;
}

/** Payload shared by the staff create and update forms. */
export interface CommunityEventPayload {
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  meetingUrl: string | null;
  cancelled: boolean;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface ThreadDetail {
  id: number;
  /** Random public identifier used in URLs instead of the internal PK. */
  publicKey?: string;
  title: string;
  sticky: boolean;
  locked: boolean;
  viewCount: number;
  replyCount: number;
  createdAt: string;
  author: MemberCard;
  categorySlug: string;
  categoryName: string;
  watching: boolean;
  deleted: boolean;
  /**
   * The opening message still waits in the quarantine: only the author and
   * the staff can open the thread, nobody can reply yet (absent in older
   * payloads, read as false).
   */
  awaitingReview?: boolean;
  poll: Poll | null;
  bookmarked: boolean;
  bestAnswerPostId: number | null;
  prefix: ThreadPrefix | null;
  tags: Tag[];
  posts: Page<Post>;
}

export interface Bookmark {
  savedAt: string;
  thread: ThreadListItem;
}

export interface MemberRank {
  position: number;
  totalMembers: number;
  points: number;
  title: string;
  nextTitle: string | null;
  pointsToNext: number;
}

/** One public recognition entry for the current UTC month. */
export interface MonthlyHighlight {
  period: string;
  member: MemberCard;
  posts: number;
  reactions: number;
  score: number;
}

export interface FeedItem {
  post: Post;
  threadId: number;
  threadKey?: string;
  threadTitle: string;
  categorySlug: string;
  categoryName: string;
  /** True when the message is the one that opened the thread (not a reply). */
  openingPost?: boolean;
}

export interface WatchedThread {
  thread: ThreadListItem;
  hasNewActivity: boolean;
  watchingSince: string;
}

export interface Trophy {
  code: string;
  title: string;
  description: string;
  points: number;
  metric: 'POSTS' | 'LIKES_RECEIVED';
  threshold: number;
}

export interface UserTrophy {
  code: string;
  title: string;
  points: number;
  awardedAt: string;
}

/** One step of the member-title ladder, as the server resolves it. */
export interface MemberTitleStep {
  title: string;
  requiredPoints: number;
}

export interface RecentThread {
  id: number;
  publicKey?: string;
  title: string;
  categorySlug: string;
  categoryName: string;
  replyCount: number;
  createdAt: string;
}

export interface RecentPost {
  id: number;
  threadId: number;
  threadKey?: string | null;
  threadTitle: string;
  excerpt: string;
  createdAt: string;
}

export interface MemberProfile {
  member: MemberCard;
  bio: string | null;
  location: string | null;
  trophies: UserTrophy[];
  recentThreads: RecentThread[];
  recentPosts: RecentPost[];
  followersCount: number;
  followingCount: number;
  viewerFollows: boolean;
  viewerIgnores: boolean;
  birthdayToday: boolean;
  birthDate: string | null;
  coverStyle: CoverStyle;
  /** Server-authoritative: the team cannot be ignored nor reported. */
  viewerCanIgnore: boolean;
  viewerCanReport: boolean;
  /**
   * Sum of the formal warnings of this member (XF "warning points"); null for
   * everybody except the member themselves and the staff.
   */
  warningPoints: number | null;
  /** Self-described gender: MALE, FEMALE, OTHER or null. */
  gender: string | null;
  /** Age in whole years, computed from the public birth date. */
  age: number | null;
  /** Latest post on the member's own wall, shown under the username. */
  status: { message: string; createdAt: string } | null;
  /** Whether this member follows the viewer ("te sigue"). */
  followsYou: boolean;
  /** Section of the forum the member is viewing right now; null when unknown or when presence is hidden. */
  lastSection: string | null;
}

/** Public configuration of the board (footer, help pages, register gate). */
export interface SiteConfig {
  siteName: string;
  tagline: string;
  registrationOpen: boolean;
  rulesText: string;
  /** PUBLIC: lectura abierta. PRIVATE: todo el foro pide sesión. */
  accessMode: 'PUBLIC' | 'PRIVATE';
  /** Edad mínima de la comunidad (ADR 0019); el registro la declara y el perfil la respeta. */
  minimumAge: number;
}

/** Lo que la administración puede cambiar de la configuración: la edad mínima no (ADR 0019). */
export type SiteConfigChanges = Omit<SiteConfig, 'minimumAge'>;

/** Código de invitación de un solo uso (foro privado). */
export interface InviteCode {
  id: number;
  code: string;
  note: string | null;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  usedBy: string | null;
  usedAt: string | null;
  revoked: boolean;
}

/** Entrada del registro de seguridad del foro. */
export interface AuditEntry {
  id: number;
  actor: string;
  action: string;
  detail: string | null;
  createdAt: string;
}

/** One action code of the security trail and how many times it was recorded. */
export interface AuditActionCount {
  action: string;
  count: number;
}

/**
 * Audit card of one row (ADR 0006): who created it, who touched it last and, when
 * it is gone, who deleted it. A null actor reads as «the system».
 */
export interface RecordAudit {
  entity: string;
  id: number;
  label: string;
  deleted: boolean;
  createdAt: string | null;
  createdBy: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  deletedAt: string | null;
  deletedBy: string | null;
}

/** One entry of the selector of the audit sections: table name and its title. */
export interface RecordEntityOption {
  entity: string;
  title: string;
}

/**
 * One revision of a record: a version of the row with whoever wrote it. The audit
 * columns remember the last hand; the revisions remember all of them.
 */
export interface RecordRevision {
  rev: number;
  type: string;
  at: string;
  memberId: number | null;
  username: string;
}

export type CoverStyle = 'AURORA' | 'EMBER' | 'OCEAN' | 'FOREST' | 'SLATE';

export type ContactPolicy = 'EVERYONE' | 'FOLLOWING' | 'NOBODY';

export interface UserSettings {
  showOnline: boolean;
  dmPolicy: ContactPolicy;
  wallPolicy: ContactPolicy;
  notifyReplies: boolean;
  notifyMentions: boolean;
  notifyLikes: boolean;
  notifyMessages: boolean;
  notifyFollows: boolean;
  signatureEnabled: boolean;
  coverStyle: CoverStyle;
  /** End of the wellbeing pause (ISO instant), or null when there is none. */
  quietUntil: string | null;
}

/**
 * What `PUT /members/me/settings` accepts: any subset of the settings plus
 * `pauseDays` (1–30 starts a wellbeing pause of that many days, 0 ends it).
 */
export type UserSettingsChanges = Partial<Omit<UserSettings, 'quietUntil'>> & { pauseDays?: number };

/** Public Web Push capability and this account's current browser state. */
export interface PushConfig {
  enabled: boolean;
  publicKey: string | null;
  subscribed: boolean;
}

/** The browser PushSubscription shape accepted by the authenticated API. */
export interface PushSubscriptionRequest {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

/** Exact-device membership response, never a list of the account's endpoints. */
export interface PushSubscriptionStatus {
  subscribed: boolean;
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

export interface ConversationMessage {
  id: number;
  author: MemberCard;
  body: string;
  createdAt: string;
}

export interface ConversationPreview {
  authorUsername: string;
  excerpt: string;
  at: string;
}

export interface ConversationSummary {
  id: number;
  /** Random public identifier used in URLs instead of the internal PK. */
  publicKey?: string;
  title: string;
  createdBy: MemberCard;
  participants: MemberCard[];
  lastMessage: ConversationPreview | null;
  unread: number;
  createdAt: string;
}

export interface ConversationDetail {
  id: number;
  /** Random public identifier used in URLs instead of the internal PK. */
  publicKey?: string;
  title: string;
  createdBy: MemberCard;
  participants: MemberCard[];
  /** Newest window of the history (200 at most), oldest first. */
  messages: ConversationMessage[];
  /** Whole size of the history; greater than `messages.length` when older ones are not sent. */
  messageCount: number;
  createdAt: string;
}

export interface NewConversation {
  title: string;
  recipients: string[];
  message: string;
}

export interface SiteStats {
  members: number;
  threads: number;
  messages: number;
  latestMemberUsername: string | null;
}

export interface SearchResults {
  query: string;
  threads: Page<ThreadListItem>;
  posts: Page<FeedItem>;
  members: Page<MemberCard>;
}

/** The «map» of a thread: who takes part, how big it is, which messages stood out. */
export interface ThreadSummary {
  replies: number;
  participants: number;
  views: number;
  reactions: number;
  createdAt: string;
  lastPostAt: string;
  topPosters: { member: MemberCard; posts: number }[];
  popularPosts: {
    postId: number;
    postKey: string | null;
    author: string;
    excerpt: string;
    reactions: number;
    createdAt: string;
  }[];
}

/** Who reacted to a message: the total and the members behind each kind, latest first. */
export interface Reactors {
  total: number;
  groups: ReactorGroup[];
}

/** The members who chose one reaction kind. */
export interface ReactorGroup {
  type: ReactionKind;
  label: string;
  count: number;
  members: { member: MemberCard; reactedAt: string }[];
}

/** Time windows the search accepts, as the API spells them. */
export type SearchWindow = 'day' | 'week' | 'month' | 'year';

/** Orderings of the search results. */
export type SearchOrder = 'newest' | 'oldest' | 'replies';

/**
 * Optional narrowing of a keyword search: one forum, a time window, titles
 * only and an ordering. Every field absent means «no filter».
 */
export interface SearchFilters {
  category?: string;
  since?: SearchWindow;
  in?: 'all' | 'titles';
  order?: SearchOrder;
}

export interface AuthResponse {
  token: string | null;
  user: SelfUser | null;
  totpRequired?: boolean;
  challengeToken?: string;
}

/** A member seen recently, flagged when it belongs to the staff. */
export interface OnlineMember {
  card: MemberCard;
  staff: boolean;
}

/** Live answer to "can I register this username?". */
export interface UsernameAvailability {
  available: boolean;
  reason: string | null;
}

/** The who-is-online summary behind the online page and widget. */
export interface PresenceSummary {
  members: OnlineMember[];
  total: number;
  staff: number;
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

// ---- Data export ----

/** A capped section of the export; `truncated` when more rows existed than fit. */
export interface MemberExportSection<T> {
  items: T[];
  count: number;
  truncated: boolean;
}

/** Answer of `GET /api/members/me/export` (`format` names the edition of its shape). */
export interface MemberExport {
  exportedAt: string;
  format: string;
  profile: { username: string; email: string; role: string; memberSince: string } & Record<string, unknown>;
  settings: UserSettings;
  threads: MemberExportSection<unknown>;
  posts: MemberExportSection<unknown>;
  wallPosts: MemberExportSection<unknown>;
  wallComments: MemberExportSection<unknown>;
  privateMessages: MemberExportSection<unknown>;
  moodEntries: MemberExportSection<unknown>;
  bookmarks: MemberExportSection<unknown>;
  following: MemberExportSection<string>;
  /** Edición 2: lo que la persona siguió, ignoró, votó, reaccionó, apeló o denunció, más push y accesos. */
  activity: Record<string, MemberExportSection<unknown>>;
}

/** Every capped section of an export, top level and `activity` alike, so a truncation check sees them all. */
export function exportSections(data: MemberExport): MemberExportSection<unknown>[] {
  const top = [data.threads, data.posts, data.wallPosts, data.wallComments, data.privateMessages,
    data.moodEntries, data.bookmarks, data.following];
  return [...top, ...Object.values(data.activity ?? {})].filter((section) => !!section);
}
