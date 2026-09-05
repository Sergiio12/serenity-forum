import { Injectable, computed, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';

import { AuthResponse, SelfUser } from './models/api.models';

const STORAGE_KEY = 'serenity.session';

interface StoredSession {
  token: string;
  user: SelfUser;
}

/**
 * Holds the authenticated session (JWT + user) and persists it in localStorage.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly currentUser = signal<SelfUser | null>(this.restore()?.user ?? null);
  private readonly currentToken = signal<string | null>(this.restore()?.token ?? null);

  readonly user = computed(() => this.currentUser());
  readonly token = computed(() => this.currentToken());
  readonly isAuthenticated = computed(() => this.currentToken() !== null);
  readonly isStaff = computed(() => {
    const role = this.currentUser()?.role;
    return role === 'STAFF' || role === 'ADMIN';
  });
  readonly isAdmin = computed(() => this.currentUser()?.role === 'ADMIN');

  constructor(private readonly http: HttpClient) {}

  /** Creates a new account and stores the session. */
  register(username: string, email: string, password: string) {
    return this.http
      .post<AuthResponse>('/api/auth/register', { username, email, password })
      .pipe(tap((response) => this.store(response)));
  }

  /** Exchanges credentials for a session. */
  login(identifier: string, password: string) {
    return this.http
      .post<AuthResponse>('/api/auth/login', { identifier, password })
      .pipe(tap((response) => this.store(response)));
  }

  /** Drops the local session. */
  logout(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.currentUser.set(null);
    this.currentToken.set(null);
  }

  /** Replaces the cached user representation (e.g. after a profile edit). */
  updateUser(user: SelfUser): void {
    const session = this.restore();
    if (session) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...session, user }));
    }
    this.currentUser.set(user);
  }

  private store(response: AuthResponse): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: response.token, user: response.user }));
    this.currentUser.set(response.user);
    this.currentToken.set(response.token);
  }

  private restore(): StoredSession | null {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as StoredSession;
    } catch {
      return null;
    }
  }
}
