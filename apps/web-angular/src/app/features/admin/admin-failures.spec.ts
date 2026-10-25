import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AdminComponent, AdminSection } from './admin.component';
import { AdminRecordsComponent } from './admin-records.component';
import { AdminSecurityComponent } from './admin-security.component';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';

const EMPTY_PAGE = { items: [], page: 0, size: 25, totalElements: 0, totalPages: 0 };

/**
 * Every console load can fail. A failed load must say so in the panel and
 * offer a retry, never pose as an empty list; and the retry must actually
 * go back to the server.
 */
describe('AdminComponent — cargas fallidas y exportación del registro', () => {
  let fixture: ComponentFixture<AdminComponent>;
  /** Which API calls fail right now; the rest answer empty. */
  let failing: Set<string>;
  let calls: string[];
  let toasts: string[];
  let exportParams: Array<{ actor?: string; action?: string }>;
  let exportBody: string;

  const answer = <T>(name: string, value: T) => {
    calls.push(name);
    return failing.has(name) ? throwError(() => new Error('500')) : of(value);
  };

  const boot = (): AdminComponent => {
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  const failedText = (): string =>
    (fixture.nativeElement as HTMLElement).querySelector('.console-failed')?.textContent ?? '';

  beforeEach(() => {
    failing = new Set();
    calls = [];
    toasts = [];
    exportParams = [];
    exportBody = '';

    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        { provide: SafetyApi, useValue: { terms: () => of([]) } },
        { provide: ModerationApi, useExisting: ForumApi },
        {
          provide: ForumApi,
          useValue: {
            members: () => answer('members', { ...EMPTY_PAGE, size: 30 }),
            search: () => answer('search', { members: { ...EMPTY_PAGE, size: 30 }, threads: [], posts: [] }),
            categories: () => answer('categories', []),
            site: () => answer('site', { siteName: 'Serenity', tagline: '', registrationOpen: true, rulesText: '', accessMode: 'PUBLIC' }),
            invites: () => answer('invites', []),
            auditLog: () => answer('auditLog', EMPTY_PAGE),
            auditActionCounts: () => answer('auditActionCounts', []),
            recordEntities: () => answer('recordEntities', [{ entity: 'posts', title: 'Mensajes' }]),
            deletedRecords: () => answer('deletedRecords', { ...EMPTY_PAGE, size: 20 }),
            recordChanges: () => answer('recordChanges', []),
            exportAudit: (actor?: string, action?: string) => {
              exportParams.push({ actor, action });
              return answer('exportAudit', exportBody);
            },
            updateSite: (body: unknown) => answer('updateSite', body),
          },
        },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, isAuthenticated: () => true, user: () => null, can: () => false } },
        {
          provide: FeedbackService,
          useValue: {
            error: (m: string) => toasts.push('error: ' + m),
            info: (m: string) => toasts.push('info: ' + m),
            success: (m: string) => toasts.push('success: ' + m),
          },
        },
        { provide: ConfirmService, useValue: { confirm: () => Promise.resolve(true) } },
      ],
    }).compileComponents();
  });

  /** Opens the security tab and returns the child that owns invites and trail (U-76). */
  const security = (parent: AdminComponent): AdminSecurityComponent => {
    parent.selectTab('security');
    fixture.detectChanges();
    return fixture.debugElement.query(By.directive(AdminSecurityComponent)).componentInstance as AdminSecurityComponent;
  };

  it('arranca sin ningún fallo marcado', () => {
    const component = boot();
    const sections: AdminSection[] = ['members', 'structure', 'site'];
    for (const section of sections) {
      expect(component.failed()[section]).toBe(false);
    }
    expect((fixture.nativeElement as HTMLElement).querySelector('.console-failed')).toBeNull();
  });

  it('la lista de miembros que no llega se distingue de una búsqueda sin resultados', () => {
    failing.add('members');
    const component = boot();

    expect(component.failed().members).toBe(true);
    expect(component.loading()).toBe(false);
    expect(failedText()).toContain('No pudimos cargar los miembros');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Ningún miembro coincide');

    failing.delete('members');
    calls = [];
    component.searchMembers();
    fixture.detectChanges();

    expect(calls).toEqual(['members']);
    expect(component.failed().members).toBe(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('.console-failed')).toBeNull();
  });

  it('la estructura que no carga lo dice antes de las herramientas y se reintenta', () => {
    failing.add('categories');
    const component = boot();
    component.selectTab('forums');
    fixture.detectChanges();

    expect(component.failed().structure).toBe(true);
    expect(failedText()).toContain('No pudimos cargar la estructura del foro');
    expect(toasts).toContain('error: No se pudo cargar la estructura del foro.');

    failing.delete('categories');
    component.loadGroups();
    fixture.detectChanges();
    expect(component.failed().structure).toBe(false);
  });

  it('sin la configuración actual no hay formulario que guardar: aviso con «Reintentar» (U-73)', () => {
    failing.add('site');
    const component = boot();
    component.selectTab('settings');
    fixture.detectChanges();

    expect(component.failed().site).toBe(true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-load-error')?.textContent).toContain('No pudimos cargar la configuración del foro');
    expect(el.querySelector('.site-config input')).toBeNull();
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.includes('Guardar configuración'))).toBe(false);

    failing.delete('site');
    calls = [];
    (el.querySelector('app-load-error button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(calls).toEqual(['site']);
    expect(component.failed().site).toBe(false);
    expect(el.querySelector('.site-config input')).not.toBeNull();
  });

  it('sin la configuración, «Acceso y seguridad» tampoco ofrece el modo de acceso ni guarda en blanco (S-49)', async () => {
    failing.add('site');
    const component = boot();
    component.selectTab('security');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.security-panel .switch-row')).toBeNull();
    expect(el.querySelector('.security-panel > app-load-error')?.textContent).toContain('No pudimos cargar la configuración del foro');
    expect(el.querySelector('app-admin-security')).not.toBeNull(); // invites and trail still load on their own

    calls = [];
    await component.saveSiteConfig();
    expect(calls).not.toContain('updateSite');
    expect(toasts.at(-1)).toBe('error: No se pudo cargar la configuración del foro.');

    failing.delete('site');
    (el.querySelector('.security-panel > app-load-error button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.security-panel .switch-row')).not.toBeNull();
  });

  it('invitaciones y registro fallan por separado y cada bloque reintenta solo lo suyo', () => {
    failing.add('invites');
    failing.add('auditLog');
    const component = security(boot());

    expect(component.failed().invites).toBe(true);
    expect(component.failed().audit).toBe(true);
    const el = fixture.nativeElement as HTMLElement;
    const blocks = el.querySelectorAll('app-admin-security app-load-error');
    expect(blocks.length).toBe(2);
    expect(blocks[0].textContent).toContain('No pudimos cargar las invitaciones');
    expect(blocks[1].textContent).toContain('No pudimos cargar el registro de seguridad');

    failing.delete('invites');
    calls = [];
    (blocks[0].querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(calls).toEqual(['invites']);
    expect(component.failed().invites).toBe(false);
    expect(component.failed().audit).toBe(true);

    failing.delete('auditLog');
    calls = [];
    component.loadAudit();
    fixture.detectChanges();
    expect(calls).toEqual(['auditLog', 'auditActionCounts']);
    expect(component.failed().audit).toBe(false);
    expect(el.querySelector('app-admin-security app-load-error')).toBeNull();
  });

  it('el recuento de eventos es una comodidad: si falla, el registro sigue mostrándose', () => {
    failing.add('auditActionCounts');
    const component = security(boot());

    expect(component.failed().audit).toBe(false);
    expect(component.auditActionCounts()).toEqual([]);
    expect(component.auditActions()[0].value).toBe('');
    expect(toasts).toEqual([]);
  });

  it('la pista de registros reintenta desde donde se quedó: el catálogo o las filas', () => {
    failing.add('recordEntities');
    const component = boot();
    expect(calls).not.toContain('recordEntities'); // perezoso: hasta entrar no toca nada
    component.selectTab('records');
    fixture.detectChanges();
    const records = fixture.debugElement.query(By.directive(AdminRecordsComponent)).componentInstance as AdminRecordsComponent;

    expect(records.failed()).toBe(true);
    expect(failedText()).toContain('No pudimos consultar la pista de registros');

    failing.delete('recordEntities');
    failing.add('deletedRecords');
    calls = [];
    records.retryRecords();
    fixture.detectChanges();
    expect(calls).toEqual(['recordEntities', 'deletedRecords']);
    expect(records.recordEntity()).toBe('posts');
    expect(records.failed()).toBe(true);

    failing.delete('deletedRecords');
    calls = [];
    records.retryRecords();
    expect(calls).toEqual(['deletedRecords']);
    expect(records.failed()).toBe(false);
  });

  it('exportar descarga el rastro con los filtros vigentes y cuenta las líneas', () => {
    const component = security(boot());
    component.auditActor.set('  admin ');
    component.auditAction.set('login_failed');
    exportBody = '{"id":2}\n{"id":1}\n';

    const created: Array<{ href: string; download: string }> = [];
    const objectUrl = jest.fn(() => 'blob:serenity');
    const revoke = jest.fn();
    Object.assign(URL, { createObjectURL: objectUrl, revokeObjectURL: revoke });
    const realCreate = document.createElement.bind(document);
    jest.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const element = realCreate(tag);
      if (tag === 'a') {
        element.click = () => created.push({ href: element.getAttribute('href') ?? '', download: (element as HTMLAnchorElement).download });
      }
      return element;
    });

    component.exportAudit();

    expect(exportParams).toEqual([{ actor: 'admin', action: 'login_failed' }]);
    expect(objectUrl).toHaveBeenCalledTimes(1);
    expect(created).toEqual([{ href: 'blob:serenity', download: expect.stringMatching(/^serenity-audit-\d{4}-\d{2}-\d{2}\.ndjson$/) }]);
    expect(revoke).toHaveBeenCalledWith('blob:serenity');
    expect(component.auditExporting()).toBe(false);
    expect(toasts).toContain('success: Exportados 2 eventos.');
    jest.restoreAllMocks();
  });

  it('exportar no se solapa y, si falla, suelta el botón y avisa', () => {
    const component = security(boot());
    component.auditExporting.set(true);
    component.exportAudit();
    expect(exportParams).toEqual([]);

    component.auditExporting.set(false);
    failing.add('exportAudit');
    component.exportAudit();

    expect(exportParams.length).toBe(1);
    expect(component.auditExporting()).toBe(false);
    expect(toasts).toContain('error: No se pudo exportar el registro de seguridad.');
  });
});
