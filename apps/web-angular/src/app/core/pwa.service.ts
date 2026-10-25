import { Injectable, signal } from '@angular/core';
import { workerScriptUrl } from './trusted-types';

/**
 * The subset of the install event supported by Chromium based browsers.
 * Keeping the type local avoids a dependency on a browser-specific package.
 */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * Small browser integration layer for Serenity's progressive web app.
 *
 * The service worker is deliberately registered here rather than through an
 * Angular-specific package: the forum has one static worker with a public-only
 * cache policy, so pulling a second runtime into the bundle would add weight
 * without adding guarantees. All browser APIs are feature-detected so the
 * application still renders in tests, older browsers and non-secure previews.
 */
@Injectable({ providedIn: 'root' })
export class PwaService {
  /** Whether the browser currently has a network route. */
  readonly online = signal(this.readOnlineState());

  /** True when the browser has offered the app installation prompt. */
  readonly installable = signal(false);

  /** True after an updated service worker has finished installing. */
  readonly updateAvailable = signal(false);

  /** True when the app is already running in an installed display mode. */
  readonly installed = signal(this.readInstalledState());

  private installPrompt: InstallPromptEvent | null = null;
  private registration: ServiceWorkerRegistration | null = null;

  constructor() {
    if (typeof window === 'undefined') {
      return;
    }
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    window.addEventListener('beforeinstallprompt', this.handleInstallPrompt as EventListener);
    window.addEventListener('appinstalled', this.handleInstalled);
    this.registerWorker();
  }

  /** Opens the browser's native installation prompt, if it is still available. */
  async install(): Promise<void> {
    const prompt = this.installPrompt;
    if (!prompt) {
      return;
    }
    this.installPrompt = null;
    this.installable.set(false);
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === 'accepted') {
      this.installed.set(true);
    }
  }

  /** Activates the waiting worker and reloads once the new shell controls the page. */
  refresh(): void {
    const waiting = this.registration?.waiting;
    if (!waiting || typeof navigator === 'undefined' || !navigator.serviceWorker) {
      window.location.reload();
      return;
    }
    const reload = (): void => window.location.reload();
    navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }

  /** Releases browser listeners; useful for isolated component tests. */
  destroy(): void {
    if (typeof window === 'undefined') {
      return;
    }
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    window.removeEventListener('beforeinstallprompt', this.handleInstallPrompt as EventListener);
    window.removeEventListener('appinstalled', this.handleInstalled);
  }

  private readonly handleOnline = (): void => this.online.set(true);
  private readonly handleOffline = (): void => this.online.set(false);
  private readonly handleInstalled = (): void => {
    this.installPrompt = null;
    this.installable.set(false);
    this.installed.set(true);
  };

  private readonly handleInstallPrompt = (event: Event): void => {
    event.preventDefault();
    this.installPrompt = event as InstallPromptEvent;
    this.installable.set(true);
  };

  private async registerWorker(): Promise<void> {
    if (!this.canUseWorker()) {
      return;
    }
    try {
      // La URL va firmada por la política de Trusted Types de la SPA (S-50).
      this.registration = await navigator.serviceWorker.register(workerScriptUrl('/sw.js'), { updateViaCache: 'none' });
      this.watchWorker(this.registration);
      navigator.serviceWorker.addEventListener('message', this.handleWorkerMessage);
    } catch {
      // Offline reading is an enhancement. A browser that rejects service
      // workers must keep the normal online SPA fully usable.
    }
  }

  private readonly handleWorkerMessage = (event: MessageEvent): void => {
    if (event.data?.type === 'SERENITY_UPDATE_READY') {
      this.updateAvailable.set(true);
    }
  };

  private watchWorker(registration: ServiceWorkerRegistration): void {
    if (registration.waiting && navigator.serviceWorker.controller) {
      this.updateAvailable.set(true);
    }
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) {
        return;
      }
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          this.updateAvailable.set(true);
        }
      });
    });
  }

  private canUseWorker(): boolean {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return false;
    }
    // Do not let `ng serve` cache a development bundle. Production deployments
    // and HTTPS previews have no port; localhost is allowed by the platform
    // but its port 4200 is intentionally skipped here.
    if (typeof location !== 'undefined' && location.port === '4200') {
      return false;
    }
    return typeof window !== 'undefined' && (window.isSecureContext || location.hostname === 'localhost'
      || location.hostname === '127.0.0.1');
  }

  private readOnlineState(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine;
  }

  private readInstalledState(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(display-mode: standalone)').matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  }
}
