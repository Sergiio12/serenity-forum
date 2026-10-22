import { signal } from '@angular/core';
import { NotificationStore } from '../../core/notification-store';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { of } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { LogEntry, MemberCard, ModerationOverview, Page, QuarantinedPost } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';
import { ACTION_LABELS } from '../../shared/moderation-actions';
import { ModerationComponent } from './moderation.component';

/**
 * El registro de moderación y la cola de cuarentena.
 *
 * La tabla de etiquetas se contrasta con el enumerado real de la API leído
 * del árbol de fuentes: cuando alguien añada una acción en Java y olvide su
 * etiqueta, esta prueba falla antes de que el registro muestre `POST_APPROVED`
 * en crudo, que es como estaba.
 */
const MOD_ACTION_JAVA = join(__dirname, '..', '..', '..', '..', '..', 'api-java', 'src', 'main', 'java',
  'com', 'serenity', 'forum', 'moderation', 'ModAction.java');

function enumConstants(source: string): string[] {
  const body = source.slice(source.indexOf('{') + 1);
  const names: string[] = [];
  // La última constante termina en `}` en vez de en coma.
  for (const match of body.matchAll(/^\s*([A-Z][A-Z_]+)\s*[,;}]/gm)) {
    names.push(match[1]);
  }
  return names;
}

const author: MemberCard = {
  username: 'novata', role: 'MEMBER', title: '', trophyPoints: 0, postCount: 1, likesReceived: 0,
  staff: false, online: false, createdAt: '2026-09-01T10:00:00Z', banned: false, mutedUntil: null, lastSeenAt: null,
};

const held = (postId: number, sensitive: boolean): QuarantinedPost => ({
  postId, postKey: 'k' + postId, threadId: 5, threadKey: 't5', threadTitle: 'Presentaciones',
  author, content: 'Hola a todo el mundo', createdAt: '2026-09-20T10:00:00Z', sensitiveContent: sensitive,
});

const overviewWith = (quarantined: number): ModerationOverview => ({
  openReports: 0, resolvedReports: 0, bannedUsers: 0, mutedUsers: 2, deletedThreads: 1, logEntries: 9,
  activeBans: 0, openAppeals: 0, isolations: 0, warnings: 1, quarantined, pending: quarantined,
});

describe('Registro de moderación y cuarentena', () => {
  let fixture: ComponentFixture<ModerationComponent>;
  let logCalls: Array<{ action?: string; moderator?: string }>;
  let overviewCalls: number;
  let approved: number[];
  let contextCalls: string[];

  const setup = (queryParams: Record<string, string> = {}) => {
    logCalls = [];
    overviewCalls = 0;
    approved = [];
    contextCalls = [];
    let queue = [held(15, true), held(16, false)];
    const emptyLog: Page<LogEntry> = { items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 };
    TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        { provide: SafetyApi, useValue: { overview: () => of({ open: 0, openHigh: 0, reviewed: 0 }) } },
        { provide: ModerationApi, useExisting: ForumApi },
        {
          provide: ForumApi,
          useValue: {
            moderationOverview: () => {
              overviewCalls += 1;
              return of(overviewWith(queue.length));
            },
            moderationLog: (_page: number, _size: number, action?: string, moderator?: string) => {
              logCalls.push({ action, moderator });
              return of(emptyLog);
            },
            quarantineQueue: () => of(queue),
            approveQuarantined: (postId: number) => {
              approved.push(postId);
              queue = queue.filter((item) => item.postId !== postId);
              return of(undefined);
            },
            memberContext: (username: string) => {
              contextCalls.push(username);
              return of({
                username, role: 'MEMBER', staff: false, joinedAt: '2026-01-01T00:00:00Z', warningPoints: 2,
                warningCount: 1, noteCount: 0, contentReports: 0, openContentReports: 0, reportsFiled: 0,
                banned: false, bannedUntil: null, muted: false, mutedUntil: null, isolationCount: 0,
              });
            },
          },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } } },
        { provide: FeedbackService, useValue: { success: () => undefined, info: () => undefined, error: () => undefined } },
        { provide: ConfirmService, useValue: { confirm: async () => true } },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, can: () => true, canModerateContent: () => true } },
        { provide: NotificationStore, useValue: { moderationPending: signal(0) } },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('cada constante de ModAction de la API tiene etiqueta y ninguna etiqueta sobra', () => {
    const constants = enumConstants(readFileSync(MOD_ACTION_JAVA, 'utf8'));
    expect(constants.length).toBeGreaterThan(30);
    const unlabeled = constants.filter((name) => !ACTION_LABELS[name]);
    const orphan = Object.keys(ACTION_LABELS).filter((name) => !constants.includes(name));
    expect(unlabeled).toEqual([]);
    expect(orphan).toEqual([]);
  });

  it('el filtro de acciones ofrece todas las etiquetas y el tono distingue sanción de restitución', () => {
    const component = setup();
    expect(component.logActions[0].value).toBe('');
    expect(component.logActions.length).toBe(Object.keys(ACTION_LABELS).length + 1);
    expect(component.actionLabel('POST_APPROVED')).toBe('Cuarentena: aprobado');
    expect(component.actionLabel('DESCONOCIDA')).toBe('DESCONOCIDA');
    expect(component.actionTone('BAN')).toBe('danger');
    expect(component.actionTone('UNBAN')).toBe('calm');
    expect(component.actionTone('WARN')).toBe('warn');
    expect(component.actionTone('CREATE_FORUM')).toBe('info');
    expect(component.actionTone('DISMISS_REPORT')).toBe('neutral');
  });

  it('en inglés las pestañas, los filtros de la cola y las etiquetas del registro salen traducidos (B-44)', async () => {
    const component = setup({ pestana: 'registro' });
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    try {
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Moderation centre');
      expect(text).toContain('Quarantine');
      expect(text).toContain('No actions logged yet.');
      expect(text).toContain('Log');
      expect(text).not.toContain('Sign up'); // «Registro||bitácora» no es el botón de registro
      expect(text).not.toContain('Cuarentena');
      expect(i18n.t(component.logActions.find((option) => option.value === 'POST_APPROVED')!.label))
        .toBe('Quarantine: approved');
      expect(component.actionLabel('POST_APPROVED')).toBe('Cuarentena: aprobado'); // la clave no cambia
    } finally {
      i18n.set('es');
    }
  });

  it('una tarjeta del resumen abre el registro ya filtrado por la acción', () => {
    const component = setup();
    component.logModerator.set('alguien');
    component.openLogFor('MUTE');
    expect(component.activeTab()).toBe('log');
    expect(component.logAction()).toBe('MUTE');
    expect(component.logModerator()).toBe('');
    // The first call is the dashboard feed (no filters); the card then opens the log filtered.
    expect(logCalls).toEqual([{ action: undefined, moderator: undefined }, { action: 'MUTE', moderator: undefined }]);
  });

  it('el resumen cuenta la cuarentena y aprobar un mensaje la refresca', () => {
    const component = setup();
    expect(component.overview()?.quarantined).toBe(2);
    component.selectTab('quarantine');
    fixture.detectChanges();
    const badge = fixture.nativeElement.querySelector('.console-side button[aria-selected="true"] .tab-badge');
    expect(badge?.textContent?.trim()).toBe('2');

    const before = overviewCalls;
    component.approveQuarantine(15);
    expect(approved).toEqual([15]);
    expect(component.quarantine().map((item) => item.postId)).toEqual([16]);
    expect(overviewCalls).toBe(before + 1);
    expect(component.overview()?.quarantined).toBe(1);
  });

  it('«/moderacion?miembro=…» abre la ficha del miembro sin teclearla', () => {
    const component = setup({ miembro: ' nube_tinta ' });

    expect(contextCalls).toEqual(['nube_tinta']);
    expect(component.inspector()).toBe('nube_tinta');
    expect(component.inspectorQuery()).toBe('nube_tinta');
    expect(component.contexts()['nube_tinta'].warningPoints).toBe(2);
  });

  it('abrir desde «?pestana=» no navega: una navegación durante la activación cancelaría la que abrió la página (U-69)', () => {
    const navigate = jest.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
    const component = setup({ pestana: 'cuarentena' });
    expect(component.activeTab()).toBe('quarantine');
    expect(navigate).not.toHaveBeenCalled();
    navigate.mockRestore();
  });

  it('«/moderacion?pestana=cuarentena» abre esa pestaña y cambiar de pestaña reescribe la dirección', () => {
    const component = setup({ pestana: 'cuarentena' });
    const router = TestBed.inject(Router);
    const navigations: unknown[] = [];
    jest.spyOn(router, 'navigate').mockImplementation((_commands, extras) => {
      navigations.push(extras?.queryParams);
      return Promise.resolve(true);
    });

    expect(component.activeTab()).toBe('quarantine');

    component.selectTab('log');
    component.selectTab('overview');
    expect(navigations).toEqual([{ pestana: 'registro' }, { pestana: null }]);
  });

  it('una pestaña desconocida en la URL deja el resumen', () => {
    expect(setup({ pestana: 'inventada' }).activeTab()).toBe('overview');
  });

  it('sin «miembro» en la URL el inspector arranca vacío', () => {
    const component = setup();

    expect(contextCalls).toEqual([]);
    expect(component.inspector()).toBeNull();
  });

  it('cubre el texto de un mensaje sensible hasta que quien revisa lo pide', () => {
    const component = setup();
    component.selectTab('quarantine');
    fixture.detectChanges();
    const [sensitive, plain] = component.quarantine();
    expect(component.isQuarantineCovered(sensitive)).toBe(true);
    expect(component.isQuarantineCovered(plain)).toBe(false);
    expect(fixture.nativeElement.querySelectorAll('.quarantine-cover').length).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('.quarantine-content').length).toBe(1);

    component.revealQuarantine(sensitive);
    fixture.detectChanges();
    expect(component.isQuarantineCovered(sensitive)).toBe(false);
    expect(fixture.nativeElement.querySelectorAll('.quarantine-cover').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('.quarantine-content').length).toBe(2);

    const link: HTMLAnchorElement | null = fixture.nativeElement.querySelector('.quarantine-card .meta a');
    expect(link?.getAttribute('href')).toBe('/t/t5#post-k15');
  });
});
