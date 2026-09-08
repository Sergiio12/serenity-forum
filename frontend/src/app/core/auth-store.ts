import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { NotificationStreamService } from './notification-stream.service';
import { Router } from '@angular/router';
import { tap } from 'rxjs';

import { AuthResponse, SelfUser } from './models/api.models';
import { FeedbackService } from './feedback.service';

const STORAGE_KEY = 'serenity.session';
const REMEMBERED_KEY = 'serenity.remember';

interface StoredSession {
  token: string;
  user: SelfUser;
}

/**
 * Credentials the member asked us to remember ("Recuérdame"). They are NOT a
 * session: they only prefill the login form of the next visit. Obfuscated at
 * rest so they never sit as plain readable text in the browser storage.
 */
interface RememberedCredentials {
  identifier: string;
  secret: string;
  savedAt: number;
}

const obfuscate = (value: string): string => btoa(encodeURIComponent(value));
const deobfuscate = (value: string): string => decodeURIComponent(atob(value));

/**
 * Holds the authenticated session (JWT + user). The BACKEND is the source of
 * truth: the store restores the session locally, `verifySession` checks it
 * against /api/auth/me on boot and on focus, the HTTP interceptor drops it
 * the moment the API answers 401, and the `storage` event mirrors a logout
 * performed in another tab.
 *
 * The session itself is always short-lived and bound to the tab
 * (sessionStorage, ~24h of JWT): whoever returns after a while must sign in
 * again. "Recuérdame" never extends it; it only prefills the credentials.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly currentUser = signal<SelfUser | null>(this.restore()?.user ?? null);
  private readonly currentToken = signal<string | null>(this.restore()?.token ?? null);

  /** Increments on every login/logout/expiry: stores reset on change. */
  private readonly epoch = signal(0);

  readonly user = computed(() => this.currentUser());
  readonly token = computed(() => this.currentToken());
  readonly isAuthenticated = computed(() => this.currentToken() !== null);
  readonly sessionEpoch = computed(() => this.epoch());
  readonly isStaff = computed(() => {
    const role = this.currentUser()?.role;
    return role === 'STAFF' || role === 'ADMIN';
  });
  readonly isAdmin = computed(() => this.currentUser()?.role === 'ADMIN');

  private readonly router = inject(Router);

  constructor(
    private readonly http: HttpClient,
    private readonly feedback: FeedbackService,
    private readonly stream: NotificationStreamService,
  ) {
    // Restored session (tab refresh): reopen the live notification channel.
    this.stream.sync(this.currentToken());
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (event.key === STORAGE_KEY && event.newValue === null) {
          // Another tab signed out: mirror it here without a reload.
          this.clearLocal('La sesión se cerró en otra pestaña.');
        }
      });
    }
  }

  /** Credentials saved by "Recuérdame", to prefill the login form. */
  rememberedCredentials(): { identifier: string; password: string } | null {
    if (typeof window === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(REMEMBERED_KEY);
    if (!raw) {
      return null;
    }
    try {
      const saved = JSON.parse(raw) as RememberedCredentials;
      return { identifier: saved.identifier, password: deobfuscate(saved.secret) };
    } catch {
      localStorage.removeItem(REMEMBERED_KEY);
      return null;
    }
  }

  /** Creates a new account and opens a short-lived session. */
  register(username: string, email: string, password: string, inviteCode?: string) {
    return this.http
      .post<AuthResponse>('/api/auth/register', { username, email, password, inviteCode })
      .pipe(tap((response) => this.store(response)));
  }

  /**
   * Exchanges credentials for a session. The session is always short-lived;
   * `remember` only decides whether the credentials prefill the next login.
   */
  login(identifier: string, password: string, remember = true, totp?: string) {
    return this.http
      .post<AuthResponse>('/api/auth/login', { identifier, password, totp })
      .pipe(tap((response) => {
        if (response.totpRequired) {
          return; // The second step decides; nothing is stored yet.
        }
        this.store(response);
        if (remember) {
          const saved: RememberedCredentials = {
            identifier,
            secret: obfuscate(password),
            savedAt: Date.now(),
          };
          localStorage.setItem(REMEMBERED_KEY, JSON.stringify(saved));
        } else {
          localStorage.removeItem(REMEMBERED_KEY);
        }
      }));
  }

  /**
   * Second step of the login with TOTP: exchanges the challenge plus the
   * six-digit code for the session.
   */
  verifyLogin(challengeToken: string, code: string) {
    return this.http
      .post<AuthResponse>('/api/auth/login/verify', { challengeToken, code })
      .pipe(tap((response) => {
        if (response.token) {
          this.store(response);
        }
      }));
  }

  /**
   * Signs out and wipes every private trace of the session in this browser:
   * tokens, remembered credentials of anonymous sessions, private caches and
   * the notification state. Public content caches survive on purpose.
   */
  logout(): void {
    const hadSession = this.currentToken() !== null;
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(REMEMBERED_KEY);
    this.currentUser.set(null);
    this.currentToken.set(null);
    this.stream.close();
    if (hadSession) {
      this.epoch.update((value) => value + 1);
    }
  }

  /**
   * The API rejected the session (401): drop everything and offer login.
   * Called by the HTTP interceptor, so it must stay cheap and idempotent.
   * Remembered credentials survive: this is exactly when they are useful.
   */
  sessionExpired(): void {
    if (!this.currentToken()) {
      return;
    }
    const wasHere = window.location.pathname;
    this.clearLocal('Tu sesión ha expirado. Vuelve a iniciar sesión para continuar.', true);
    if (wasHere !== '/login' && wasHere !== '/register') {
      const returnUrl = wasHere + window.location.search;
      void this.router.navigate(['/login'], { queryParams: { returnUrl } });
    }
  }

  /**
   * Checks the local session against the backend. Used on boot and when the
   * tab regains focus: a revoked or deleted session disappears silently.
   */
  verifySession() {
    if (!this.currentToken()) {
      return;
    }
    this.http.get<SelfUser>('/api/auth/me').subscribe({
      next: (user) => this.updateUser(user),
      error: (error: { status?: number }) => {
        // A revoked session disappears quietly; network hiccups are ignored.
        if (error.status === 401) {
          this.sessionExpired();
        }
      },
    });
  }

  /** Replaces the cached user representation (e.g. after a profile edit). */
  updateUser(user: SelfUser): void {
    const session = this.restore();
    if (session) {
      this.writeSession({ ...session, user });
    }
    this.currentUser.set(user);
  }

  private clearLocal(notice: string | null, withLoginAction = false): void {
    const hadSession = this.currentToken() !== null;
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    this.currentUser.set(null);
    this.currentToken.set(null);
    this.stream.close();
    if (hadSession) {
      this.epoch.update((value) => value + 1);
    }
    if (notice && hadSession) {
      this.feedback.warning(notice, withLoginAction ? {
        actions: [{ label: 'Iniciar sesión', run: () => this.goToLogin() }],
      } : {});
    }
  }

  private goToLogin(): void {
    const returnUrl = window.location.pathname + window.location.search;
    void this.router.navigate(['/login'], { queryParams: { returnUrl } });
  }

  /** Every session lives in sessionStorage: closing the tab signs out. */
  private store(response: AuthResponse): void {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
      token: response.token,
      user: response.user,
    }));
    this.currentUser.set(response.user);
    this.currentToken.set(response.token);
    this.epoch.update((value) => value + 1);
    this.stream.sync(response.token);
  }

  private writeSession(session: StoredSession): void {
    if (sessionStorage.getItem(STORAGE_KEY) !== null) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  }

  private restore(): StoredSession | null {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as StoredSession;
      } catch {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    }
    return null;
  }
}
