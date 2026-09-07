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
 * Holds the authenticated session (JWT + user) and persists it between
 * visits: "remember me" keeps it in localStorage, otherwise sessionStorage
 * (cleared when the browser tab closes).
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

  /** Creates a new account and stores the session (remembered by default). */
  register(username: string, email: string, password: string, inviteCode?: string) {
    return this.http
      .post<AuthResponse>('/api/auth/register', { username, email, password, inviteCode })
      .pipe(tap((response) => this.store(response, true)));
  }

  /** Exchanges credentials for a session. */
  login(identifier: string, password: string, remember = true) {
    return this.http
      .post<AuthResponse>('/api/auth/login', { identifier, password })
      .pipe(tap((response) => this.store(response, remember)));
  }

  /** Drops the local session. */
  logout(): void {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    this.currentUser.set(null);
    this.currentToken.set(null);
  }

  /** Replaces the cached user representation (e.g. after a profile edit). */
  updateUser(user: SelfUser): void {
    const session = this.restore();
    if (session) {
      this.writeSession({ ...session, user });
    }
    this.currentUser.set(user);
  }

  private store(response: AuthResponse, remember: boolean): void {
    const session = { token: response.token, user: response.user };
    if (remember) {
      sessionStorage.removeItem(STORAGE_KEY);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
    this.currentUser.set(response.user);
    this.currentToken.set(response.token);
  }

  private writeSession(session: StoredSession): void {
    if (localStorage.getItem(STORAGE_KEY) !== null) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } else if (sessionStorage.getItem(STORAGE_KEY) !== null) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  }

  private restore(): StoredSession | null {
    const storages = [localStorage, sessionStorage];
    for (const storage of storages) {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) {
        try {
          return JSON.parse(raw) as StoredSession;
        } catch {
          storage.removeItem(STORAGE_KEY);
        }
      }
    }
    return null;
  }
}
