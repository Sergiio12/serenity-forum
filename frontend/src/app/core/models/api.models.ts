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
}

export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export type NotificationType = 'REPLY' | 'LIKE' | 'MESSAGE' | 'PROFILE_POST' | 'THREAD_MODERATED' | 'SANCTION'
  | 'SANCTION_LIFTED' | 'ROLE_CHANGE' | 'REPORT_CLOSED';

export interface ProfilePost {
  id: number;
  author: MemberCard;
  body: string;
  likeCount: number;
  likedByMe: boolean;
  createdAt: string;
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
  threadTitle: string | null;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface Report {
  id: number;
  postId: number;
  threadId: number;
  threadTitle: string;
  reporterUsername: string;
  reason: string;
  status: ReportStatus;
  resolutionNote: string | null;
  handledByUsername: string | null;
  createdAt: string;
  handledAt: string | null;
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
}

export interface SelfUser extends Omit<MemberCard, 'role'> {
  id: number;
  email: string;
  role: 'MEMBER' | 'STAFF' | 'ADMIN';
  bio: string | null;
  location: string | null;
  signature: string | null;
}

export interface LatestPost {
  threadId: number;
  threadTitle: string;
  authorUsername: string;
  at: string;
}

export interface Category {
  slug: string;
  name: string;
  description: string | null;
  threadsCount: number;
  messagesCount: number;
  latestPost: LatestPost | null;
}

export interface CategoryGroup {
  slug: string;
  name: string;
  description: string | null;
  forums: Category[];
}

export interface ThreadListItem {
  id: number;
  title: string;
  sticky: boolean;
  locked: boolean;
  replyCount: number;
  viewCount: number;
  createdAt: string;
  lastPostAt: string;
  author: MemberCard;
  categorySlug: string;
  categoryName: string;
}

export type ReactionKind = 'LIKE' | 'LOVE' | 'HAHA' | 'WOW' | 'SAD' | 'ANGRY';

export interface ReactionCount {
  type: ReactionKind;
  count: number;
}

export interface Post {
  id: number;
  content: string;
  createdAt: string;
  author: MemberCard;
  authorSignature: string | null;
  reactionScore: number;
  myReaction: ReactionKind | null;
  reactions: ReactionCount[];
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
  poll: Poll | null;
  bookmarked: boolean;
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

export interface FeedItem {
  post: Post;
  threadId: number;
  threadTitle: string;
  categorySlug: string;
  categoryName: string;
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

export interface RecentThread {
  id: number;
  title: string;
  categorySlug: string;
  categoryName: string;
  replyCount: number;
  createdAt: string;
}

export interface RecentPost {
  id: number;
  threadId: number;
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
  title: string;
  createdBy: MemberCard;
  participants: MemberCard[];
  lastMessage: ConversationPreview | null;
  unread: number;
  createdAt: string;
}

export interface ConversationDetail {
  id: number;
  title: string;
  createdBy: MemberCard;
  participants: MemberCard[];
  messages: ConversationMessage[];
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
}

export interface SearchResults {
  query: string;
  threads: Page<ThreadListItem>;
  posts: Page<FeedItem>;
  members: Page<MemberCard>;
}

export interface AuthResponse {
  token: string;
  user: SelfUser;
}
