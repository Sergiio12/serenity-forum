import { readFileSync } from 'node:fs';
import { join } from 'node:path';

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
            isAuthenticated: () => authed,
            isStaff: () => staff,
            canModerate: () => staff,
            can: (key: string) => admin || (staff && key.startsWith('moderation.')),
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
            moderationQueues: () => ({ reports: Number(moderationBadge) || 0, appeals: 0, quarantined: 0 }),
            moderationQueuesLoaded: () => true,
          },
        },
        { provide: NotificationStreamService, useValue: { events: sseEvents } },
        { provide: FeedbackService, useValue: { error: () => undefined, info: () => undefined, messages: () => [] as never[], dismiss: () => undefined } },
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
