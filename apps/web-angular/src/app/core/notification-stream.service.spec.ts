import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';

import { NotificationStreamService } from './notification-stream.service';

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  static readonly CLOSED = 2;

  readyState = 1;
  onerror: (() => void) | null = null;
  closed = false;
  private readonly listeners = new Map<string, () => void>();

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(name: string, listener: () => void): void {
    this.listeners.set(name, listener);
  }

  close(): void {
    this.closed = true;
  }

  emit(name: string): void {
    const listener = this.listeners.get(name);
    if (listener) {
      listener();
    }
  }
}

describe('NotificationStreamService — canal en vivo con tickets de un solo uso', () => {
  let service: NotificationStreamService;
  let postCalls: string[];
  let postShouldFail: boolean;
  let queued: Array<Subject<{ ticket: string }>>;
  let queuedMode: boolean;

  beforeEach(() => {
    jest.useFakeTimers();
    FakeEventSource.instances = [];
    postCalls = [];
    queued = [];
    queuedMode = false;

    (globalThis as unknown as { EventSource: unknown }).EventSource = FakeEventSource;

    TestBed.configureTestingModule({
      providers: [
        {
          provide: HttpClient,
          useValue: {
            post: (url: string) => {
              postCalls.push(url);
              if (postShouldFail) {
                return throwError(() => new Error('sin red'));
              }
              if (queuedMode) {
                const gate = new Subject<{ ticket: string }>();
                queued.push(gate);
                return gate.asObservable();
              }
              return of({ ticket: 'a1'.repeat(32) });
            },
          },
        },
      ],
    });
    service = TestBed.inject(NotificationStreamService);
  });

  afterEach(() => {
    service.close();
    jest.useRealTimers();
  });

  it('sync(null) cierra y nunca pide ticket', () => {
    service.sync(null);
    service.sync('jwt-1');
    service.sync(null);
    expect(postCalls).toEqual(['/api/notifications/stream-ticket']);
    expect(FakeEventSource.instances[0].closed).toBe(true);
  });

  it('canjea la sesión por un ticket y solo él toca la URL del canal', () => {
    const fn = jest.fn();
    service.events.subscribe(fn);

    service.sync('jwt-1');

    expect(postCalls).toEqual(['/api/notifications/stream-ticket']);
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.instances[0].url)
        .toBe('/api/notifications/stream?ticket=' + 'a1'.repeat(32));

    FakeEventSource.instances[0].emit('notification');
    expect(fn).toHaveBeenCalledWith('notification');

    // mismo token: no se reabre nada
    service.sync('jwt-1');
    expect(postCalls).toHaveLength(1);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it('una caída del canal pide un ticket nuevo a los 5 s, y close cancela el reintento', () => {
    service.sync('jwt-2');
    expect(FakeEventSource.instances).toHaveLength(1);

    FakeEventSource.instances[0].readyState = FakeEventSource.CLOSED;
    FakeEventSource.instances[0].onerror?.();

    expect(postCalls).toHaveLength(1);
    jest.advanceTimersByTime(5000);
    expect(postCalls).toHaveLength(2); // ticket nuevo para la reconexión
    expect(FakeEventSource.instances).toHaveLength(2);

    FakeEventSource.instances[1].readyState = FakeEventSource.CLOSED;
    FakeEventSource.instances[1].onerror?.();
    service.close();
    jest.advanceTimersByTime(30_000);
    expect(postCalls).toHaveLength(2); // cerrado: no vuelve a intentarlo
  });

  it('si el canje del ticket falla, reintenta a los 5 s', () => {
    postShouldFail = true;
    service.sync('jwt-3');
    expect(FakeEventSource.instances).toHaveLength(0);

    postShouldFail = false;
    jest.advanceTimersByTime(5000);
    expect(postCalls).toHaveLength(2);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it('un canje tardío de una sesión ya reemplazada no revive el canal', () => {
    queuedMode = true;

    service.sync('jwt-4'); // canje aún sin responder
    service.sync('jwt-5'); // cierra la anterior y pide otro canje

    expect(queued).toHaveLength(2);

    // llega tarde la respuesta del intento abandonado: se descarta
    queued[0].next({ ticket: 'tarde'.repeat(12) });
    expect(FakeEventSource.instances).toHaveLength(0);

    // la del intento vigente sí abre el canal
    queued[1].next({ ticket: 'b2'.repeat(32) });
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.instances[0].url).toContain('ticket=' + 'b2'.repeat(32));
  });
});
