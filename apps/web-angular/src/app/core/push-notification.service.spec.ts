import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AuthStore } from './auth-store';
import { ForumApi } from './forum-api.service';
import { PushNotificationService } from './push-notification.service';
import { PushConfig } from './models/api.models';

const CONFIG: PushConfig = {
  enabled: true,
  publicKey: 'BElong-public-key-for-the-test',
  subscribed: false,
};

describe('PushNotificationService', () => {
  let api: {
    pushConfig: jest.Mock;
    subscribePush: jest.Mock;
    pushSubscriptionStatus: jest.Mock;
    unsubscribePush: jest.Mock;
  };
  let pushManager: {
    getSubscription: jest.Mock;
    subscribe: jest.Mock;
  };
  let subscription: {
    endpoint: string;
    getKey: jest.Mock;
    unsubscribe: jest.Mock;
  };
  let oldServiceWorker: PropertyDescriptor | undefined;
  let oldPushManager: PropertyDescriptor | undefined;
  let oldNotification: PropertyDescriptor | undefined;

  beforeEach(() => {
    api = {
      pushConfig: jest.fn().mockReturnValue(of(CONFIG)),
      subscribePush: jest.fn().mockReturnValue(of({ ...CONFIG, subscribed: true })),
      pushSubscriptionStatus: jest.fn().mockReturnValue(of({ subscribed: true })),
      unsubscribePush: jest.fn().mockReturnValue(of(void 0)),
    };
    subscription = {
      endpoint: 'https://push.example.test/subscription',
      getKey: jest.fn((name: string) => name === 'p256dh'
        ? new Uint8Array(65).buffer
        : new Uint8Array(16).buffer),
      unsubscribe: jest.fn().mockResolvedValue(true),
    };
    pushManager = {
      getSubscription: jest.fn().mockResolvedValue(null),
      subscribe: jest.fn().mockResolvedValue(subscription),
    };
    oldServiceWorker = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    oldPushManager = Object.getOwnPropertyDescriptor(window, 'PushManager');
    oldNotification = Object.getOwnPropertyDescriptor(globalThis, 'Notification');
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager }), addEventListener: jest.fn() },
    });
    Object.defineProperty(window, 'PushManager', { configurable: true, value: class PushManager {} });
    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: { permission: 'default', requestPermission: jest.fn().mockResolvedValue('granted') },
    });

    TestBed.configureTestingModule({
      providers: [
        PushNotificationService,
        { provide: AuthStore, useValue: { isAuthenticated: () => true } },
        { provide: ForumApi, useValue: api },
      ],
    });
  });

  afterEach(() => {
    if (oldServiceWorker) {
      Object.defineProperty(navigator, 'serviceWorker', oldServiceWorker);
    } else {
      delete (navigator as Navigator & { serviceWorker?: ServiceWorkerContainer }).serviceWorker;
    }
    if (oldPushManager) {
      Object.defineProperty(window, 'PushManager', oldPushManager);
    } else {
      delete (window as Window & { PushManager?: unknown }).PushManager;
    }
    if (oldNotification) {
      Object.defineProperty(globalThis, 'Notification', oldNotification);
    } else {
      delete (globalThis as typeof globalThis & { Notification?: unknown }).Notification;
    }
    TestBed.resetTestingModule();
  });

  it('no pide permiso al inicializar y solo consulta la capacidad del servidor', () => {
    const service = TestBed.inject(PushNotificationService);
    service.initialize();

    expect(service.supported()).toBe(true);
    expect(service.subscribed()).toBe(false);
    expect((globalThis.Notification as unknown as { requestPermission: jest.Mock }).requestPermission)
      .not.toHaveBeenCalled();
    expect(api.pushConfig).toHaveBeenCalledTimes(1);
  });

  it('no hereda el estado de otro dispositivo si el permiso se rechaza', async () => {
    api.pushConfig.mockReturnValue(of({ ...CONFIG, subscribed: true }));
    (globalThis.Notification as unknown as { requestPermission: jest.Mock }).requestPermission
      .mockResolvedValue('denied');
    const service = TestBed.inject(PushNotificationService);

    await service.enable();

    expect(service.subscribed()).toBe(false);
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it('consulta el estado del endpoint exacto y no confunde otro dispositivo', async () => {
    pushManager.getSubscription.mockResolvedValue(subscription);
    api.pushSubscriptionStatus.mockReturnValue(of({ subscribed: false }));
    const service = TestBed.inject(PushNotificationService);

    service.initialize();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.pushSubscriptionStatus).toHaveBeenCalledWith(subscription.endpoint);
    expect(service.subscribed()).toBe(false);
  });

  it('convierte las claves del navegador y registra el endpoint al activar', async () => {
    const service = TestBed.inject(PushNotificationService);

    await service.enable();

    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(api.subscribePush).toHaveBeenCalledWith({
      endpoint: subscription.endpoint,
      keys: {
        p256dh: expect.any(String),
        auth: expect.any(String),
      },
    });
    expect(service.subscribed()).toBe(true);
  });

  it('revoca primero el endpoint en el servidor y después en el navegador', async () => {
    pushManager.getSubscription.mockResolvedValue(subscription);
    const service = TestBed.inject(PushNotificationService);
    service.subscribed.set(true);

    await service.disable();

    expect(api.unsubscribePush).toHaveBeenCalledWith(subscription.endpoint);
    expect(subscription.unsubscribe).toHaveBeenCalled();
    expect(service.subscribed()).toBe(false);
  });
});
