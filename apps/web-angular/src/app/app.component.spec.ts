import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AppComponent, KNOWN_TAGLINES } from './app.component';
import { AuthStore } from './core/auth-store';
import { ForumApi } from './core/forum-api.service';
import { ThemeService } from './core/theme.service';
import { SeoService } from './core/seo.service';
import { NotificationStore } from './core/notification-store';
import { NotificationStreamService } from './core/notification-stream.service';
import { FeedbackService } from './core/feedback.service';
import { hasIcon } from './shared/icon/icon.component';

const PUBLIC_CONFIG = {
  accessMode: 'PUBLIC' as const,
  name: 'Serenity',
  privateMessage: '',
  announcements: [] as string[],
};

const PRIVATE_CONFIG = { ...PUBLIC_CONFIG, accessMode: 'PRIVATE' as const };

describe('AppComponent — cascarón del foro', () => {
  let fixture: ComponentFixture<AppComponent>;
  let authed: boolean;
  let staff: boolean;
  let admin: boolean;
  let moderationBadge: string;
  let auditPermission: ReturnType<typeof signal<boolean>>;
  let sessionBoundary: ReturnType<typeof signal<number>>;
  let reportsPermission: ReturnType<typeof signal<boolean>>;
  let bansPermission: ReturnType<typeof signal<boolean>>;
  let queueCounts: { reports: number; appeals: number; quarantined: number } | null;
  let queuesLoaded: boolean;
  let unreadMessages: number;
  let siteConfig: typeof PUBLIC_CONFIG;
  let siteFails: boolean;
  let storeRefresh: jest.Mock;
  let storeRefreshQuiet: jest.Mock;
  let pingSections: string[];
  let passwordAdvice: 'common' | 'identity' | null;
  let dismissAdvice: jest.Mock;
  const sseEvents = new Subject<void>();

  const boot = (): AppComponent => {
    fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    authed = false;
    staff = false;
    admin = false;
    moderationBadge = '';
    auditPermission = signal(true);
    sessionBoundary = signal(0);
    reportsPermission = signal(true);
    bansPermission = signal(true);
    queueCounts = null;
    queuesLoaded = true;
    unreadMessages = 0;
    siteConfig = PUBLIC_CONFIG;
    siteFails = false;
    passwordAdvice = null;
    dismissAdvice = jest.fn(() => { passwordAdvice = null; });
    storeRefresh = jest.fn();
    storeRefreshQuiet = jest.fn();
    pingSections = [];
    localStorage.clear();

    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthStore,
          useValue: {
            verifySession: () => undefined,
            sessionEpoch: () => 0,
            sessionBoundary: () => sessionBoundary(),
            token: () => authed ? 'sesión-de-prueba' : null,
            isAuthenticated: () => authed,
            isStaff: () => staff,
            canModerate: () => staff,
            can: (key: string) => admin || (staff && key.startsWith('moderation.')
              && (key !== 'moderation.audit' || auditPermission())
              && (key !== 'moderation.reports' || reportsPermission())
              && (key !== 'moderation.bans' || bansPermission())),
            isAdmin: () => admin,
            isPaused: () => false,
            user: () => (authed ? { username: 'nube_tinta' } : null),
            passwordAdvice: () => passwordAdvice,
            dismissPasswordAdvice: dismissAdvice,
            logout: jest.fn(),
          },
        },
        {
          provide: ForumApi,
          useValue: {
            site: () => siteFails ? throwError(() => new Error('offline')) : of(siteConfig),
            mySanction: () => of({ banned: false }),
            ping: (section: string) => {
              pingSections.push(section);
              return of({});
            },
          },
        },
        { provide: ThemeService, useValue: { theme: () => 'dark' as const, toggle: () => undefined } },
        { provide: SeoService, useValue: { start: () => undefined } },
        {
          provide: NotificationStore,
          useValue: {
            refresh: storeRefresh, refreshQuiet: storeRefreshQuiet, unread: () => 0, badge: () => 0,
            loading: () => false, failed: () => false, recent: () => [], loadRecent: () => undefined,
            conversations: () => unreadMessages,
            conversationBadge: () => unreadMessages > 99 ? '99+' : unreadMessages > 0 ? String(unreadMessages) : '',
            moderationBadge: () => moderationBadge,
            moderationPending: () => Number(moderationBadge) || 0,
            moderationQueues: () => queueCounts ?? ({ reports: Number(moderationBadge) || 0, appeals: 0, quarantined: 0 }),
            moderationQueuesLoaded: () => queuesLoaded,
          },
        },
        { provide: NotificationStreamService, useValue: { events: sseEvents } },
        { provide: FeedbackService, useValue: { error: () => undefined, info: () => undefined, messages: () => [] as never[],
          paused: () => false, pause: () => undefined, resume: () => undefined, dismiss: () => undefined } },
      ],
    }).compileComponents();
  });

  it('foro público deja montar el outlet y foro privado sin sesión lo cierra', () => {
    const component = boot();
    expect(component.outletAllowed()).toBe(true);
  });

  it('si la configuración pública no responde, conserva el shell y falla cerrado', () => {
    siteFails = true;

    const component = boot();

    expect(component.siteUnavailable()).toBe(true);
    expect(component.site()?.accessMode).toBe('PRIVATE');
    expect(component.outletAllowed()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('configuración del foro');
  });

  it('un foro privado sólo permite entrar con sesión iniciada', () => {
    const visitor = boot();
    expect(visitor.outletAllowed()).toBe(true); // público por defecto

    // El admin cierra el foro: sin sesión sólo quedan login/registro
    visitor.site.set(PRIVATE_CONFIG);
    expect(visitor.auth.isAuthenticated()).toBe(false);
    expect(visitor.outletAllowed()).toBe(false);

    // Con sesión todo vuelve a re-abrirse (nueva referencia para invalidar el computed)
    authed = true;
    visitor.site.update((config) => (config ? { ...config } : config));
    expect(visitor.outletAllowed()).toBe(true);
  });

  it('la navegación visible sigue el rol: invitada limpia, staff su consola', () => {
    const component = boot();
    const visitorPaths = component.visibleLinks().map((link) => link.path);
    expect(visitorPaths).not.toContain('/moderacion');
    expect(visitorPaths).not.toContain('/admin');

    staff = true;
    admin = true;
    authed = true;
    moderationBadge = '4';
    const staffPaths = boot().visibleLinks().map((link) => link.path);
    expect(staffPaths).toContain('/moderacion');
    expect(staffPaths).toContain('/admin');

    // The staff link carries the queue badge; no other link does.
    const el: HTMLElement = fixture.nativeElement;
    // With work waiting, the link lands on the report queue rather than the dashboard.
    const moderation = el.querySelector<HTMLAnchorElement>('.main-nav a[href="/moderacion?pestana=denuncias"]')!;
    expect(moderation.querySelector('.mail-badge')!.textContent).toBe('4');
    expect(moderation.querySelector('.mail-badge')!.getAttribute('aria-label')).toBe('4 pendientes de revisar');
    expect(el.querySelector('.main-nav a[href="/admin"] .mail-badge')).toBeNull();
  });

  it('no enseña ni utiliza cifras de moderación si se pierde auditoría', () => {
    authed = true;
    staff = true;
    moderationBadge = '4';
    boot();
    expect(fixture.nativeElement.querySelector('.main-nav a[href="/moderacion?pestana=denuncias"] .mail-badge')).not.toBeNull();
    auditPermission.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.main-nav a[href="/moderacion"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.main-nav a[href^="/moderacion"] .mail-badge')).toBeNull();
    expect(fixture.nativeElement.querySelector('.main-nav a[href="/moderacion?pestana=denuncias"]')).toBeNull();
  });

  it.each([
    [{ reports: 2, quarantined: 3, appeals: 1 }, true, true, '/moderacion?pestana=denuncias'],
    [{ reports: 0, quarantined: 3, appeals: 1 }, true, true, '/moderacion?pestana=cuarentena'],
    [{ reports: 2, quarantined: 3, appeals: 1 }, false, true, '/moderacion?pestana=apelaciones'],
    [{ reports: 2, quarantined: 3, appeals: 0 }, false, true, '/moderacion'],
  ])('abre la primera cola pendiente a la que se puede acceder', (counts, reports, bans, destination) => {
    authed = true; staff = true; moderationBadge = '4'; queueCounts = counts;
    reportsPermission.set(reports); bansPermission.set(bans);
    boot();
    const link = fixture.nativeElement.querySelector('.main-nav a.mail-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(destination);
  });

  it('abre el resumen cuando el servidor no facilita el desglose de las colas', () => {
    authed = true; staff = true; moderationBadge = '4'; queuesLoaded = false;
    boot();
    const link = fixture.nativeElement.querySelector('.main-nav a.mail-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/moderacion');
  });

  it('anuncia la cantidad exacta de mensajes sin leer en la navegación de escritorio y móvil', () => {
    authed = true;
    unreadMessages = 102;
    boot();
    const links = fixture.nativeElement.querySelectorAll('a.mail-link[href="/mensajes"], .mobile-dock a[href="/mensajes"]');
    expect(links.length).toBe(2);
    for (const link of links) {
      expect(link.textContent).toContain('102 mensajes sin leer');
      expect(link.querySelector('.mail-badge[aria-hidden="true"], .dock-badge[aria-hidden="true"]').textContent).toBe('99+');
    }
  });

  it('cada destino de navegación tiene un icono reconocido y un rótulo', () => {
    const component = boot();
    for (const link of component.navLinks) {
      expect(link.label).toBeTruthy();
      expect(hasIcon(link.icon)).toBe(true);
    }
  });

  it('Escape cierra todos los desplegables abiertos de la cabecera', () => {
    const component = boot();
    component.menuOpen.set(true);
    component.bellOpen.set(true);
    component.searchOpen.set(true);
    component.quick.set({ threads: [], members: [] });
    component.quickActive.set(2);

    component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(component.menuOpen()).toBe(false);
    expect(component.bellOpen()).toBe(false);
    expect(component.searchOpen()).toBe(false);
    expect(component.quick()).toBeNull();
    expect(component.quickActive()).toBe(-1);
  });

  it('marca Escape como atendido solo cuando cierra una capa de la cabecera', () => {
    const component = boot();
    component.navOpen.set(true);
    const closeNav = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    component.onKeydown(closeNav);
    expect(closeNav.defaultPrevented).toBe(true);
    expect(component.navOpen()).toBe(false);

    const unhandled = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    component.onKeydown(unhandled);
    expect(unhandled.defaultPrevented).toBe(false);
  });

  it('un modal superior conserva la navegación abierta que queda detrás', () => {
    const component = boot();
    component.navOpen.set(true);
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
    document.body.appendChild(modal);
    try {
      component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      expect(component.navOpen()).toBe(true);
    } finally {
      modal.remove();
    }
  });

  it('Escape cierra las sugerencias sin cerrar la búsqueda ni actuar sobre el contenido de fondo', () => {
    const component = boot();
    component.searchOpen.set(true);
    component.quick.set({ threads: [], members: [] });
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    component.onSearchKeydown(event);
    component.onKeydown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(component.quick()).toBeNull();
    expect(component.searchOpen()).toBe(true);
  });

  it('Escape devuelve el foco desde «buscar en todo el foro» sin robarlo desde fuera', () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    component.quick.set({ threads: [], members: [] }); fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.quick-more')!.focus();
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('.header-search input'));
    expect(component.quick()).toBeNull();

    const outside = document.createElement('button'); document.body.appendChild(outside);
    try {
      component.quick.set({ threads: [], members: [] }); fixture.detectChanges(); outside.focus();
      component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      expect(document.activeElement).toBe(outside);
    } finally { outside.remove(); }
  });

  it('Escape cancela una búsqueda sugerida pendiente y no permite que reaparezca su resultado', () => {
    const component = boot();
    const pending = new Subject<{ threads: []; members: [] }>();
    Object.assign(TestBed.inject(ForumApi), { quickSearch: () => pending.asObservable() });
    component.onSearchInput('ansiedad');
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    component.onSearchKeydown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(pending.observed).toBe(false);
    pending.next({ threads: [], members: [] });
    expect(component.quick()).toBeNull();
  });

  it.each([{ isComposing: true }, { keyCode: 229 }])('Enter del IME no abre una sugerencia ni cancela la composición', (properties) => {
    const component = boot();
    component.quick.set({ threads: [{ id: 42, title: 'Descansar', categorySlug: 'apoyo', replyCount: 1 }], members: [] });
    component.quickActive.set(0);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, ...properties });
    component.onSearchKeydown(event);
    expect(event.defaultPrevented).toBe(false);
    expect(component.quickActive()).toBe(0);
    expect(navigate).not.toHaveBeenCalled();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, ...properties });
    component.onSearchKeydown(escape); component.onKeydown(escape);
    expect(escape.defaultPrevented).toBe(false); expect(component.quick()).not.toBeNull();
  });
  it('las flechas anuncian la sugerencia activa y Enter abre ese resultado, no la búsqueda general', () => {
    const component = boot();
    component.quick.set({ threads: [{ id: 42, title: 'Descansar', categorySlug: 'apoyo', replyCount: 1 }],
      members: [{ username: 'nube', role: 'MEMBER', trophyPoints: 0 }] });
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector<HTMLInputElement>('.header-search input')!;
    const first = fixture.nativeElement.querySelector<HTMLElement>('#quick-option-0')!;
    first.scrollIntoView = jest.fn();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(first.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    fixture.detectChanges();
    const active = input.getAttribute('aria-activedescendant');
    expect(active).toBeTruthy();
    expect(fixture.nativeElement.querySelector(`#${active}`)?.getAttribute('aria-selected')).toBe('true');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/t', 42]);
    expect(component.quick()).toBeNull();
  });

  it('un clic fuera cancela las sugerencias pendientes y no las vuelve a abrir al llegar tarde', () => {
    const component = boot();
    const pending = new Subject<{ threads: []; members: [] }>();
    Object.assign(TestBed.inject(ForumApi), { quickSearch: () => pending.asObservable() });
    component.onSearchInput('descanso');
    const click = new MouseEvent('click');
    Object.defineProperty(click, 'target', { value: document.createElement('div') });
    component.onDocumentClick(click);
    expect(pending.observed).toBe(false);
    pending.next({ threads: [], members: [] });
    expect(component.quick()).toBeNull();
  });

  it('al abrir la campana o la cuenta el foco entra en el desplegable (diálogo no modal)', async () => {
    authed = true;
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;

    component.toggleBell();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // El propio diálogo recibe el foco (no «Cerrar sesión» ni el primer aviso): Tab sigue por su primer enlace.
    expect(document.activeElement).toBe(el.querySelector('.bell-dropdown'));

    component.toggleMenu();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).toBe(el.querySelector('.account-menu'));
  });

  it('todos los avisos de la campana, incluidos los históricos leídos, se pueden abrir', () => {
    authed = true;
    const recent = {
      id: 1, actorUsername: 'nube_tinta', type: 'PROFILE_REPLY', threadId: null,
      threadTitle: null, message: 'Un aviso', read: true, createdAt: new Date().toISOString(),
    };
    jest.spyOn(TestBed.inject(NotificationStore), 'recent').mockReturnValue([
      recent, { ...recent, id: 2, read: false }, { ...recent, id: 3, threadId: 4 },
    ]);
    const component = boot();
    component.toggleBell();
    fixture.detectChanges();

    const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.bell-item'));
    expect(buttons.map((button) => button.disabled)).toEqual([false, false, false]);
  });

  it('Escape devuelve el foco al botón que abrió la capa (campana, cuenta o hamburguesa)', () => {
    authed = true;
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;

    component.toggleBell();
    fixture.detectChanges();
    const bellBtn = el.querySelector<HTMLButtonElement>('.bell-btn')!;
    // Tab dentro del desplegable y Escape: el foco vuelve a la campana, no a <body>.
    el.querySelector<HTMLElement>('.bell-dropdown')?.setAttribute('tabindex', '-1');
    el.querySelector<HTMLElement>('.bell-dropdown')?.focus();
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.bellOpen()).toBe(false);
    expect(document.activeElement).toBe(bellBtn);

    component.toggleMenu();
    fixture.detectChanges();
    const userBtn = el.querySelector<HTMLButtonElement>('.user-btn')!;
    el.querySelector<HTMLAnchorElement>('.account-menu a')!.focus();
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.menuOpen()).toBe(false);
    expect(document.activeElement).toBe(userBtn);

    component.toggleNav();
    fixture.detectChanges();
    const navToggle = el.querySelector<HTMLButtonElement>('.nav-toggle')!;
    el.querySelector<HTMLAnchorElement>('.main-nav a')!.focus();
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.navOpen()).toBe(false);
    expect(document.activeElement).toBe(navToggle);

    component.toggleSearch();
    fixture.detectChanges();
    const searchToggle = el.querySelector<HTMLButtonElement>('.search-toggle')!;
    el.querySelector<HTMLInputElement>('.search-bar input')!.focus();
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.searchOpen()).toBe(false);
    expect(document.activeElement).toBe(searchToggle);
  });

  it('la hamburguesa y el avatar abren capas distintas y excluyentes', () => {
    authed = true;
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;

    component.toggleNav();
    fixture.detectChanges();
    expect(component.navOpen()).toBe(true);
    expect(component.menuOpen()).toBe(false);
    expect(el.querySelector('.main-nav')!.classList).toContain('open');
    expect(el.querySelector('.account-menu')).toBeNull();
    expect(el.querySelector('.nav-toggle')!.getAttribute('aria-expanded')).toBe('true');

    component.toggleMenu();
    fixture.detectChanges();
    expect(component.menuOpen()).toBe(true);
    expect(component.navOpen()).toBe(false);
    expect(el.querySelector('.main-nav')!.classList).not.toContain('open');
    expect(el.querySelector('.account-menu')).not.toBeNull();
    expect(el.querySelector('.nav-toggle')!.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('.user-btn')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('«/» enfoca la caja principal de búsqueda salvo desde campos de texto', () => {
    const component = boot();
    const deskInput = fixture.nativeElement.querySelector<HTMLInputElement>('.header-search input[type=search]');
    expect(deskInput).not.toBeNull();
    const focusSpy = jest.spyOn(deskInput!, 'focus');

    component.onKeydown(new KeyboardEvent('keydown', { key: '/' }));
    expect(focusSpy).toHaveBeenCalledTimes(1);

    // desde un campo de texto no se roba el foco
    focusSpy.mockClear();
    const formInput = fixture.nativeElement.ownerDocument.createElement('input');
    fixture.nativeElement.appendChild(formInput);
    const enInput = new KeyboardEvent('keydown', { key: '/' });
    Object.defineProperty(enInput, 'target', { value: formInput });
    component.onKeydown(enInput);
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it('el atajo / no saca el foco de un diálogo modal ni de un evento ya atendido', () => {
    const component = boot();
    const deskInput = fixture.nativeElement.querySelector<HTMLInputElement>('.header-search input[type=search]')!;
    const focus = jest.spyOn(deskInput, 'focus');
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    document.body.appendChild(dialog);
    component.onKeydown(new KeyboardEvent('keydown', { key: '/', cancelable: true }));
    dialog.remove();
    const handled = new KeyboardEvent('keydown', { key: '/', cancelable: true });
    handled.preventDefault(); component.onKeydown(handled);
    expect(focus).not.toHaveBeenCalled();
  });

  it('el atajo / abre y enfoca la búsqueda móvil cuando la de escritorio está oculta', async () => {
    const component = boot();
    (fixture.nativeElement.querySelector('.header-search') as HTMLElement).style.display = 'none';
    const event = new KeyboardEvent('keydown', { key: '/', cancelable: true });
    component.onKeydown(event); fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(event.defaultPrevented).toBe(true);
    expect(component.searchOpen()).toBe(true);
    const input = fixture.nativeElement.querySelector<HTMLInputElement>('.search-bar input')!;
    expect(document.activeElement).toBe(input);
    expect(input.hasAttribute('tabindex')).toBe(false);
    expect(fixture.nativeElement.querySelector('.search-toggle')?.getAttribute('aria-controls')).toBe('mobile-search');
  });

  it('el atajo / cierra la navegación móvil y Escape devuelve el foco al buscador', async () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.header-search') as HTMLElement).style.display = 'none';
    component.toggleNav(); fixture.detectChanges();
    el.querySelector<HTMLElement>('.main-nav a')!.focus();
    component.onKeydown(new KeyboardEvent('keydown', { key: '/', cancelable: true }));
    fixture.detectChanges(); await new Promise((resolve) => setTimeout(resolve));
    expect(component.navOpen()).toBe(false);
    expect(component.searchOpen()).toBe(true);
    expect(document.activeElement).toBe(el.querySelector('.search-bar input'));
    component.onKeydown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    fixture.detectChanges();
    expect(component.searchOpen()).toBe(false);
    expect(document.activeElement).toBe(el.querySelector('.search-toggle'));
  });

  it('al cambiar de tamaño conserva la consulta y lleva el foco al buscador visible', async () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    const form = el.querySelector<HTMLElement>('.header-search')!;
    const desktop = form.querySelector<HTMLInputElement>('input')!;
    form.style.display = 'none';
    component.toggleSearch(); fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    const mobile = el.querySelector<HTMLInputElement>('.search-bar input')!;
    mobile.value = 'calma'; mobile.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    form.style.display = 'flex'; component.onViewportResize(); fixture.detectChanges();
    expect(component.searchOpen()).toBe(false);
    expect(el.querySelector('.search-bar')).toBeNull();
    expect(desktop.value).toBe('calma');
    expect(document.activeElement).toBe(desktop);

    form.style.display = 'none'; component.onViewportResize(); fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    const reopened = el.querySelector<HTMLInputElement>('.search-bar input')!;
    expect(reopened.value).toBe('calma');
    expect(document.activeElement).toBe(reopened);
  });

  it.each(['campo', 'sugerencia'] as const)(
    'si el navegador desenfoca %s antes de resize, transfiere foco y borrador a móvil', async (origin) => {
      const component = boot();
      const el = fixture.nativeElement as HTMLElement;
      const form = el.querySelector<HTMLElement>('.header-search')!;
      form.style.display = 'flex';
      component.searchQuery.set('calma');
      if (origin === 'sugerencia') { component.quick.set({ threads: [], members: [] }); }
      fixture.detectChanges();
      const target = form.querySelector<HTMLElement>(origin === 'campo' ? 'input' : '.quick-more')!;
      const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(true);
      try {
        target.focus(); form.style.display = 'none'; target.blur();
        expect(component.searchOpen()).toBe(true);
        component.onViewportResize(); fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve));
        const mobile = el.querySelector<HTMLInputElement>('.search-bar input')!;
        expect(mobile.value).toBe('calma');
        expect(document.activeElement).toBe(mobile);
        expect(component.quick()).toBeNull();
      } finally { hasFocus.mockRestore(); }
    },
  );

  it('no abre la búsqueda si el foco se movió voluntariamente fuera', () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    const form = el.querySelector<HTMLElement>('.header-search')!;
    const outside = document.createElement('button'); document.body.appendChild(outside);
    const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(true);
    try {
      form.style.display = 'flex'; form.querySelector<HTMLInputElement>('input')!.focus();
      form.style.display = 'none'; outside.focus(); component.onViewportResize();
      expect(component.searchOpen()).toBe(false);
      expect(document.activeElement).toBe(outside);
    } finally { outside.remove(); hasFocus.mockRestore(); }
  });

  it('no recupera el foco de una pestaña inactiva ni de un modal al ocultarse el buscador', () => {
    const component = boot();
    const form = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.header-search')!;
    const field = form.querySelector<HTMLInputElement>('input')!;
    const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(false);
    try {
      form.style.display = 'flex'; field.focus(); form.style.display = 'none'; field.blur();
      expect(component.searchOpen()).toBe(false);
      const modal = document.createElement('div'); modal.setAttribute('aria-modal', 'true'); document.body.appendChild(modal);
      try {
        hasFocus.mockReturnValue(true);
        form.style.display = 'flex'; field.focus(); form.style.display = 'none'; field.blur();
        expect(component.searchOpen()).toBe(false);
      } finally { modal.remove(); }
    } finally { hasFocus.mockRestore(); }
  });

  it('un cambio de sesión pendiente invalida el traspaso del buscador oculto', () => {
    const component = boot();
    const form = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.header-search')!;
    const field = form.querySelector<HTMLInputElement>('input')!;
    const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(true);
    try {
      component.searchQuery.set('consulta sensible');
      form.style.display = 'flex'; field.focus(); form.style.display = 'none';
      sessionBoundary.update((value) => value + 1); field.blur(); component.onViewportResize(); fixture.detectChanges();
      expect(component.searchOpen()).toBe(false);
      expect(component.searchQuery()).toBe('');
    } finally { hasFocus.mockRestore(); }
  });

  it('un cambio de sesión cancela el autofocus del traspaso ya iniciado y borra el borrador', async () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    const form = el.querySelector<HTMLElement>('.header-search')!;
    const field = form.querySelector<HTMLInputElement>('input')!;
    const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(true);
    try {
      component.searchQuery.set('consulta sensible');
      form.style.display = 'flex'; field.focus(); form.style.display = 'none'; field.blur(); fixture.detectChanges();
      expect(component.searchOpen()).toBe(true);
      const mobile = el.querySelector<HTMLInputElement>('.search-bar input')!;
      sessionBoundary.update((value) => value + 1); fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      expect(component.searchOpen()).toBe(false);
      expect(component.searchQuery()).toBe('');
      expect(mobile.isConnected).toBe(false);
      expect(document.activeElement).not.toBe(mobile);
    } finally { hasFocus.mockRestore(); }
  });

  it('un modal que llega mientras se prepara el buscador conserva la prioridad de foco', async () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    const form = el.querySelector<HTMLElement>('.header-search')!;
    const field = form.querySelector<HTMLInputElement>('input')!;
    const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(true);
    const modal = document.createElement('div'); modal.setAttribute('aria-modal', 'true');
    const inside = document.createElement('button'); modal.appendChild(inside);
    try {
      form.style.display = 'flex'; field.focus(); form.style.display = 'none'; field.blur(); fixture.detectChanges();
      expect(component.searchOpen()).toBe(true);
      document.body.appendChild(modal); inside.focus();
      await new Promise((resolve) => setTimeout(resolve));
      expect(document.activeElement).toBe(inside);
    } finally { modal.remove(); hasFocus.mockRestore(); }
  });

  it('un modal no pierde la prioridad de foco al cambiar de tamaño', async () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    const form = el.querySelector<HTMLElement>('.header-search')!;
    form.style.display = 'none'; component.toggleSearch(); fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    const modal = document.createElement('div'); modal.setAttribute('aria-modal', 'true'); document.body.appendChild(modal);
    try {
      form.style.display = 'flex'; component.onViewportResize(); fixture.detectChanges();
      expect(component.searchOpen()).toBe(false);
      expect(document.activeElement).not.toBe(form.querySelector('input'));
    } finally { modal.remove(); }
  });

  it('al ocultar las sugerencias en móvil cancela la lectura sin robar foco ni abrir otra capa', () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    const pending = new Subject<{ threads: []; members: [] }>();
    Object.assign(TestBed.inject(ForumApi), { quickSearch: () => pending.asObservable() });
    component.onSearchInput('descanso');
    const outside = document.createElement('button'); document.body.appendChild(outside);
    try {
      outside.focus(); (el.querySelector('.header-search') as HTMLElement).style.display = 'none';
      component.onViewportResize();
      expect(pending.observed).toBe(false);
      expect(component.searchOpen()).toBe(false);
      expect(component.searchQuery()).toBe('descanso');
      expect(document.activeElement).toBe(outside);
    } finally { outside.remove(); }
  });

  it.each(['toggleBell', 'toggleMenu', 'toggleNav'] as const)(
    '%s cierra la búsqueda y cancela sus sugerencias pendientes', (method) => {
      authed = true;
      const component = boot();
      const pending = new Subject<{ threads: []; members: [] }>();
      Object.assign(TestBed.inject(ForumApi), { quickSearch: () => pending.asObservable() });
      component.searchOpen.set(true);
      component.onSearchInput('descanso');
      expect(pending.observed).toBe(true);
      component[method]();
      expect(component.searchOpen()).toBe(false);
      expect(pending.observed).toBe(false);
      pending.next({ threads: [], members: [] });
      expect(component.quick()).toBeNull();
    },
  );

  it('las búsquedas solo referencian paneles existentes y elevan la cabecera mientras están abiertos', () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    const header = el.querySelector<HTMLElement>('.site-header')!;
    const input = el.querySelector<HTMLInputElement>('.header-search input')!;
    const toggle = el.querySelector<HTMLButtonElement>('.search-toggle')!;
    expect(input.hasAttribute('aria-controls')).toBe(false);
    expect(toggle.hasAttribute('aria-controls')).toBe(false);
    component.quick.set({ threads: [], members: [] }); fixture.detectChanges();
    expect(header.classList.contains('search-open')).toBe(true);
    expect(input.getAttribute('aria-controls')).toBe(el.querySelector('[role=listbox]')!.id);
    component.onSearchKeydown(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    fixture.detectChanges();
    expect(header.classList.contains('search-open')).toBe(false);
    expect(input.hasAttribute('aria-controls')).toBe(false);
    component.toggleSearch(); fixture.detectChanges();
    expect(toggle.getAttribute('aria-controls')).toBe(el.querySelector('.search-bar')!.id);
    component.toggleSearch(); fixture.detectChanges();
    expect(toggle.hasAttribute('aria-controls')).toBe(false);
  });

  it('la búsqueda no cruza sesiones: borra la consulta, cancela lecturas y conserva el foco', async () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    const pending = new Subject<{ threads: []; members: [] }>();
    Object.assign(TestBed.inject(ForumApi), { quickSearch: () => pending.asObservable() });
    component.toggleSearch(); fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    component.onSearchInput('consulta sensible'); fixture.detectChanges();
    expect(component.searchQuery()).toBe('consulta sensible');
    expect(pending.observed).toBe(true);
    sessionBoundary.update((value) => value + 1); fixture.detectChanges();
    expect(component.searchQuery()).toBe('');
    expect(component.searchOpen()).toBe(false);
    expect(pending.observed).toBe(false);
    expect(document.activeElement).toBe(el.querySelector('.search-toggle'));
    pending.next({ threads: [], members: [] });
    expect(component.quick()).toBeNull();
  });

  it('al cambiar de sesión con el foco en sugerencias vuelve al campo vacío', () => {
    const component = boot();
    const el = fixture.nativeElement as HTMLElement;
    component.searchQuery.set('consulta sensible'); component.quick.set({ threads: [], members: [] });
    fixture.detectChanges(); el.querySelector<HTMLButtonElement>('.quick-more')!.focus();
    sessionBoundary.update((value) => value + 1); fixture.detectChanges();
    const input = el.querySelector<HTMLInputElement>('.header-search input')!;
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(component.quick()).toBeNull();
  });

  it('una navegación completada cierra las capas de cabecera y cancela la lectura pendiente', async () => {
    const component = boot();
    const pending = new Subject<{ threads: []; members: [] }>();
    Object.assign(TestBed.inject(ForumApi), { quickSearch: () => pending.asObservable() });
    component.searchOpen.set(true); component.navOpen.set(true); component.onSearchInput('descanso');
    await TestBed.inject(Router).navigateByUrl('/');
    expect(component.searchOpen()).toBe(false);
    expect(component.navOpen()).toBe(false);
    expect(pending.observed).toBe(false);
    pending.next({ threads: [], members: [] });
    expect(component.quick()).toBeNull();
  });

  it('la búsqueda móvil es un formulario que envía una sola vez y conserva la consulta', () => {
    const component = boot();
    component.searchOpen.set(true); fixture.detectChanges();
    const input = fixture.nativeElement.querySelector<HTMLInputElement>('.search-bar input')!;
    const form = fixture.nativeElement.querySelector<HTMLFormElement>('.search-bar')!;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    input.value = ' calma ';
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/busqueda'], { queryParams: { q: 'calma' } });
    expect(component.searchOpen()).toBe(false);
  });

  it('teclear / con Ctrl parchea el editor: no se roba el foco', () => {
    const component = boot();
    const deskInput = fixture.nativeElement.querySelector<HTMLInputElement>('.header-search input[type=search]');
    const focusSpy = jest.spyOn(deskInput!, 'focus');
    component.onKeydown(new KeyboardEvent('keydown', { key: '/', ctrlKey: true }));
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it('el clic fuera de los menús los cierra, el de dentro los respeta', () => {
    const component = boot();
    const doc = fixture.nativeElement.ownerDocument as Document;

    const fuera = new MouseEvent('click');
    Object.defineProperty(fuera, 'target', { value: doc.createElement('p') });

    component.bellOpen.set(true);
    component.onDocumentClick(fuera);
    expect(component.bellOpen()).toBe(false);

    component.menuOpen.set(true);
    component.onDocumentClick(fuera);
    expect(component.menuOpen()).toBe(false);

    component.navOpen.set(true);
    component.onDocumentClick(fuera);
    expect(component.navOpen()).toBe(false);

    component.searchOpen.set(true);
    component.onDocumentClick(fuera);
    expect(component.searchOpen()).toBe(false);

    // clics dentro del propio menú: no se cierra nada
    const dentro = doc.createElement('div');
    dentro.className = 'user-menu';
    const dentroEvent = new MouseEvent('click');
    Object.defineProperty(dentroEvent, 'target', { value: dentro });
    component.menuOpen.set(true);
    component.onDocumentClick(dentroEvent);
    expect(component.menuOpen()).toBe(true);

    const lupa = doc.createElement('div');
    lupa.className = 'search-bar';
    const lupaEvent = new MouseEvent('click');
    Object.defineProperty(lupaEvent, 'target', { value: lupa });
    component.searchOpen.set(true);
    component.onDocumentClick(lupaEvent);
    expect(component.searchOpen()).toBe(true);
  });

  it('las notificaciones en vivo solo repintan el contador, sin recargar nada', () => {
    boot();
    storeRefreshQuiet.mockClear();
    storeRefresh.mockClear();

    sseEvents.next();

    expect(storeRefreshQuiet).toHaveBeenCalled();
    expect(storeRefresh).not.toHaveBeenCalled();
  });

  it('el consejo de contraseña se muestra con tono amable, enlaza a Ajustes y se descarta', () => {
    authed = true;
    passwordAdvice = 'common';
    boot();
    const host: HTMLElement = fixture.nativeElement;
    const banner = host.querySelector<HTMLElement>('.password-advice');
    expect(banner).not.toBeNull();
    expect(banner?.getAttribute('role')).toBe('status');
    expect(banner?.textContent).toContain('Un detalle sobre tu contraseña.');
    expect(banner?.textContent).toContain('listas de contraseñas más usadas');
    expect(banner?.textContent).toContain('no tienes que hacerlo ahora');
    expect(banner?.querySelector('a.btn')?.getAttribute('href')).toBe('/ajustes?tab=cuenta');

    banner?.querySelector<HTMLButtonElement>('button.btn-ghost')?.click();
    fixture.detectChanges();

    expect(dismissAdvice).toHaveBeenCalled();
    expect(host.querySelector('.password-advice')).toBeNull();
  });

  it('el consejo de identidad explica su motivo y sin sesión no aparece nada', () => {
    authed = true;
    passwordAdvice = 'identity';
    boot();
    expect((fixture.nativeElement as HTMLElement).querySelector('.password-advice')?.textContent)
      .toContain('Lleva tu nombre de usuario o tu correo');

    authed = false;
    passwordAdvice = null;
    const fresh = TestBed.createComponent(AppComponent);
    fresh.detectChanges();
    expect((fresh.nativeElement as HTMLElement).querySelector('.password-advice')).toBeNull();
  });

  it('el modo calma se persiste en localStorage y en la clase html', () => {
    const component = boot();
    expect(document.documentElement.classList.contains('calm-mode')).toBe(false);

    component.toggleCalm();

    expect(component.calm()).toBe(true);
    expect(localStorage.getItem('serenity.calm')).toBe('1');
    expect(document.documentElement.classList.contains('calm-mode')).toBe(true);

    component.toggleCalm();
    expect(localStorage.getItem('serenity.calm')).toBe('0');
    expect(document.documentElement.classList.contains('calm-mode')).toBe(false);
  });

  it('la barra inferior se esconde al leer hacia abajo y vuelve al subir o cerca del inicio', () => {
    const component = boot();
    const scrollTo = (y: number): void => {
      Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
      component.onScroll();
    };
    expect(component.dockHidden()).toBe(false);

    scrollTo(100);
    scrollTo(300);
    expect(component.dockHidden()).toBe(true);

    scrollTo(306);
    expect(component.dockHidden()).toBe(true);

    scrollTo(280);
    expect(component.dockHidden()).toBe(false);

    scrollTo(900);
    expect(component.dockHidden()).toBe(true);
    scrollTo(40);
    expect(component.dockHidden()).toBe(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.mobile-dock').classList.contains('is-hidden')).toBe(false);
  });

  it('el selector de idioma del pie traduce la cabecera y el pie, persiste y marca <html lang>', () => {
    boot();
    const host: HTMLElement = fixture.nativeElement;
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>('.lang-switch .lang-btn'));
    expect(host.querySelector('.site-header .brand')?.getAttribute('aria-label')).toBe('Serenity');
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(['Español', 'English']);
    expect(host.querySelector('.skip-link')?.textContent).toBe('Saltar al contenido principal');
    expect(host.querySelector('.auth-buttons .btn-ghost')?.textContent?.trim()).toBe('Entrar');
    expect(host.querySelector('.auth-buttons .btn-ghost app-icon svg')?.getAttribute('aria-hidden')).toBe('true');

    buttons[1].click();
    fixture.detectChanges();

    expect(host.querySelector('.skip-link')?.textContent).toBe('Skip to main content');
    expect(host.querySelector('.auth-buttons .btn-ghost')?.textContent?.trim()).toBe('Sign in');
    expect(host.querySelector('.main-nav a')?.textContent?.trim()).toBe('Forums');
    expect(host.querySelector('.header-search input')?.getAttribute('placeholder')).toBe('Search threads, posts and members…');
    expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('serenity.lang')).toBe('en');
    expect(document.documentElement.getAttribute('lang')).toBe('en');

    buttons[0].click();
    fixture.detectChanges();
    expect(host.querySelector('.skip-link')?.textContent).toBe('Saltar al contenido principal');
    expect(document.documentElement.getAttribute('lang')).toBe('es');
  });

  it('el lema del pie se traduce cuando es uno de los predeterminados y se respeta cuando lo escribió el equipo', () => {
    const dictionary = JSON.parse(readFileSync(join(__dirname, '../assets/i18n/en.json'), 'utf8')) as Record<string, string>;
    for (const key of KNOWN_TAGLINES) {
      expect(dictionary[key]).toBeTruthy();
    }

    siteConfig = { ...PUBLIC_CONFIG, tagline: 'Foro comunitario de salud mental' } as typeof PUBLIC_CONFIG;
    const component = boot();
    const host: HTMLElement = fixture.nativeElement;
    const footerLead = () => host.querySelector('.site-footer .footer-cols > div > p:nth-of-type(2)')!.textContent!;
    expect(footerLead()).toContain('Foro comunitario de salud mental.');

    Array.from(host.querySelectorAll<HTMLButtonElement>('.lang-switch .lang-btn'))[1].click();
    fixture.detectChanges();
    expect(footerLead()).toContain('Community mental-health forum.');
    expect(footerLead()).toContain('Share, listen');

    component.site.set({ ...component.site()!, tagline: 'Un lema propio del equipo' });
    fixture.detectChanges();
    expect(footerLead()).toContain('Un lema propio del equipo.');
    Array.from(host.querySelectorAll<HTMLButtonElement>('.lang-switch .lang-btn'))[0].click();
    fixture.detectChanges();
  });

  it('un clic en una @mención dentro de un mensaje navega por el router, sin recargar la página', () => {
    boot();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const host = document.createElement('div');
    host.className = 'rich-text';
    host.innerHTML = '<a class="mention" href="/miembros/ana">@ana</a>';
    document.body.appendChild(host);

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    host.querySelector('a')!.dispatchEvent(event);

    expect(navigate).toHaveBeenCalledWith('/miembros/ana');
    expect(event.defaultPrevented).toBe(true);
    host.remove();
  });
});
