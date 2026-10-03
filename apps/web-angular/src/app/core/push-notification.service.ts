import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { AuthStore } from './auth-store';
import { ForumApi } from './forum-api.service';
import { PushConfig, PushSubscriptionRequest } from './models/api.models';

/**
 * Coordinates the browser Push API with Serenity's authenticated endpoint.
 *
 * <p>No permission prompt is shown at application startup. Settings calls
 * {@link enable} from an explicit button, which is both better UX and the
 * browser's intended permission model.</p>
 */
@Injectable({ providedIn: 'root' })
export class PushNotificationService {
  private readonly api = inject(ForumApi);
  private readonly auth = inject(AuthStore, { optional: true });
  private workerMessageListening = false;

  constructor() {
    // Keep rotation recovery alive for every open tab, not only while Settings
    // happens to be mounted. AuthStore gates the actual account write below.
    this.listenForWorkerChanges();
  }

  readonly supported = signal(this.detectSupport());
  readonly configured = signal(false);
  readonly subscribed = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly available = computed(() => this.supported() && this.configured());

  /** Reads server capability when the member opens the settings screen. */
  initialize(): void {
    if (!this.supported()) {
      return;
    }
    this.listenForWorkerChanges();
    // Do not memoize this: the root service survives logout/login and the next
    // member must never inherit the previous account's subscription state.
    this.refresh();
  }

  /** Refreshes the account-specific capability without opening a permission prompt. */
  refresh(): void {
    if (!this.supported()) {
      return;
    }
    this.api.pushConfig().subscribe({
      next: (config) => void this.reconcileCurrentDevice(config),
      error: () => this.error.set('No se pudo consultar el estado de las notificaciones push.'),
    });
  }

  /**
   * The account response counts devices, while the switch represents this
   * browser. Ask the API about the exact endpoint so another device or account
   * can never make this control look enabled by accident.
   */
  private async reconcileCurrentDevice(config: PushConfig): Promise<void> {
    this.applyConfig(config);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        this.subscribed.set(false);
        return;
      }
      const status = await firstValueFrom(this.api.pushSubscriptionStatus(subscription.endpoint));
      this.subscribed.set(status.subscribed);
    } catch {
      // A transient status failure must not make the UI claim that this device
      // is registered. Activation remains idempotent and can repair it.
      this.subscribed.set(false);
    }
  }

  /** Installs the one worker listener owned by this root service. */
  private listenForWorkerChanges(): void {
    if (this.workerMessageListening || typeof navigator === 'undefined' || !navigator.serviceWorker) {
      return;
    }
    this.workerMessageListening = true;
    navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
      if (event.data?.type !== 'PUSH_SUBSCRIPTION_CHANGED' || !event.data.subscription
          || !this.auth?.isAuthenticated()) {
        return;
      }
      void this.saveRotatedSubscription(event.data.subscription as PushSubscriptionRequest);
    });
  }

  /** Persists a worker-rotated endpoint without opening a permission prompt. */
  private async saveRotatedSubscription(subscription: PushSubscriptionRequest): Promise<void> {
    try {
      const result = await firstValueFrom(this.api.subscribePush(subscription));
      this.applyConfig(result);
    } catch {
      this.error.set('No se pudo actualizar la suscripción de notificaciones en este dispositivo.');
    }
  }

  /** Requests permission and registers the current browser endpoint. */
  async enable(): Promise<void> {
    if (this.loading() || !this.supported()) {
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      const config = await firstValueFrom(this.api.pushConfig());
      this.applyConfig(config);
      // The API reports whether any device is subscribed. The switch represents
      // this browser, so never leave it on if permission is denied before we
      // can inspect or register the local endpoint.
      this.subscribed.set(false);
      if (!config.enabled || !config.publicKey) {
        throw new Error('push-not-configured');
      }
      if (typeof Notification === 'undefined') {
        throw new Error('notifications-unavailable');
      }
      const permission = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      if (permission !== 'granted') {
        this.error.set(permission === 'denied'
          ? 'El navegador ha bloqueado las notificaciones. Permítelas en los ajustes del sitio para activarlas.'
          : 'No se concedió permiso para mostrar notificaciones.');
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: this.decodeBase64Url(config.publicKey) as BufferSource,
        });
      }
      const request = this.toRequest(subscription);
      const result = await firstValueFrom(this.api.subscribePush(request));
      this.applyConfig(result);
    } catch {
      this.error.set('No se pudieron activar las notificaciones en este dispositivo. Inténtalo de nuevo.');
    } finally {
      this.loading.set(false);
    }
  }

  /** Removes the endpoint from the account and then from the browser. */
  async disable(): Promise<void> {
    if (this.loading() || !this.supported()) {
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await firstValueFrom(this.api.unsubscribePush(subscription.endpoint));
        await subscription.unsubscribe();
      }
      this.subscribed.set(false);
    } catch {
      this.error.set('No se pudieron desactivar las notificaciones en este dispositivo.');
    } finally {
      this.loading.set(false);
    }
  }

  private applyConfig(config: PushConfig): void {
    this.configured.set(config.enabled && !!config.publicKey);
    this.subscribed.set(config.subscribed);
  }

  private toRequest(subscription: globalThis.PushSubscription): PushSubscriptionRequest {
    const p256dh = subscription.getKey('p256dh');
    const auth = subscription.getKey('auth');
    if (!p256dh || !auth) {
      throw new Error('push-keys-unavailable');
    }
    return {
      endpoint: subscription.endpoint,
      keys: {
        p256dh: this.toBase64Url(p256dh),
        auth: this.toBase64Url(auth),
      },
    };
  }

  private detectSupport(): boolean {
    return typeof navigator !== 'undefined'
      && 'serviceWorker' in navigator
      && typeof window !== 'undefined'
      && 'PushManager' in window
      && typeof Notification !== 'undefined';
  }

  private decodeBase64Url(value: string): Uint8Array {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
    const binary = atob(normalized);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  private toBase64Url(value: ArrayBuffer): string {
    const bytes = new Uint8Array(value);
    let binary = '';
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
}
