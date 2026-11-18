import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { NotificationStreamService } from './notification-stream.service';
import { Router } from '@angular/router';
import { tap } from 'rxjs';

import { AuthResponse, PasskeyCredentialJson, PasswordAdvice, SelfUser, WebAuthnOptionsJson } from './models/api.models';
import { FeedbackService } from './feedback.service';
import { I18nService, isLang } from './i18n/i18n.service';
import { safeReturnUrl } from './return-url';

const STORAGE_KEY = 'serenity.session';
/** What a STAFF account holds when no list came with the session (pre-2.137.0 sessions). */
const STAFF_DEFAULT_PERMISSIONS: readonly string[] = [
  'moderation.reports', 'moderation.safety', 'moderation.bans', 'moderation.isolation',
  'moderation.posts', 'moderation.audit', 'moderation.warnings',
];
const REMEMBERED_KEY = 'serenity.remember';
/** Advice about the password in use, kept with the session until dismissed. */
const ADVICE_KEY = 'serenity.password-advice';

interface StoredSession {
  token: string;
  user: SelfUser;
}

/**
 * What "Recuérdame" keeps: the identifier ONLY, to prefill the login form of
 * the next visit. The password is NEVER persisted: anything stored in the
 * browser (localStorage included, obfuscated or not) is readable by any
 * in-page script, any XSS payload and DevTools, and a leaked account password
 * is the worst secret we can lose. Entries from older releases did carry the
 * obfuscated password (`secret`) and {@link rememberedId} rewrites them on
 * read so the legacy material is purged from the disk the first time it is
 * seen.
 */
interface RememberedIdentifier {
  identifier: string;
  savedAt: number;
}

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
/** True while `quietUntil` (ISO instant) lies in the future. */
export function pauseActive(quietUntil: string | null | undefined, now = Date.now()): boolean {
  if (!quietUntil) {
    return false;
  }
  const until = Date.parse(quietUntil);
  return !Number.isNaN(until) && until > now;
}

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly currentUser = signal<SelfUser | null>(this.restore()?.user ?? null);
  private readonly currentToken = signal<string | null>(this.restore()?.token ?? null);

  /** Increments on every login/logout/expiry or token replacement. */
  private readonly epoch = signal(0);
  /** A proven step-up replaces the token, but not the lifetime of the signed-in session. */
  private readonly boundary = signal(0);
  /** Invalidate older /me reads when a newer verification or user update wins. */
  private verification = 0;

  /**
   * The gentle campaign of ADR 0031: the sign-in said the password would be
   * refused today. Shown once per session until dismissed or until a new
   * session arrives without it (a password change clears it).
   */
  private readonly advice = signal<PasswordAdvice | null>(this.restoreAdvice());
  readonly passwordAdvice = computed(() => this.isAuthenticated() ? this.advice() : null);

  readonly user = computed(() => this.currentUser());
  readonly token = computed(() => this.currentToken());
  readonly isAuthenticated = computed(() => this.currentToken() !== null);
  readonly sessionEpoch = computed(() => this.epoch());
  /** Changes on a new or ended session, not on a verified step-up of that same session. */
  readonly sessionBoundary = computed(() => this.boundary());
  readonly isStaff = computed(() => {
    const role = this.currentUser()?.role;
    return role === 'STAFF' || role === 'ADMIN';
  });
  readonly isAdmin = computed(() => this.currentUser()?.role === 'ADMIN');
  /**
   * Effective keys of the permission catalogue (S-27). Administrators
   * hold everything; a session restored from before 2.137.0 has no list and
   * falls back on the role until `/api/auth/me` refreshes it.
   */
  readonly permissions = computed<readonly string[]>(() => {
    const user = this.currentUser();
    if (!user) {
      return [];
    }
    if (user.permissions) {
      return user.permissions;
    }
    return user.role === 'STAFF' ? STAFF_DEFAULT_PERMISSIONS : [];
  });
  /**
   * Whether the console may offer what `key` guards. The API decides for
   * real; this only avoids showing doors that would answer 403 (B-72).
   */
  can(key: string): boolean {
    return this.isAdmin() || this.permissions().includes(key);
  }
  /**
   * Whether the member may act on content of others —edit or withdraw
   * messages, tag, close, move or pin threads, mark solutions— which the API
   * decides by the `moderation.posts` key, not by the role (B-74).
   */
  readonly canModerateContent = computed(() => this.can('moderation.posts'));
  /** Anyone holding a `moderation.*` key may open the moderation console. */
  readonly canModerate = computed(() => this.isAdmin()
    || this.permissions().some((key) => key.startsWith('moderation.')));
  /**
   * Whether the member is in a wellbeing pause: the shell hides counters and
   * badges and the server holds live pushes. Re-evaluated whenever the user
   * representation is refreshed (boot, focus, settings), not by a clock.
   */
  readonly isPaused = computed(() => pauseActive(this.currentUser()?.quietUntil));

  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly feedback = inject(FeedbackService);
  private readonly stream = inject(NotificationStreamService);
  private readonly i18n = inject(I18nService);

  constructor() {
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

  /**
   * The saved identifier, for the login prefill. Malformed entries are
   * dropped; legacy entries with an obfuscated password are rewritten on the
   * spot (identifier only) so no password material survives in the store.
   */
  rememberedId(): { identifier: string } | null {
    if (typeof window === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(REMEMBERED_KEY);
    if (!raw) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as { identifier?: unknown; secret?: unknown; savedAt?: unknown };
      if (typeof parsed.identifier !== 'string' || parsed.identifier.length === 0) {
        throw new Error('entrada de recuerdo malformada');
      }
      if ('secret' in parsed) {
        // Legacy format: purge the stored password silently and keep only the id.
        const cleaned: RememberedIdentifier = {
          identifier: parsed.identifier,
          savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
        };
        localStorage.setItem(REMEMBERED_KEY, JSON.stringify(cleaned));
      }
      return { identifier: parsed.identifier };
    } catch {
      localStorage.removeItem(REMEMBERED_KEY);
      return null;
    }
  }

  /**
   * Creates a new account and opens a short-lived session. `ageConfirmed` is
   * the person's own declaration of the community minimum age (ADR 0019): the
   * API refuses the registration without it, so it is never sent implicitly.
   */
  register(username: string, email: string, password: string, inviteCode: string | undefined, ageConfirmed: boolean) {
    return this.http
      .post<AuthResponse>('/api/auth/register', { username, email, password, inviteCode, ageConfirmed })
      .pipe(tap((response) => {
        if (!response.emailVerificationPending) {
          this.store(response);
        }
      }));
  }

  /** "I forgot my password" (ADR 0036): always accepted; the mailbox, if any, gets the link. */
  requestPasswordReset(identifier: string) {
    return this.http.post<void>('/api/auth/password-reset', { identifier });
  }

  /** The link in the recovery mail: new password, every device signed out, no session opened. */
  confirmPasswordReset(token: string, password: string) {
    return this.http.post<void>('/api/auth/password-reset/confirm', { token, password });
  }

  /**
   * The link in the verification mail (ADR 0035): confirms the address and
   * opens the first session in one step.
   */
  verifyEmail(token: string) {
    return this.http
      .post<AuthResponse>('/api/auth/verify-email', { token })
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
          const saved: RememberedIdentifier = { identifier, savedAt: Date.now() };
          localStorage.setItem(REMEMBERED_KEY, JSON.stringify(saved));
        } else {
          localStorage.removeItem(REMEMBERED_KEY);
        }
      }));
  }

  /** Hides the password advice for the rest of this session. */
  dismissPasswordAdvice(): void {
    this.advice.set(null);
    sessionStorage.removeItem(ADVICE_KEY);
  }

  /**
   * Adopts a freshly issued session (password change): the previous tokens
   * all die at the backend, but this tab receives a replacement so the
   * member stays signed in. NOT used for remembered identifiers.
   */
  applyResponse(response: AuthResponse): void {
    if (response.token) {
      this.store(response);
    }
  }

  /**
   * Step-up changes only the token of the session that requested proof. Keep
   * the session boundary, but still advance the token epoch so old 401s,
   * verifications and concurrent proofs cannot act on the renewed token.
   */
  renewStepUp(response: AuthResponse, expected: { epoch: number; token: string; userId: number }): boolean {
    if (!response.token || response.user?.id !== expected.userId || this.currentUser()?.id !== expected.userId
        || this.currentToken() !== expected.token || this.epoch() !== expected.epoch) {
      return false;
    }
    this.store(response, true);
    return true;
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

  /** WebAuthn request options for answering the challenge with a passkey (ADR 0043). */
  passkeyOptions(challengeToken: string) {
    return this.http.post<WebAuthnOptionsJson>('/api/auth/login/passkey/options', { challengeToken });
  }

  /** Second step of the login with a passkey: the assertion the browser produced. */
  verifyPasskey(challengeToken: string, credential: PasskeyCredentialJson) {
    return this.http
      .post<AuthResponse>('/api/auth/login/passkey', { challengeToken, credential })
      .pipe(tap((response) => {
        if (response.token) {
          this.store(response);
        }
      }));
  }

  /**
   * Signs out and wipes every private trace of the session in this browser:
   * tokens, the remembered identifier, private caches and
   * the notification state. Public content caches survive on purpose.
   */
  logout(): void {
    const hadSession = this.currentToken() !== null;
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(REMEMBERED_KEY);
    this.dismissPasswordAdvice();
    this.currentUser.set(null);
    this.currentToken.set(null);
    this.stream.close();
    if (hadSession) {
      this.boundary.update((value) => value + 1);
      this.epoch.update((value) => value + 1);
    }
  }

  /**
   * The API rejected the session (401): drop everything and offer login.
   * Called by the HTTP interceptor, so it must stay cheap and idempotent.
   * The remembered identifier survives: this is exactly when it is useful.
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
   * A visitor attempted a member-only action: go straight to login without a
   * notice or a write, preserving the page (including its query and fragment).
   */
  redirectGuestToLogin(): void {
    if (this.currentToken()) {
      return;
    }
    const current = this.router.url || window.location.pathname + window.location.search + window.location.hash;
    const path = current.split(/[?#]/, 1)[0];
    if (path === '/login' || path === '/register') {
      return;
    }
    const returnUrl = safeReturnUrl(current);
    void this.router.navigate(['/login'], returnUrl ? { queryParams: { returnUrl } } : {});
  }

  /**
   * Checks the local session against the backend. Used on boot and when the
   * tab regains focus: a revoked or deleted session disappears silently.
   */
  verifySession(): void {
    const token = this.currentToken();
    if (!token) { return; }
    const scope = this.epoch();
    const verification = ++this.verification;
    const current = () => token === this.currentToken() && scope === this.epoch()
      && verification === this.verification;
    this.http.get<SelfUser>('/api/auth/me').subscribe({
      next: (user) => { if (current()) { this.updateUser(user); } },
      error: (error: { status?: number }) => {
        // The interceptor leaves this endpoint to its versioned owner: a 401
        // from an earlier account or verification must not close today's session.
        if (current() && error.status === 401) { this.sessionExpired(); }
      },
    });
  }

  /** Records the new end of the wellbeing pause (or its end) on the cached user. */
  setQuietUntil(quietUntil: string | null): void {
    const user = this.currentUser();
    if (user) {
      this.updateUser({ ...user, quietUntil });
    }
  }

  /** Replaces the current account's representation, never one for another account or after logout. */
  updateUser(user: SelfUser): void {
    const current = this.currentUser();
    if (!this.currentToken() || !current || typeof user.id !== 'number' || current.id !== user.id) { return; }
    this.verification++;
    const session = this.restore();
    if (session) {
      this.writeSession({ ...session, user });
    }
    this.currentUser.set(user);
    this.applyLanguage(user);
  }

  /** Records the language just saved in the account on the cached user. */
  setLang(lang: string): void {
    const user = this.currentUser();
    if (user) {
      this.updateUser({ ...user, lang });
    }
  }

  /**
   * The language saved in the account wins over the one this browser had:
   * the choice travels with the member (ADR 0027). Accounts without one keep
   * whatever the browser decided.
   */
  private applyLanguage(user: SelfUser): void {
    if (isLang(user.lang)) {
      this.i18n.set(user.lang);
    }
  }

  private clearLocal(notice: string | null, withLoginAction = false): void {
    const hadSession = this.currentToken() !== null;
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    this.currentUser.set(null);
    this.currentToken.set(null);
    this.stream.close();
    if (hadSession) {
      this.boundary.update((value) => value + 1);
      this.epoch.update((value) => value + 1);
    }
    if (notice && hadSession) {
      this.feedback.warning(notice, withLoginAction ? {
        actions: [{ label: this.i18n.t('Iniciar sesión'), run: () => this.goToLogin() }],
      } : {});
    }
  }

  private goToLogin(): void {
    const returnUrl = window.location.pathname + window.location.search;
    void this.router.navigate(['/login'], { queryParams: { returnUrl } });
  }

  /** Every session lives in sessionStorage: closing the tab signs out. */
  private store(response: AuthResponse, sameSession = false): void {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
      token: response.token,
      user: response.user,
    }));
    this.currentUser.set(response.user);
    this.currentToken.set(response.token);
    if (response.passwordAdvice) {
      this.advice.set(response.passwordAdvice);
      sessionStorage.setItem(ADVICE_KEY, response.passwordAdvice);
    } else {
      this.dismissPasswordAdvice();
    }
    if (!sameSession) { this.boundary.update((value) => value + 1); }
    this.epoch.update((value) => value + 1);
    this.stream.sync(response.token);
    if (response.user) {
      this.applyLanguage(response.user);
    }
  }

  private writeSession(session: StoredSession): void {
    if (sessionStorage.getItem(STORAGE_KEY) !== null) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  }

  private restoreAdvice(): PasswordAdvice | null {
    const raw = sessionStorage.getItem(ADVICE_KEY);
    return raw === 'common' || raw === 'identity' ? raw : null;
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
