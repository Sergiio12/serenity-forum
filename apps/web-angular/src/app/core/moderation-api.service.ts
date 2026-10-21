import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  RelatedAccount,
  LogEntry,
  Appeal,
  Ban,
  Isolation,
  MemberCard,
  PermissionInfo,
  PermissionOverride,
  Report,
  BulkReportAction,
  BulkReportResult,
  MemberContext,
  UserPermissions,
  ModerationOverview,
  Page,
  ReportStatus,
  Warning,
  SelfUser,
  MemberNote,
} from './models/api.models';

/**
 * The team's console: reports, warnings, bans, mutes, appeals, isolations,
 * staff notes, fine permissions and the moderation log. Member-facing
 * calls (reporting a message, reading one's own sanction, appealing) stay in
 * ForumApi; this facade is what the staff screens inject. Split out of the
 * main facade, which had grown past the size the guard warns about.
 */
@Injectable({ providedIn: 'root' })
export class ModerationApi {
  private readonly http = inject(HttpClient);

  /** Staff investigation: possibly related accounts (never shows addresses). */
  relatedAccounts(username: string): Observable<RelatedAccount[]> {
    return this.http.get<RelatedAccount[]>(`/api/moderation/related/${encodeURIComponent(username)}`);
  }

  warnUser(username: string, reason: string, points: number): Observable<Warning> {
    return this.http.post<Warning>(`/api/moderation/users/${encodeURIComponent(username)}/warn`, { reason, points });
  }

  /** Every recent formal warning, newest first (warnings permission). */
  recentWarnings(): Observable<Warning[]> {
    return this.http.get<Warning[]>('/api/moderation/warnings');
  }

  userWarnings(username: string): Observable<Warning[]> {
    return this.http.get<Warning[]>(`/api/moderation/users/${encodeURIComponent(username)}/warnings`);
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
    return this.http.delete<void>(
      `/api/moderation/users/${encodeURIComponent(username)}/isolate/${encodeURIComponent(target)}`);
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
}

function pageParams(page: number, size: number): HttpParams {
  return new HttpParams().set('page', page).set('size', size);
}
