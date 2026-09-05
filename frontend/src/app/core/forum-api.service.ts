import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import {
  CategoryGroup,
  FeedItem,
  MemberCard,
  MemberProfile,
  Page,
  Post,
  SearchResults,
  SelfUser,
  SiteStats,
  ThreadDetail,
  ThreadListItem,
  Trophy,
  WatchedThread,
} from './models/api.models';

/**
 * Thin, typed access layer over the forum REST API.
 */
@Injectable({ providedIn: 'root' })
export class ForumApi {
  private readonly http = inject(HttpClient);

  // ---- Auth ----

  me(): Observable<SelfUser> {
    return this.http.get<SelfUser>('/api/auth/me');
  }

  // ---- Boards ----

  categories(): Observable<CategoryGroup[]> {
    return this.http.get<CategoryGroup[]>('/api/categories');
  }

  category(slug: string): Observable<CategoryGroup> {
    return this.http.get<CategoryGroup>(`/api/categories/${slug}`);
  }

  threadsOf(slug: string, page = 0, size = 15): Observable<Page<ThreadListItem>> {
    return this.http.get<Page<ThreadListItem>>(`/api/categories/${slug}/threads`, { params: pageParams(page, size) });
  }

  // ---- Threads ----

  thread(id: number, page = 0, size = 15): Observable<ThreadDetail> {
    return this.http.get<ThreadDetail>(`/api/threads/${id}`, { params: pageParams(page, size) });
  }

  createThread(slug: string, title: string, content: string): Observable<ThreadDetail> {
    return this.http.post<ThreadDetail>(`/api/categories/${slug}/threads`, { title, content });
  }

  reply(threadId: number, content: string): Observable<Post> {
    return this.http.post<Post>(`/api/threads/${threadId}/posts`, { content });
  }

  moderate(threadId: number, sticky: boolean, locked: boolean): Observable<ThreadListItem> {
    return this.http.post<ThreadListItem>(`/api/threads/${threadId}/moderate`, { sticky, locked });
  }

  toggleWatch(threadId: number): Observable<{ watching: boolean }> {
    return this.http.post<{ watching: boolean }>(`/api/threads/${threadId}/watch`, {});
  }

  // ---- Messages ----

  like(postId: number): Observable<{ liked: boolean; likeCount: number }> {
    return this.http.post<{ liked: boolean; likeCount: number }>(`/api/posts/${postId}/like`, {});
  }

  editPost(postId: number, content: string): Observable<Post> {
    return this.http.put<Post>(`/api/posts/${postId}`, { content });
  }

  deletePost(postId: number): Observable<void> {
    return this.http.delete<void>(`/api/posts/${postId}`);
  }

  whatsNew(page = 0, size = 15): Observable<Page<FeedItem>> {
    return this.http.get<Page<FeedItem>>('/api/whats-new', { params: pageParams(page, size) });
  }

  // ---- Members ----

  members(page = 0, size = 20, sort = 'points'): Observable<Page<MemberCard>> {
    const params = pageParams(page, size).set('sort', sort);
    return this.http.get<Page<MemberCard>>('/api/members', { params });
  }

  member(username: string): Observable<MemberProfile> {
    return this.http.get<MemberProfile>(`/api/members/${encodeURIComponent(username)}`);
  }

  updateProfile(bio: string): Observable<SelfUser> {
    return this.http.put<SelfUser>('/api/members/me', { bio });
  }

  // ---- Watched ----

  watched(page = 0, size = 15): Observable<Page<WatchedThread>> {
    return this.http.get<Page<WatchedThread>>('/api/watched', { params: pageParams(page, size) });
  }

  // ---- Misc ----

  trophies(): Observable<Trophy[]> {
    return this.http.get<Trophy[]>('/api/trophies');
  }

  stats(): Observable<SiteStats> {
    return this.http.get<SiteStats>('/api/stats');
  }

  search(query: string): Observable<SearchResults> {
    return this.http.get<SearchResults>('/api/search', { params: { q: query } });
  }
}

function pageParams(page: number, size: number): HttpParams {
  return new HttpParams().set('page', page).set('size', size);
}
