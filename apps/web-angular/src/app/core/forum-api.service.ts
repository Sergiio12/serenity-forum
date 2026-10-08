import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import {
  AuthResponse,
  RelatedAccount,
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
  ConversationDetail,
  ConversationMessage,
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
  Ban,
  Isolation,
  BirthdayEntry,
  MemberCard,
  MemberProfile,
  SiteConfig,
  PermissionInfo,
  PermissionOverride,
  Report,
  BulkReportAction,
  BulkReportResult,
  MemberContext,
  SanctionView,
  UserPermissions,
  ModerationOverview,
  Page,
  Post,
  ThanksResult,
  ProfilePost,
  ProfilePostComment,
  ReactionCount,
  ReactionKind,
  ReportCategory,
  ReportStatus,
  UserSettings,
  PushConfig,
  PushSubscriptionRequest,
  PushSubscriptionStatus,
  Warning,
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
  QuarantinedPost,
  MoodSummary,
  MemberNote,
  WordFilter,
  WordFilterAction,
  RecordAudit,
  RecordEntityOption,
  RecordRevision,
  MemberExport,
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

  members(page = 0, size = 20, sort = 'points', query?: string): Observable<Page<MemberCard>> {
    let params = pageParams(page, size).set('sort', sort);
    if (query) {
      params = params.set('q', query);
    }
    return this.http.get<Page<MemberCard>>('/api/members', { params });
  }

  member(username: string): Observable<MemberProfile> {
    return this.http.get<MemberProfile>(`/api/members/${encodeURIComponent(username)}`);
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

  /** Edits a profile wall post (its author or the staff). */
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
  updateSite(config: SiteConfig): Observable<SiteConfig> {
    return this.http.put<SiteConfig>('/api/admin/site', config);
  }

  /** Deletes a member account. Administrators only; the team is protected. */
  deleteAccount(username: string): Observable<void> {
    return this.http.delete<void>('/api/admin/users/' + username);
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

  followers(username: string): Observable<MemberCard[]> {
    return this.http.get<MemberCard[]>(`/api/members/${encodeURIComponent(username)}/followers`);
  }

  following(username: string): Observable<MemberCard[]> {
    return this.http.get<MemberCard[]>(`/api/members/${encodeURIComponent(username)}/following`);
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

  // ---- Reports & moderation ----

  /** Threads related to one thread: shared tags first, board fallback after. */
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

  updateSettings(changes: Partial<UserSettings>): Observable<UserSettings> {
    return this.http.put<UserSettings>('/api/members/me/settings', changes);
  }

  /** Everything the member gave the board, as a JSON document to keep (rate limited). */
  exportMyData(): Observable<MemberExport> {
    return this.http.get<MemberExport>('/api/members/me/export');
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
   * Signs the member out of EVERY device, this one included (the token dies
   * with the server bump of the token version). The caller cleans the local
   * session right after and lands on the login.
   */
  logoutAllSessions(): Observable<void> {
    return this.http.post<void>('/api/auth/logout-sessions', {});
  }

  /** Staff investigation: possibly related accounts (never shows addresses). */
  relatedAccounts(username: string): Observable<RelatedAccount[]> {
    return this.http.get<RelatedAccount[]>(`/api/moderation/related/${encodeURIComponent(username)}`);
  }

  warnUser(username: string, reason: string, points: number): Observable<Warning> {
    return this.http.post<Warning>(`/api/moderation/users/${encodeURIComponent(username)}/warn`, { reason, points });
  }

  userWarnings(username: string): Observable<Warning[]> {
    return this.http.get<Warning[]>(`/api/moderation/users/${encodeURIComponent(username)}/warnings`);
  }

  createReport(postId: number, reason: string, category: ReportCategory = 'RULE_BREAK'): Observable<Report> {
    return this.http.post<Report>('/api/reports', { postId, reason, category });
  }

  reports(status: ReportStatus | 'ALL', page = 0, size = 15): Observable<Page<Report>> {
    const params = pageParams(page, size);
    const finalParams = status === 'ALL' ? params : params.set('status', status);
    return this.http.get<Page<Report>>('/api/reports', { params: finalParams });
  }

  resolveReport(reportId: number, note: string): Observable<Report> {
    return this.http.post<Report>(`/api/reports/${reportId}/resolve`, { note });
  }

  dismissReport(reportId: number, note: string): Observable<Report> {
    return this.http.post<Report>(`/api/reports/${reportId}/dismiss`, { note });
  }

  /** Closes several queued reports with one verdict; already reviewed ones are skipped. */
  bulkReports(ids: number[], action: BulkReportAction, note?: string): Observable<BulkReportResult> {
    return this.http.post<BulkReportResult>('/api/reports/bulk', { ids, action, note });
  }

  /** Staff dossier of a member: warnings, notes, sanctions and report history. */
  memberContext(username: string): Observable<MemberContext> {
    return this.http.get<MemberContext>(`/api/moderation/users/${encodeURIComponent(username)}/context`);
  }

  moderationLog(page = 0, size = 15, action?: string, moderator?: string): Observable<Page<LogEntry>> {
    let params = pageParams(page, size);
    if (action) {
      params = params.set('action', action);
    }
    if (moderator) {
      params = params.set('moderator', moderator);
    }
    return this.http.get<Page<LogEntry>>('/api/moderation/log', { params });
  }

  /** Private staff notes about a member. */
  memberNotes(username: string): Observable<MemberNote[]> {
    return this.http.get<MemberNote[]>(`/api/moderation/users/${username}/notes`);
  }

  /** Adds a private staff note about a member. */
  addMemberNote(username: string, note: string): Observable<MemberNote> {
    return this.http.post<MemberNote>(`/api/moderation/users/${username}/notes`, { note });
  }

  /** Removes a staff note (its author or an administrator). */
  removeMemberNote(noteId: number): Observable<void> {
    return this.http.delete<void>(`/api/moderation/notes/${noteId}`);
  }

  moderationOverview(): Observable<ModerationOverview> {
    return this.http.get<ModerationOverview>('/api/moderation/overview');
  }

  banUser(username: string, reason: string, durationSeconds: number | null): Observable<Ban> {
    return this.http.post<Ban>(`/api/moderation/users/${encodeURIComponent(username)}/ban`,
      { reason, durationSeconds });
  }

  bans(filter: 'active' | 'history', page = 0, size = 15): Observable<Page<Ban>> {
    return this.http.get<Page<Ban>>('/api/moderation/bans',
      { params: pageParams(page, size).set('filter', filter) });
  }

  liftBan(banId: number, note: string): Observable<Ban> {
    return this.http.post<Ban>(`/api/moderation/bans/${banId}/lift`, { note });
  }

  mySanction(): Observable<SanctionView> {
    return this.http.get<SanctionView>('/api/me/sanction');
  }

  createAppeal(message: string): Observable<Appeal> {
    return this.http.post<Appeal>('/api/appeals', { message });
  }

  appeals(status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'ALL', page = 0, size = 15): Observable<Page<Appeal>> {
    const params = pageParams(page, size);
    const finalParams = status === 'ALL' ? params : params.set('status', status);
    return this.http.get<Page<Appeal>>('/api/moderation/appeals', { params: finalParams });
  }

  assignAppeal(appealId: number, assignee: string | null): Observable<Appeal> {
    return this.http.post<Appeal>(`/api/moderation/appeals/${appealId}/assign`, { assignee });
  }

  resolveAppeal(appealId: number, accept: boolean, note: string): Observable<Appeal> {
    return this.http.post<Appeal>(`/api/moderation/appeals/${appealId}/resolve`, { accept, note });
  }

  isolateUser(username: string, target: string, reason: string | null): Observable<Isolation> {
    return this.http.post<Isolation>(`/api/moderation/users/${encodeURIComponent(username)}/isolate`,
      { target, reason });
  }

  liftIsolation(username: string, target: string): Observable<void> {
    return this.http.delete<void>(`/api/moderation/users/${encodeURIComponent(username)}/isolate/`
      + encodeURIComponent(target));
  }

  allIsolations(): Observable<Isolation[]> {
    return this.http.get<Isolation[]>('/api/moderation/isolations');
  }

  userIsolations(username: string): Observable<Isolation[]> {
    return this.http.get<Isolation[]>(`/api/moderation/users/${encodeURIComponent(username)}/isolation`);
  }

  permissionCatalog(): Observable<PermissionInfo[]> {
    return this.http.get<PermissionInfo[]>('/api/admin/permissions');
  }

  userPermissions(username: string): Observable<UserPermissions> {
    return this.http.get<UserPermissions>(`/api/admin/users/${encodeURIComponent(username)}/permissions`);
  }

  setUserPermissions(username: string, grants: PermissionOverride[]): Observable<UserPermissions> {
    return this.http.put<UserPermissions>(`/api/admin/users/${encodeURIComponent(username)}/permissions`,
      { grants });
  }

  togglePinPost(postId: number): Observable<{ postId: number; pinned: boolean }> {
    return this.http.post<{ postId: number; pinned: boolean }>(`/api/posts/${postId}/pin`, {});
  }

  flagPostAsSpam(postId: number): Observable<Report> {
    return this.http.post<Report>(`/api/posts/${postId}/spam`, {});
  }

  unbanUser(username: string): Observable<void> {
    return this.http.post<void>(`/api/moderation/users/${encodeURIComponent(username)}/unban`, {});
  }

  muteUser(username: string, hours: number, reason: string): Observable<void> {
    return this.http.post<void>(`/api/moderation/users/${encodeURIComponent(username)}/mute`, { hours, reason });
  }

  unmuteUser(username: string): Observable<void> {
    return this.http.post<void>(`/api/moderation/users/${encodeURIComponent(username)}/unmute`, {});
  }

  changeRole(username: string, role: MemberCard['role']): Observable<SelfUser> {
    return this.http.put<SelfUser>(`/api/moderation/users/${encodeURIComponent(username)}/role`, { role });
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

  /** The caller's private mood journal overview. */
  moodSummary(): Observable<MoodSummary> {
    return this.http.get<MoodSummary>('/api/mood/me');
  }

  /** Creates or replaces today's mood check-in. */
  saveMood(mood: number, note: string): Observable<MoodSummary> {
    return this.http.put<MoodSummary>('/api/mood/today', { mood, note });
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
    if (filters.order && filters.order !== 'newest') {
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

function pageParams(page: number, size: number): HttpParams {
  return new HttpParams().set('page', page).set('size', size);
}
