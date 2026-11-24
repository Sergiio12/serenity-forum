import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { pageParams } from './pagination-params';

import {
  AuthResponse,
  AppNotification,
  AuditActionCount,
  AuditEntry,
  InviteCode,
  PresenceSummary,
  Tag,
  ManagedTag,
  TagWatchState,
  ThreadPrefix,
  CategoryGroup,
  Category,
  CommunityEvent,
  CommunityEventPayload,
  ForumResource,
  ForumResourcePayload,
  ConversationDetail, ConversationHistory, ConversationMessage,
  EditRevision,
  ConversationSummary,
  Bookmark,
  FeedItem,
  MemberRank,
  MonthlyHighlight,
  MemberTitleStep,
  NewConversation,
  NewPoll,
  Poll,
  PostLocation,
  Reactors,
  LogEntry,
  Appeal,
  BirthdayEntry,
  MemberCard,
  MemberProfile,
  SiteConfig,
  Report,
  SanctionView,
  Page,
  Post,
  ThanksResult,
  ProfilePost,
  ProfilePostComment,
  ReactionCount,
  ReactionKind,
  ReportCategory,
  UserSettings,
  UserSettingsChanges,
  DigestRunReport,
  SearchReindexReport,
  EmailChangeResponse,
  EmailDigestState,
  PushConfig,
  PushSubscriptionRequest,
  PushSubscriptionStatus,
  SearchFilters,
  SearchResults,
  SelfUser,
  SiteStats,
  ThreadDetail,
  ThreadListItem,
  ThreadSummary,
  Trophy,
  WatchedThread,
  WatchedTag,
  UsernameAvailability,
  QuickResults,
  TotpSetup,
  Passkey,
  PasskeyCredentialJson,
  TeamSecondFactorRow,
  WebAuthnOptionsJson,
  QuarantinedPost,
  WordFilter,
  WordFilterAction,
  RecordAudit,
  RecordEntityOption,
  RecordRevision,
  MemberExport,
  SiteConfigChanges,
  RecentThread,
  RecentPost,
} from './models/api.models';

/**
 * Thin, typed access layer over the forum REST API.
 */
@Injectable({ providedIn: 'root' })
export class ForumApi {
  private readonly http = inject(HttpClient);

  // ---- Auth ----

  // ---- Boards ----

  // ---- Forum resources ----

  forumResources(categorySlug: string, page = 0, size = 20): Observable<Page<ForumResource>> {
    return this.http.get<Page<ForumResource>>(
      `/api/categories/${encodeURIComponent(categorySlug)}/resources`,
      { params: pageParams(page, size) },
    );
  }

  forumResource(categorySlug: string, ref: string): Observable<ForumResource> {
    return this.http.get<ForumResource>(
      `/api/categories/${encodeURIComponent(categorySlug)}/resources/${encodeURIComponent(ref)}`,
    );
  }

  createForumResource(categorySlug: string, payload: ForumResourcePayload): Observable<ForumResource> {
    return this.http.post<ForumResource>(
      `/api/categories/${encodeURIComponent(categorySlug)}/resources`, payload,
    );
  }

  updateForumResource(categorySlug: string, ref: string, payload: ForumResourcePayload): Observable<ForumResource> {
    return this.http.put<ForumResource>(
      `/api/categories/${encodeURIComponent(categorySlug)}/resources/${encodeURIComponent(ref)}`,
      payload,
    );
  }

  deleteForumResource(categorySlug: string, ref: string): Observable<void> {
    return this.http.delete<void>(
      `/api/categories/${encodeURIComponent(categorySlug)}/resources/${encodeURIComponent(ref)}`,
    );
  }

  // ---- Community calendar ----

  communityEvents(year: number, month: number, page = 0, size = 50): Observable<Page<CommunityEvent>> {
    const params = pageParams(page, size).set('year', year).set('month', month);
    return this.http.get<Page<CommunityEvent>>('/api/events', { params });
  }

  communityEvent(ref: string): Observable<CommunityEvent> {
    return this.http.get<CommunityEvent>(`/api/events/${encodeURIComponent(ref)}`);
  }

  createCommunityEvent(payload: CommunityEventPayload): Observable<CommunityEvent> {
    return this.http.post<CommunityEvent>('/api/events', payload);
  }

  updateCommunityEvent(ref: string, payload: CommunityEventPayload): Observable<CommunityEvent> {
    return this.http.put<CommunityEvent>(`/api/events/${encodeURIComponent(ref)}`, payload);
  }

  deleteCommunityEvent(ref: string): Observable<void> {
    return this.http.delete<void>(`/api/events/${encodeURIComponent(ref)}`);
  }

  categories(): Observable<CategoryGroup[]> {
    return this.http.get<CategoryGroup[]>('/api/categories');
  }

  category(slug: string): Observable<CategoryGroup> {
    return this.http.get<CategoryGroup>(`/api/categories/${slug}`);
  }

  threadsOf(slug: string, page = 0, size = 15, sort = 'last', prefix?: string): Observable<Page<ThreadListItem>> {
    let params = pageParams(page, size).set('sort', sort);
    if (prefix) {
      params = params.set('prefix', prefix);
    }
    return this.http.get<Page<ThreadListItem>>(`/api/categories/${slug}/threads`, { params });
  }

  /** The public catalog of thread prefixes. */
  prefixes(): Observable<ThreadPrefix[]> {
    return this.http.get<ThreadPrefix[]>('/api/prefixes');
  }

  /** The most used tags, for clouds and sidebars. */
  tagCloud(limit = 24): Observable<Tag[]> {
    return this.http.get<Tag[]>('/api/tags', { params: { limit } });
  }

  /** Suggests tags for autocomplete while typing. */
  tagSuggestions(query: string, limit = 8): Observable<Tag[]> {
    return this.http.get<Tag[]>('/api/tags/search', { params: { q: query, limit } });
  }

  /** One tag by its slug. */
  tagBySlug(slug: string): Observable<Tag> {
    return this.http.get<Tag>(`/api/tags/${slug}`);
  }

  /** One page of the threads wearing a tag. */
  threadsByTag(slug: string, page = 0, size = 15): Observable<Page<ThreadListItem>> {
    return this.http.get<Page<ThreadListItem>>(`/api/tags/${slug}/threads`, { params: pageParams(page, size) });
  }

  /** Staff catalogue of canonical tags and their aliases. */
  managedTags(query = ''): Observable<ManagedTag[]> {
    let params = new HttpParams();
    if (query.trim()) {
      params = params.set('q', query.trim());
    }
    return this.http.get<ManagedTag[]>('/api/admin/tags', { params });
  }

  /** Adds a normalized alias to one canonical tag. */
  addTagAlias(slug: string, alias: string): Observable<ManagedTag> {
    return this.http.post<ManagedTag>(`/api/admin/tags/${encodeURIComponent(slug)}/aliases`, { alias });
  }

  /** Removes one alias without removing the canonical tag. */
  removeTagAlias(slug: string, alias: string): Observable<ManagedTag> {
    return this.http.delete<ManagedTag>(`/api/admin/tags/${encodeURIComponent(slug)}/aliases/${encodeURIComponent(alias)}`);
  }

  /** Changes the visible title of a canonical tag; the slug and its links stay. */
  renameTag(slug: string, title: string): Observable<Tag> {
    return this.http.put<Tag>(`/api/tags/${encodeURIComponent(slug)}`, { title });
  }

  /** Merges the source into the target and keeps the source slug as an alias. */
  mergeTags(source: string, target: string): Observable<ManagedTag> {
    return this.http.post<ManagedTag>(`/api/admin/tags/${encodeURIComponent(source)}/merge`, { target });
  }

  trending(): Observable<ThreadListItem[]> {
    return this.http.get<ThreadListItem[]>('/api/threads/trending');
  }

  setBestAnswer(threadId: number | string, postId: number | string): Observable<{ threadId: number; bestAnswerPostId: number }> {
    return this.http.post<{ threadId: number; bestAnswerPostId: number }>(
      `/api/threads/${threadId}/best-answer/${postId}`, {});
  }

  clearBestAnswer(threadId: number | string): Observable<{ threadId: number; bestAnswerPostId: number | null }> {
    return this.http.delete<{ threadId: number; bestAnswerPostId: number | null }>(
      `/api/threads/${threadId}/best-answer`);
  }

  // ---- Threads ----

  /** Reads a thread by its numeric id or its public key: the API resolves both. */
  thread(ref: number | string, page = 0, size = 15): Observable<ThreadDetail> {
    return this.http.get<ThreadDetail>(`/api/threads/${ref}`, { params: pageParams(page, size) });
  }

  /**
   * Where a message sits in its thread: the page that contains it for this
   * viewer and this page size. It is how a permalink opens the right page.
   */
  postLocation(ref: number | string, size = 15): Observable<PostLocation> {
    return this.http.get<PostLocation>(`/api/posts/${ref}/location`, { params: { size } });
  }

  /** Who reacted to a message, grouped by kind, latest first. */
  postReactors(ref: number | string): Observable<Reactors> {
    return this.http.get<Reactors>(`/api/posts/${ref}/reactions`);
  }

  createThread(slug: string, title: string, content: string, sensitiveContent: boolean,
          poll?: NewPoll, prefix?: string | null, tags?: string[]): Observable<ThreadDetail> {
    return this.http.post<ThreadDetail>(`/api/categories/${slug}/threads`,
      { title, content, sensitiveContent, poll, prefix, tags });
  }

  /** Replaces the tags of a thread (its author or the staff). */
  setThreadTags(threadId: number, tags: string[]): Observable<Tag[]> {
    return this.http.put<Tag[]>(`/api/threads/${threadId}/tags`, { tags });
  }

  /** Sets or clears the prefix of a thread (its author or the staff). */
  setThreadPrefix(threadId: number, prefix: string | null): Observable<ThreadPrefix | null> {
    return this.http.put<ThreadPrefix | null>(`/api/threads/${threadId}/prefix`, { prefix });
  }

  reply(threadId: number, content: string, sensitiveContent = false): Observable<Post> {
    return this.http.post<Post>(`/api/threads/${threadId}/posts`, { content, sensitiveContent });
  }

  moderate(threadId: number, sticky: boolean, locked: boolean): Observable<ThreadListItem> {
    return this.http.post<ThreadListItem>(`/api/threads/${threadId}/moderate`, { sticky, locked });
  }

  renameThread(threadId: number, title: string): Observable<ThreadDetail> {
    return this.http.post<ThreadDetail>(`/api/threads/${threadId}/rename`, { title });
  }

  moveThread(threadId: number, categorySlug: string): Observable<ThreadDetail> {
    return this.http.post<ThreadDetail>(`/api/threads/${threadId}/move`, { categorySlug });
  }

  deleteThread(threadId: number, reason: string): Observable<ThreadListItem> {
    return this.http.delete<ThreadListItem>(`/api/threads/${threadId}`, { body: { reason } });
  }

  restoreThread(threadId: number): Observable<ThreadListItem> {
    return this.http.post<ThreadListItem>(`/api/threads/${threadId}/restore`, {});
  }

  toggleWatch(threadId: number): Observable<{ watching: boolean }> {
    return this.http.post<{ watching: boolean }>(`/api/threads/${threadId}/watch`, {});
  }

  toggleBookmark(threadId: number): Observable<{ bookmarked: boolean }> {
    return this.http.post<{ bookmarked: boolean }>(`/api/threads/${threadId}/bookmark`, {});
  }

  bookmarks(page = 0, size = 15): Observable<Page<Bookmark>> {
    return this.http.get<Page<Bookmark>>('/api/bookmarks', { params: pageParams(page, size) });
  }

  memberRank(username: string): Observable<MemberRank> {
    return this.http.get<MemberRank>(`/api/members/${encodeURIComponent(username)}/rank`);
  }

  // ---- Polls ----

  votePoll(threadId: number, optionId: number): Observable<Poll> {
    return this.http.post<Poll>(`/api/threads/${threadId}/poll/vote`, { optionId });
  }

  closePoll(threadId: number): Observable<Poll> {
    return this.http.post<Poll>(`/api/threads/${threadId}/poll/close`, {});
  }

  // ---- Messages ----

  react(postId: number | string, type: ReactionKind): Observable<{ reactionScore: number; myReaction: ReactionKind | null;
    reactions: ReactionCount[] }> {
    return this.http.post<{ reactionScore: number; myReaction: ReactionKind | null;
      reactions: ReactionCount[] }>(`/api/posts/${postId}/react`, { type });
  }

  /** Toggles an independent thanks without touching the member's reaction. */
  thank(postId: number | string): Observable<ThanksResult> {
    return this.http.post<ThanksResult>(`/api/posts/${postId}/thank`, {});
  }

  editPost(postId: number | string, content: string, reason?: string): Observable<Post> {
    return this.http.put<Post>(`/api/posts/${postId}`, { content, reason });
  }

  deletePost(postId: number | string): Observable<void> {
    return this.http.delete<void>(`/api/posts/${postId}`);
  }

  whatsNew(page = 0, size = 15): Observable<Page<FeedItem>> {
    return this.http.get<Page<FeedItem>>('/api/whats-new', { params: pageParams(page, size) });
  }

  // ---- Members ----

  /** `rank` is `team` or the slug of a step of the ladder (`MEMBER_TITLES[].slug`). */
  members(page = 0, size = 20, sort = 'points', query?: string, rank?: string): Observable<Page<MemberCard>> {
    let params = pageParams(page, size).set('sort', sort);
    if (query) {
      params = params.set('q', query);
    }
    if (rank) {
      params = params.set('rank', rank);
    }
    return this.http.get<Page<MemberCard>>('/api/members', { params });
  }

  member(username: string): Observable<MemberProfile> {
    return this.http.get<MemberProfile>(`/api/members/${encodeURIComponent(username)}`);
  }

  /** Every thread a member opened, newest first (the profile shows five and pages the rest). */
  memberThreads(username: string, page = 0, size = 20): Observable<Page<RecentThread>> {
    return this.http.get<Page<RecentThread>>(`/api/members/${encodeURIComponent(username)}/threads`, {
      params: { page, size },
    });
  }

  /** Every message a member wrote in a living thread, newest first. */
  memberPosts(username: string, page = 0, size = 20): Observable<Page<RecentPost>> {
    return this.http.get<Page<RecentPost>>(`/api/members/${encodeURIComponent(username)}/posts`, {
      params: { page, size },
    });
  }

  /** Public recognition list for the current UTC calendar month, globally or by forum. */
  memberHighlights(limit = 3, category?: string): Observable<MonthlyHighlight[]> {
    let params = new HttpParams().set('limit', limit);
    if (category) {
      params = params.set('category', category);
    }
    return this.http.get<MonthlyHighlight[]>('/api/members/highlights', { params });
  }

  followUser(username: string): Observable<void> {
    return this.http.post<void>(`/api/members/${encodeURIComponent(username)}/follow`, {});
  }

  unfollowUser(username: string): Observable<void> {
    return this.http.delete<void>(`/api/members/${encodeURIComponent(username)}/follow`);
  }

  /** Ignores a member: their messages collapse for you only. */
  ignoreUser(username: string): Observable<void> {
    return this.http.put<void>(`/api/members/${username}/ignore`, {});
  }

  /** Stops ignoring a member. */
  unignoreUser(username: string): Observable<void> {
    return this.http.delete<void>(`/api/members/${username}/ignore`);
  }

  /** The members you ignore. */
  ignoredMembers(): Observable<MemberCard[]> {
    return this.http.get<MemberCard[]>('/api/members/me/ignored');
  }

  /** Comments on a profile wall post and returns the post with its thread. */
  commentOnWallPost(postId: number | string, body: string): Observable<ProfilePost> {
    return this.http.post<ProfilePost>(`/api/profile-posts/${postId}/comments`, { body });
  }

  /** Edits a profile wall post (its author or a content moderator). */
  editProfilePost(id: number | string, body: string): Observable<ProfilePost> {
    return this.http.put<ProfilePost>(`/api/profile-posts/${id}`, { body });
  }

  /** Reports a profile wall post to the moderation team. */
  createWallReport(profilePostId: number, reason: string, category: ReportCategory): Observable<Report> {
    return this.http.post<Report>('/api/reports', { profilePostId, reason, category });
  }

  /** Toggles the viewer's like on a wall comment and returns it fresh. */
  likeWallComment(commentId: number | string): Observable<ProfilePostComment> {
    return this.http.post<ProfilePostComment>(`/api/profile-posts/comments/${commentId}/like`, {});
  }

  /** Heartbeat: tells the server which section the viewer is browsing. */
  ping(section: string): Observable<void> {
    return this.http.post<void>('/api/presence/ping', { section });
  }

  /** Birthdays celebrated today or inside the coming days. */
  birthdays(windowDays = 7): Observable<BirthdayEntry[]> {
    return this.http.get<BirthdayEntry[]>('/api/members/birthdays', { params: { windowDays } });
  }

  /** Public configuration of the board (name, tagline, register switch, rules). */
  site(): Observable<SiteConfig> {
    return this.http.get<SiteConfig>('/api/site');
  }

  /** Updates the board configuration. Administrators only. */
  updateSite(config: SiteConfigChanges): Observable<SiteConfig> {
    return this.http.put<SiteConfig>('/api/admin/site', config);
  }

  /** Deletes a member account. Administrators only; the team is protected. */
  deleteAccount(username: string): Observable<void> {
    return this.http.delete<void>(`/api/admin/users/${encodeURIComponent(username)}`);
  }

  /** Clears the second factor of a locked-out member (ADR 0037). Administrators only. */
  resetSecondFactor(username: string): Observable<void> {
    return this.http.delete<void>(`/api/admin/users/${encodeURIComponent(username)}/second-factor`);
  }

  /**
   * Sends a member the link that moves the account to another mailbox
   * (ADR 0046), for whoever lost the old one. Administrators only; nothing
   * changes until the new address opens the link.
   */
  staffChangeEmail(username: string, email: string, reason: string): Observable<void> {
    return this.http.put<void>(`/api/admin/users/${encodeURIComponent(username)}/email`, { email, reason });
  }

  /** Second-factor coverage of everyone with permissions (B-83); permission `admin.audit`. */
  teamSecondFactor(): Observable<TeamSecondFactorRow[]> {
    return this.http.get<TeamSecondFactorRow[]>('/api/admin/users/second-factor');
  }

  /** Mints a single-use invite code for the private board. Administrators only. */
  createInvite(note: string, validDays: number): Observable<InviteCode> {
    return this.http.post<InviteCode>('/api/admin/invites', { note, validDays });
  }

  /** Lists every invite code, newest first. Administrators only. */
  invites(): Observable<InviteCode[]> {
    return this.http.get<InviteCode[]>('/api/admin/invites');
  }

  /** Withdraws an unused invite code. Administrators only. */
  revokeInvite(code: string): Observable<void> {
    return this.http.delete<void>(`/api/admin/invites/${encodeURIComponent(code)}`);
  }

  /** The security audit trail, newest first. Administrators only. */
  auditLog(page = 0, size = 25, actor?: string, action?: string): Observable<Page<AuditEntry>> {
    let params = pageParams(page, size);
    if (actor) {
      params = params.set('actor', actor);
    }
    if (action) {
      params = params.set('action', action);
    }
    return this.http.get<Page<AuditEntry>>('/api/admin/audit', { params });
  }

  /** Every action code present in the trail with its count, busiest first. Administrators only. */
  auditActionCounts(): Observable<AuditActionCount[]> {
    return this.http.get<AuditActionCount[]>('/api/admin/audit/actions');
  }

  /**
   * The filtered trail as NDJSON text (one object per line, newest first, at most
   * `limit` rows) for offline audit tooling. Administrators only.
   */
  exportAudit(actor?: string, action?: string, limit = 1000): Observable<string> {
    let params = new HttpParams().set('limit', limit);
    if (actor) {
      params = params.set('actor', actor);
    }
    if (action) {
      params = params.set('action', action);
    }
    return this.http.get('/api/admin/audit/export', { params, responseType: 'text' });
  }

  /** What the record audit sections can inspect. Administrators only. */
  recordEntities(): Observable<RecordEntityOption[]> {
    return this.http.get<RecordEntityOption[]>('/api/admin/records/entities');
  }

  /**
   * Deleted rows of one entity, newest deletion first. Administrators only, and
   * read-only: nothing is restored or purged from here (ADR 0006).
   */
  deletedRecords(entity: string, page = 0, size = 20, actor?: string, since?: string):
      Observable<Page<RecordAudit>> {
    let params = pageParams(page, size).set('entity', entity);
    if (actor) {
      params = params.set('actor', actor);
    }
    if (since) {
      params = params.set('since', since);
    }
    return this.http.get<Page<RecordAudit>>('/api/admin/records/deleted', { params });
  }

  /** Rows modified inside a window of time, deleted or not. Administrators only. */
  recordChanges(entity: string, since?: string, limit = 100): Observable<RecordAudit[]> {
    let params = new HttpParams().set('entity', entity).set('limit', limit);
    if (since) {
      params = params.set('since', since);
    }
    return this.http.get<RecordAudit[]>('/api/admin/records/changes', { params });
  }

  /** The audit card of one row, whether the board can still load it or not. */
  recordCard(entity: string, id: number): Observable<RecordAudit> {
    return this.http.get<RecordAudit>(`/api/admin/records/${entity}/${id}`);
  }

  /** The revisions of one row, newest first. Administrators only. */
  recordHistory(entity: string, id: number, limit = 50): Observable<RecordRevision[]> {
    return this.http.get<RecordRevision[]>(`/api/admin/records/${entity}/${id}/history`, {
      params: { limit },
    });
  }

  /** The who-is-online summary. */
  presenceOnline(limit = 60): Observable<PresenceSummary> {
    return this.http.get<PresenceSummary>('/api/presence/online', { params: { limit } });
  }

  /** Every saved revision of a message, newest first. */
  editHistory(postId: number): Observable<EditRevision[]> {
    return this.http.get<EditRevision[]>(`/api/posts/${postId}/edit-history`);
  }

  /** Restores one revision of a message (its author or the staff). */
  restoreRevision(postId: number, revisionId: number): Observable<Post> {
    return this.http.post<Post>(`/api/posts/${postId}/edit-history/${revisionId}/restore`, {});
  }

  /** Who follows a member, newest first, one page at a time (S-104). */
  followers(username: string, page = 0, size = 20): Observable<Page<MemberCard>> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<Page<MemberCard>>(`/api/members/${encodeURIComponent(username)}/followers`, { params });
  }

  /** Whom a member follows, newest first, one page at a time. */
  following(username: string, page = 0, size = 20): Observable<Page<MemberCard>> {
    const params = new HttpParams().set('page', page).set('size', size);
    return this.http.get<Page<MemberCard>>(`/api/members/${encodeURIComponent(username)}/following`, { params });
  }

  updateProfile(bio: string | null, location: string | null, signature: string | null,
          birthDate?: string | null, gender?: string | null): Observable<SelfUser> {
    return this.http.put<SelfUser>('/api/members/me', { bio, location, signature, birthDate, gender });
  }

  uploadAvatar(file: File): Observable<{ avatarUrl: string }> {
    const body = new FormData();
    body.append('file', file, file.name);
    return this.http.put<{ avatarUrl: string }>('/api/members/me/avatar', body);
  }

  deleteAvatar(): Observable<void> {
    return this.http.delete<void>('/api/members/me/avatar');
  }

  moderationHistory(username: string): Observable<LogEntry[]> {
    return this.http.get<LogEntry[]>(`/api/moderation/users/${encodeURIComponent(username)}/history`);
  }

  // ---- Profile wall ----

  profileWall(username: string, page = 0, size = 10): Observable<Page<ProfilePost>> {
    return this.http.get<Page<ProfilePost>>(`/api/members/${encodeURIComponent(username)}/wall`,
      { params: pageParams(page, size) });
  }

  writeOnWall(username: string, body: string): Observable<ProfilePost> {
    return this.http.post<ProfilePost>(`/api/members/${encodeURIComponent(username)}/wall`, { body });
  }

  likeProfilePost(id: number | string): Observable<ProfilePost> {
    return this.http.post<ProfilePost>(`/api/profile-posts/${id}/like`, {});
  }

  deleteProfilePost(id: number | string): Observable<void> {
    return this.http.delete<void>(`/api/profile-posts/${id}`);
  }

  // ---- Conversations ----

  conversations(page = 0, size = 20): Observable<Page<ConversationSummary>> {
    return this.http.get<Page<ConversationSummary>>('/api/conversations', { params: pageParams(page, size) });
  }

  /** Reads a conversation by its numeric id or its public key: the API resolves both. */
  conversation(ref: number | string): Observable<ConversationDetail> {
    return this.http.get<ConversationDetail>(`/api/conversations/${ref}`);
  }

  /** Reads older messages before the oldest visible message, without shifting when new ones arrive. */
  olderConversationMessages(ref: number | string, before: number, size = 50): Observable<ConversationHistory> {
    return this.http.get<ConversationHistory>(`/api/conversations/${ref}/messages`, { params: { before, size } });
  }

  createConversation(payload: NewConversation): Observable<ConversationDetail> {
    return this.http.post<ConversationDetail>('/api/conversations', payload);
  }

  replyConversation(id: number, body: string): Observable<ConversationMessage> {
    return this.http.post<ConversationMessage>(`/api/conversations/${id}/messages`, { body });
  }

  markConversationRead(id: number): Observable<void> {
    return this.http.post<void>(`/api/conversations/${id}/read`, {});
  }

  leaveConversation(id: number): Observable<void> {
    return this.http.post<void>(`/api/conversations/${id}/leave`, {});
  }

  // ---- Watched ----

  watched(page = 0, size = 15): Observable<Page<WatchedThread>> {
    return this.http.get<Page<WatchedThread>>('/api/watched', { params: pageParams(page, size) });
  }

  // ---- Watched tags ----

  /** The tags the member watches, alphabetically. */
  watchedTags(): Observable<WatchedTag[]> {
    return this.http.get<WatchedTag[]>('/api/tags/watched');
  }

  /** Whether the viewer watches a tag and how many members do (public). */
  tagWatchState(slug: string): Observable<TagWatchState> {
    return this.http.get<TagWatchState>(`/api/tags/${slug}/watch`);
  }

  /** Starts watching a tag: new threads wearing it ring the bell. */
  watchTag(slug: string): Observable<TagWatchState> {
    return this.http.post<TagWatchState>(`/api/tags/${slug}/watch`, {});
  }

  /** Stops watching a tag. */
  unwatchTag(slug: string): Observable<TagWatchState> {
    return this.http.delete<TagWatchState>(`/api/tags/${slug}/watch`);
  }

  // ---- Thread insights, settings & account ----

  /** The map of a thread: participants, size and most reacted messages. */
  threadSummary(threadRef: number | string): Observable<ThreadSummary> {
    return this.http.get<ThreadSummary>(`/api/threads/${threadRef}/summary`);
  }

  similarThreads(threadRef: number | string, limit = 5): Observable<ThreadListItem[]> {
    return this.http.get<ThreadListItem[]>(`/api/threads/${threadRef}/similar`,
        { params: { limit } });
  }

  mySettings(): Observable<UserSettings> {
    return this.http.get<UserSettings>('/api/members/me/settings');
  }

  updateSettings(changes: UserSettingsChanges): Observable<UserSettings> {
    return this.http.put<UserSettings>('/api/members/me/settings', changes);
  }

  /** Everything the member gave the board, as a JSON document to keep (rate limited). */
  exportMyData(): Observable<MemberExport> {
    return this.http.get<MemberExport>('/api/members/me/export');
  }

  /**
   * Asks to leave (ADR 0018): the password —and the second-factor code when the
   * account uses one— proves it is the member asking. Nothing closes today: the
   * returned user carries `deletionScheduledFor`, fourteen days ahead.
   */
  requestAccountDeletion(password: string, totp?: string | null): Observable<SelfUser> {
    return this.http.post<SelfUser>('/api/members/me/deletion', { password, totp: totp || null });
  }

  /** Changes their mind: the request closes and the account was never touched. */
  cancelAccountDeletion(): Observable<SelfUser> {
    return this.http.delete<SelfUser>('/api/members/me/deletion');
  }

  /** Where the member stands with the weekly digest by mail; `available` false hides the section. */
  digestState(): Observable<EmailDigestState> {
    return this.http.get<EmailDigestState>('/api/digest');
  }

  /** Asks for the digest: the API mails a confirmation link and answers `pending`. */
  requestDigest(): Observable<EmailDigestState> {
    return this.http.post<EmailDigestState>('/api/digest', null);
  }

  /** Opt-out from Settings, with the session. */
  cancelDigest(): Observable<void> {
    return this.http.delete<void>('/api/digest');
  }

  /** The link in the confirmation mail; no session needed. */
  confirmDigest(token: string): Observable<void> {
    return this.http.post<void>('/api/digest/confirm', { token });
  }

  /** The link at the bottom of every digest; no session needed. */
  unsubscribeDigest(token: string): Observable<void> {
    return this.http.post<void>('/api/digest/unsubscribe', { token });
  }

  /** Runs the weekly digest job now (administrators); same six-day gap as the schedule. */
  runDigest(): Observable<DigestRunReport> {
    return this.http.post<DigestRunReport>('/api/admin/digest/run', null);
  }

  /** Rebuilds the whole search index now (administrators); 409 while another rebuild runs. */
  reindexSearch(): Observable<SearchReindexReport> {
    return this.http.post<SearchReindexReport>('/api/admin/search/reindex', null);
  }

  /** Reads the authenticated Web Push capability without touching public caches. */
  pushConfig(): Observable<PushConfig> {
    return this.http.get<PushConfig>('/api/notifications/push/config');
  }

  /** Registers the current browser endpoint after the member grants permission. */
  subscribePush(request: PushSubscriptionRequest): Observable<PushConfig> {
    return this.http.put<PushConfig>('/api/notifications/push/subscription', request);
  }

  /** Checks only whether this exact browser endpoint belongs to the member. */
  pushSubscriptionStatus(endpoint: string): Observable<PushSubscriptionStatus> {
    return this.http.post<PushSubscriptionStatus>('/api/notifications/push/subscription/status', { endpoint });
  }

  /** Revokes one browser endpoint. */
  unsubscribePush(endpoint: string): Observable<void> {
    return this.http.delete<void>('/api/notifications/push/subscription', { params: { endpoint } });
  }

  /**
   * Changes the password; the answer carries a FRESH session: the backend
   * bumps the token version (every other session dies right there) but this
   * device receives a replacement token so the member keeps working.
   */
  changePassword(currentPassword: string, newPassword: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>('/api/auth/change-password', { currentPassword, newPassword });
  }

  /**
   * Asks to move the account to another mailbox (ADR 0046). The password is
   * the proof; `pending` says a link went to the new address and the current
   * one stays until it is opened (`false`: applied at once, forum without mail).
   */
  changeEmail(currentPassword: string, newEmail: string): Observable<EmailChangeResponse> {
    return this.http.post<EmailChangeResponse>('/api/auth/change-email', { currentPassword, newEmail });
  }

  /** The link mailed to the new address: no session needed, the token is the proof. */
  confirmEmailChange(token: string): Observable<void> {
    return this.http.post<void>('/api/auth/change-email/confirm', { token });
  }

  /**
   * Signs the member out of EVERY device, this one included (the token dies
   * with the server bump of the token version). The caller cleans the local
   * session right after and lands on the login.
   */
  logoutAllSessions(): Observable<void> {
    return this.http.post<void>('/api/auth/logout-sessions', {});
  }

  /**
   * Closes every other session and answers with a fresh token for this one.
   * A step-up action: an old session is asked for the password or the passkey first.
   */
  logoutOtherSessions(): Observable<AuthResponse> {
    return this.http.post<AuthResponse>('/api/auth/logout-others', {});
  }

  createReport(postId: number, reason: string, category: ReportCategory = 'RULE_BREAK'): Observable<Report> {
    return this.http.post<Report>('/api/reports', { postId, reason, category });
  }

  mySanction(): Observable<SanctionView> {
    return this.http.get<SanctionView>('/api/me/sanction');
  }

  createAppeal(message: string, banId?: number | null): Observable<Appeal> {
    return this.http.post<Appeal>('/api/appeals', { message, ...(banId != null ? { banId } : {}) });
  }

  // ---- Board administration ----

  createCategory(name: string, description: string): Observable<CategoryGroup> {
    return this.http.post<CategoryGroup>('/api/categories', { name, description });
  }

  createForum(parentSlug: string, name: string, description: string): Observable<Category> {
    return this.http.post<Category>(`/api/categories/${parentSlug}/forums`, { name, description });
  }

  updateCategory(slug: string, name: string, description: string): Observable<Category> {
    return this.http.put<Category>(`/api/categories/${encodeURIComponent(slug)}`, { name, description });
  }

  // ---- Notifications ----

  notifications(page = 0, size = 10, unreadOnly = false): Observable<Page<AppNotification>> {
    let params = pageParams(page, size);
    if (unreadOnly) {
      params = params.set('unread', 'true');
    }
    return this.http.get<Page<AppNotification>>('/api/notifications', { params });
  }

  /** One notification belonging to this member, including historical notices without a target. */
  notification(id: number): Observable<AppNotification> {
    return this.http.get<AppNotification>(`/api/notifications/${id}`);
  }

  // ---- Misc ----

  trophies(): Observable<Trophy[]> {
    return this.http.get<Trophy[]>('/api/trophies');
  }

  /** The member-title ladder, ascending by required points. */
  memberTitles(): Observable<MemberTitleStep[]> {
    return this.http.get<MemberTitleStep[]>('/api/trophies/titles');
  }

  stats(): Observable<SiteStats> {
    return this.http.get<SiteStats>('/api/stats');
  }

  /** Live results for the header search dropdown. */
  quickSearch(query: string): Observable<QuickResults> {
    return this.http.get<QuickResults>('/api/search/quick', { params: { q: query } });
  }

  /** Marks a forum node as read up to now for the member. */
  visitForum(slug: string): void {
    this.http.post(`/api/categories/${slug}/visit`, {}).subscribe({ error: () => undefined });
  }

  /** Marks a forum node and all its children as read for the member. */
  markForumRead(slug: string): Observable<void> {
    return this.http.post<void>(`/api/categories/${slug}/read`, {});
  }

  /** Marks EVERY board as read for the member in a single call. */
  markAllForumsRead(): Observable<{ boards: number }> {
    return this.http.post<{ boards: number }>('/api/categories/read-all', {});
  }

  /** Generates (not activates) the TOTP secret of the caller. */
  setupTotp(): Observable<TotpSetup> {
    return this.http.post<TotpSetup>('/api/auth/2fa/setup', {});
  }

  // ── Passkeys (ADR 0043) ─────────────────────────────────────────────────

  listPasskeys(): Observable<Passkey[]> {
    return this.http.get<Passkey[]>('/api/auth/passkeys');
  }

  passkeyCreationOptions(): Observable<WebAuthnOptionsJson> {
    return this.http.post<WebAuthnOptionsJson>('/api/auth/passkeys/options', {});
  }

  registerPasskey(label: string, credential: PasskeyCredentialJson): Observable<Passkey> {
    return this.http.post<Passkey>('/api/auth/passkeys', { label, credential });
  }

  /** The password travels with the removal: a stolen session must not strip the factor. */
  removePasskey(id: number, currentPassword: string): Observable<void> {
    return this.http.delete<void>(`/api/auth/passkeys/${id}`, { body: { currentPassword } });
  }

  enableTotp(code: string): Observable<void> {
    return this.http.post<void>('/api/auth/2fa/enable', { code });
  }

  disableTotp(code: string): Observable<void> {
    return this.http.post<void>('/api/auth/2fa/disable', { code });
  }

  /** Quarantine queue of the moderation console (staff). */
  quarantineQueue(): Observable<QuarantinedPost[]> {
    return this.http.get<QuarantinedPost[]>('/api/moderation/quarantine');
  }

  approveQuarantined(postId: number): Observable<void> {
    return this.http.post<void>(`/api/moderation/quarantine/${postId}/approve`, {});
  }

  rejectQuarantined(postId: number): Observable<void> {
    return this.http.post<void>(`/api/moderation/quarantine/${postId}/reject`, {});
  }

  /** Automoderation ruleset (administrators only). */
  wordFilters(): Observable<WordFilter[]> {
    return this.http.get<WordFilter[]>('/api/admin/word-filters');
  }

  createWordFilter(pattern: string, action: WordFilterAction): Observable<WordFilter> {
    return this.http.post<WordFilter>('/api/admin/word-filters', { pattern, action });
  }

  setWordFilterEnabled(id: number, enabled: boolean): Observable<WordFilter> {
    return this.http.put<WordFilter>(`/api/admin/word-filters/${id}/enabled`, { enabled });
  }

  deleteWordFilter(id: number): Observable<void> {
    return this.http.delete<void>(`/api/admin/word-filters/${id}`);
  }

  search(query: string, filters: SearchFilters = {}): Observable<SearchResults> {
    const params: Record<string, string> = { q: query };
    if (filters.category) {
      params['category'] = filters.category;
    }
    if (filters.since) {
      params['since'] = filters.since;
    }
    if (filters.in === 'titles') {
      params['in'] = 'titles';
    }
    if (filters.order && filters.order !== 'relevance') {
      params['order'] = filters.order;
    }
    return this.http.get<SearchResults>('/api/search', { params });
  }

  /** "Find all content" of one member, XenForo style. */
  searchByAuthor(username: string): Observable<SearchResults> {
    return this.http.get<SearchResults>('/api/search', { params: { author: username } });
  }

  /** Keyword search scoped to the content of one member. */
  searchInAuthor(query: string, username: string): Observable<SearchResults> {
    return this.http.get<SearchResults>('/api/search', { params: { q: query, author: username } });
  }

  /** Live check so nobody can claim an username that already exists. */
  usernameAvailable(username: string): Observable<UsernameAvailability> {
    return this.http.get<UsernameAvailability>('/api/auth/username-available',
        { params: { username } });
  }
}
