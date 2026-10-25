import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { AuditEntry, LogEntry, MemberCard, Page } from '../../core/models/api.models';
import { AdminComponent } from './admin.component';
import { AdminSecurityComponent } from './admin-security.component';
import { AUDIT_ACTION_LABELS } from './admin-audit';

/**
 * Consola de administración: el aviso desde la tabla de miembros, el historial
 * plegable bajo la fila y el registro de seguridad con filtros y paginación.
 *
 * La tabla de etiquetas del registro de seguridad se contrasta con los códigos
 * que la API graba de verdad (`audit.record(actor, "codigo", …)` y las
 * constantes de `AuthRejectionAuditor`), leídos del árbol Java.
 */
const JAVA_ROOT = join(__dirname, '..', '..', '..', '..', '..', 'api-java', 'src', 'main', 'java');

function* javaSources(root: string): Generator<string> {
  for (const entry of readdirSync(root)) {
    const full = join(root, entry);
    if (statSync(full).isDirectory()) {
      yield* javaSources(full);
    } else if (full.endsWith('.java')) {
      yield readFileSync(full, 'utf8');
    }
  }
}

function recordedAuditCodes(): string[] {
  const codes = new Set<string>();
  for (const source of javaSources(JAVA_ROOT)) {
    for (const match of source.matchAll(/audit\.record\([^,]+,\s*"([a-z_]+)"/g)) {
      codes.add(match[1]);
    }
    for (const match of source.matchAll(/public static final String ACTION_[A-Z_]+ = "([a-z_]+)"/g)) {
      codes.add(match[1]);
    }
  }
  return [...codes].sort();
}

const MEMBER: MemberCard = {
  username: 'nube_tinta', role: 'MEMBER', title: 'Voz amable', trophyPoints: 12, postCount: 34, likesReceived: 5,
  staff: false, online: false, createdAt: '2024-01-01T00:00:00Z', banned: false, mutedUntil: null, lastSeenAt: null,
};

const HISTORY: LogEntry[] = [
  { id: 7, moderatorUsername: 'admin', action: 'WARN', targetType: 'USUARIO', targetLabel: 'nube_tinta',
    detail: '1 pts · Tono agresivo', createdAt: '2026-09-20T10:00:00Z' },
];

const auditPage = (items: AuditEntry[], totalPages = 1): Page<AuditEntry> =>
  ({ items, page: 0, size: 25, totalElements: items.length, totalPages });

describe('AdminComponent — avisos, historial y registro de seguridad', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let warnCalls: Array<{ username: string; reason: string; points: number }>;
  let historyCalls: string[];
  let auditCalls: Array<{ page: number; actor?: string; action?: string }>;
  let confirmPrompts: Array<{ title: string; message?: string; danger?: boolean }>;
  let toasts: string[];
  let historyFails: boolean;

  const boot = (): AdminComponent => {
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    warnCalls = [];
    historyCalls = [];
    auditCalls = [];
    confirmPrompts = [];
    toasts = [];
    historyFails = false;
    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        { provide: SafetyApi, useValue: { terms: () => of([]) } },
        { provide: ModerationApi, useExisting: ForumApi },
        {
          provide: ForumApi,
          useValue: {
            members: () => of({ items: [MEMBER], page: 0, size: 30, totalElements: 1, totalPages: 1 }),
            search: () => of({ members: { items: [MEMBER] }, threads: [], posts: [] }),
            categories: () => of([]),
            site: () => of({ siteName: 'Serenity', tagline: '', registrationOpen: true, rulesText: '', accessMode: 'PUBLIC' }),
            invites: () => of([]),
            auditActionCounts: () => of([{ action: 'login_failed', count: 3 }, { action: 'sin_etiqueta', count: 1 }]),
            auditLog: (page: number, _size: number, actor?: string, action?: string) => {
              auditCalls.push({ page, actor, action });
              const entries: AuditEntry[] = action === 'login_failed'
                ? [{ id: 1, actor: 'anónimo', action: 'login_failed', detail: 'ip=…', createdAt: '2026-09-21T10:00:00Z' }]
                : [
                  { id: 1, actor: 'anónimo', action: 'login_failed', detail: 'ip=…', createdAt: '2026-09-21T10:00:00Z' },
                  { id: 2, actor: 'admin', action: 'invite_created', detail: null, createdAt: '2026-09-21T09:00:00Z' },
                ];
              return of(auditPage(entries, 3));
            },
            warnUser: (username: string, reason: string, points: number) => {
              warnCalls.push({ username, reason, points });
              return of({});
            },
            moderationHistory: (username: string) => {
              historyCalls.push(username);
              return historyFails ? throwError(() => new Error('500')) : of(HISTORY);
            },
          },
        },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, isAuthenticated: () => true, user: () => null, can: () => false } },
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push('error: ' + m), info: (m: string) => toasts.push('info: ' + m), success: (m: string) => toasts.push('success: ' + m) } },
        {
          provide: ConfirmService,
          useValue: {
            confirm: (request: { title: string; message?: string; danger?: boolean }) => {
              confirmPrompts.push(request);
              return Promise.resolve(true);
            },
          },
        },
      ],
    }).compileComponents();
  });

  it('cada código que la API graba en el registro de seguridad tiene etiqueta', () => {
    const codes = recordedAuditCodes();
    expect(codes.length).toBeGreaterThan(10);
    expect(codes.filter((code) => !AUDIT_ACTION_LABELS[code])).toEqual([]);
    expect(Object.keys(AUDIT_ACTION_LABELS).filter((code) => !codes.includes(code))).toEqual([]);
  });

  it('un aviso exige motivo, no es peligroso en el diálogo y viaja con sus puntos', async () => {
    const component = boot();
    component.startSanction('nube_tinta', 'warn');
    expect(component.draftPoints()).toBe(1);

    await component.applySanction();
    expect(warnCalls).toEqual([]);
    expect(toasts).toContain('error: Un aviso necesita un motivo: el miembro lo leerá.');

    component.draftReason.set('  Tono agresivo en el hilo  ');
    component.draftPoints.set(3);
    await component.applySanction();

    expect(confirmPrompts.at(-1)!.title).toBe('Advertir al miembro');
    expect(confirmPrompts.at(-1)!.danger).toBe(false);
    expect(warnCalls).toEqual([{ username: 'nube_tinta', reason: 'Tono agresivo en el hilo', points: 3 }]);
    expect(component.draft()).toBeNull();
    expect(toasts).toContain('info: Aviso registrado y notificado a nube_tinta.');
  });

  it('el historial se pliega bajo la fila, se pide una vez por apertura y usa las etiquetas del registro', () => {
    const component = boot();
    component.toggleHistory('nube_tinta');
    fixture.detectChanges();

    expect(historyCalls).toEqual(['nube_tinta']);
    expect(component.historyEntries()).toEqual(HISTORY);
    const badge: HTMLElement | null = fixture.nativeElement.querySelector('.member-history .action-badge');
    expect(badge?.textContent?.trim()).toBe('Aviso emitido');
    expect(badge?.classList.contains('tone-warn')).toBe(true);

    component.toggleHistory('nube_tinta');
    fixture.detectChanges();
    expect(component.historyOpen()).toBe('');
    expect(fixture.nativeElement.querySelector('.member-history')).toBeNull();

    historyFails = true;
    component.toggleHistory('nube_tinta');
    expect(component.historyEntries()).toEqual([]);
    expect(toasts).toContain('error: No se pudo cargar el historial de nube_tinta.');
  });

  /** Opens the security tab and returns the child that owns invites and trail (U-76). */
  const security = (parent: AdminComponent): AdminSecurityComponent => {
    parent.selectTab('security');
    fixture.detectChanges();
    return fixture.debugElement.query(By.directive(AdminSecurityComponent)).componentInstance as AdminSecurityComponent;
  };

  it('el registro de seguridad se filtra por evento y actor, pagina y vuelve a la primera página al filtrar', () => {
    const component = security(boot());
    expect(auditCalls).toEqual([{ page: 0, actor: undefined, action: undefined }]);
    expect(component.auditTotalPages()).toBe(3);
    expect(component.auditEntries().length).toBe(2);

    component.goToAuditPage(2);
    expect(auditCalls.at(-1)).toEqual({ page: 2, actor: undefined, action: undefined });

    component.auditAction.set('login_failed');
    component.auditActor.set('  ');
    component.applyAuditFilters();
    expect(auditCalls.at(-1)).toEqual({ page: 0, actor: undefined, action: 'login_failed' });
    expect(component.auditEntries().length).toBe(1);
    expect(component.isAuditAlert('login_failed')).toBe(true);
    expect(component.isAuditAlert('invite_created')).toBe(false);

    component.clearAuditFilters();
    expect(component.auditAction()).toBe('');
    expect(auditCalls.at(-1)).toEqual({ page: 0, actor: undefined, action: undefined });
    expect(component.auditActions()[0]).toEqual({ value: '', label: 'Todos los eventos', count: -1 });
    // Labelled events, plus the code the trail holds without a label, each with its count.
    expect(component.auditActions().length).toBe(Object.keys(AUDIT_ACTION_LABELS).length + 2);
    expect(component.auditActions().find((option) => option.value === 'login_failed')?.count).toBe(3);
    expect(component.auditActions().find((option) => option.value === 'sin_etiqueta'))
      .toEqual({ value: 'sin_etiqueta', label: 'sin_etiqueta', count: 1 });
    expect(component.auditActions().find((option) => option.value === 'invite_created')?.count).toBe(0);
  });
});
