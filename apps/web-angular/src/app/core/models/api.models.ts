/**
 * Data Transfer Objects mirroring the backend REST API responses.
 * Kept behind one import path so features stay in sync with the API contract:
 * the staff-side and export contracts live in their own files next to this one
 * and are re-exported here.
 */
export * from './moderation.models';
export * from './export.models';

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

export type NotificationType = 'REPLY' | 'LIKE' | 'THANK' | 'MESSAGE' | 'PROFILE_POST' | 'PROFILE_REPLY'
  | 'THREAD_MODERATED' | 'SANCTION' | 'SANCTION_LIFTED' | 'ROLE_CHANGE' | 'REPORT_CLOSED'
  | 'APPEAL_FILED' | 'APPEAL_RESOLVED' | 'MENTION' | 'FOLLOW' | 'WARNING' | 'SOLUTION'
  | 'TAG_THREAD' | 'SAFETY_SIGNAL' | 'SECURITY';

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
  /** The wall on which a profile reply, reaction or mention occurred, if the API knows it. */
  targetProfileUsername?: string | null;
  threadTitle: string | null;
  message: string;
  read: boolean;
  createdAt: string;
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
  /** How many passkeys the account holds (ADR 0043); absent on older servers. */
  passkeyCount?: number;
  /** End of the wellbeing pause (ISO instant), or null/absent when there is none. */
  quietUntil?: string | null;
  /** Day the account will be erased unless the member cancels (ADR 0018); absent when nothing is pending. */
  deletionScheduledFor?: string | null;
  /** Language saved in the account ('es' | 'en'); null/absent when the browser decides (ADR 0027). */
  lang?: string | null;
  /**
   * Catalogue keys the member effectively holds (role default plus delegated
   * overrides, S-27). Absent in sessions restored from before 2.137.0.
   */
  permissions?: string[];
}

/** A member with an upcoming birthday, for the widget. */
export interface BirthdayEntry {
  card: MemberCard;
  /** ISO month-day (`--MM-DD`); the year never leaves the server (S-06). */
  birthday: string;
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
  /**
   * First words of the opening message as plain text, to scan a listing
   * without opening every thread. Null when the listing does not preview or
   * the opening stays behind a notice (sensitive content, quarantine).
   */
  excerpt?: string | null;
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

/** One account with permissions and what protects it (B-83); most exposed first as the API orders them. */
export interface TeamSecondFactorRow {
  username: string;
  role: 'MEMBER' | 'STAFF' | 'ADMIN';
  permissions: string[];
  totpEnabled: boolean;
  passkeyCount: number;
  lastSeenAt: string | null;
  /** At least one passkey and no code a phishing page could relay. */
  phishingResistant: boolean;
}

/** One passkey registered as second factor (ADR 0043); never the key itself. */
export interface Passkey {
  id: number;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
  userVerified: boolean;
  transports: string | null;
}

/**
 * The serialised `PublicKeyCredential` the browser returns (`toJSON()` shape,
 * base64url fields); the API verifies it, the SPA never looks inside.
 */
export interface PasskeyCredentialJson {
  id: string;
  type?: string;
  response: Record<string, unknown>;
}

/** `PublicKeyCredentialCreationOptions`/`RequestOptions` as JSON, straight from the API. */
export type WebAuthnOptionsJson = Record<string, unknown>;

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
  /** Language-free name of the step, as `GET /api/members?rank=` accepts it. */
  slug: string;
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
  /** Full date: only on the member's own profile (S-06, ADR 0033). */
  birthDate: string | null;
  /** ISO month-day (`--MM-DD`) others may see; null when hidden or unset. */
  birthday: string | null;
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
  /** The signature shown under the member's messages; null when none or switched off (same rule). */
  signature: string | null;
  /** Visible threads the member opened. */
  threadCount: number;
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
  /** Si «¿Olvidaste tu contraseña?» tiene salida: solo cuando el foro puede enviar correo (ADR 0036). */
  passwordResetAvailable?: boolean;
  /** Dirección del equipo para quien no puede entrar (ADR 0037); null si no se ha configurado. */
  contactEmail?: string | null;
}

/**
 * Lo que la administración puede cambiar de la configuración: la edad mínima y
 * el correo no (ADR 0019, 0036). Los textos son opcionales con regla de parche:
 * omitidos conservan su valor, «» los vacía (S-49).
 */
export type SiteConfigChanges = Pick<SiteConfig, 'siteName' | 'registrationOpen' | 'accessMode'>
  & Partial<Pick<SiteConfig, 'tagline' | 'rulesText' | 'contactEmail'>>;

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
  /** Language of the interface and the emails ('es' | 'en'); null when nothing was chosen. */
  lang: string | null;
  /** Day/month of birth, age and birthday widget visible to others (S-06). */
  showBirthday: boolean;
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

/**
 * Where the member stands with the weekly digest by mail (ADR 0024).
 * `available` false means the installation has no SMTP relay: the section is
 * not shown at all. `email` is masked by the API (`n***@example.org`).
 */
export interface EmailDigestState {
  available: boolean;
  status: 'off' | 'pending' | 'active';
  email: string | null;
  lastSentAt: string | null;
}

/** What one run of the weekly digest did (admin). */
export interface DigestRunReport {
  candidates: number;
  sent: number;
  skipped: number;
  failed: number;
}

/** Outcome of one rebuild of the search index (ADR 0025). */
export interface SearchReindexReport {
  threads: number;
  posts: number;
  analyzerVersion: number;
  durationMillis: number;
  rebuiltAt: string;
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

export interface ConversationMessage {
  id: number;
  author: MemberCard;
  body: string;
  createdAt: string;
}

export interface ConversationHistory {
  /** Older messages in chronological order. */
  messages: ConversationMessage[];
  /** Whether another page exists before these messages. */
  hasMore: boolean;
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

/** Orderings of the search results; relevance (best match first) is the default. */
export type SearchOrder = 'relevance' | 'newest' | 'oldest' | 'replies';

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

/** What a sign-in gently points out about the password just used (ADR 0031). */
export type PasswordAdvice = 'common' | 'identity';

export interface AuthResponse {
  token: string | null;
  user: SelfUser | null;
  totpRequired?: boolean;
  challengeToken?: string;
  /**
   * Which second factors can answer the challenge (ADR 0043). Absent on older
   * servers: then only the code applies.
   */
  secondFactor?: { totp: boolean; passkey: boolean } | null;
  /** Present when the password would be refused today; never blocks. */
  passwordAdvice?: PasswordAdvice | null;
  /**
   * The sign-up was taken but the account only opens from the link in the
   * mailbox (ADR 0035): no token, no user. Same answer whether the address
   * was free or already registered.
   */
  emailVerificationPending?: boolean;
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

/** Answer to `POST /api/auth/change-email` (ADR 0046). `email` is the masked address the account has now. */
export interface EmailChangeResponse {
  pending: boolean;
  email: string;
}
