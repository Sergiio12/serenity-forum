import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ModerationComponent } from './moderation.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';
import { MemberContext, Page, Report } from '../../core/models/api.models';

const buildReport = (id: number, status: Report['status']): Report => ({
  id,
  postId: 100 + id,
  threadId: 9,
  threadTitle: 'Hilo de prueba',
  reporterUsername: 'lector',
  reason: 'motivo ' + id,
  category: 'RULE_BREAK',
  status,
  resolutionNote: null,
  handledByUsername: null,
  createdAt: '2026-09-10T10:00:00Z',
  handledAt: null,
  contextType: 'HILO',
  contextLabel: 'Hilo de prueba',
  contextOwner: null,
  content: {
    authorUsername: 'autor' + id,
    excerpt: 'contenido denunciado ' + id,
    createdAt: '2026-09-10T09:00:00Z',
    sensitive: false,
  },
});

const queue = (): Page<Report> => {
  const items = [buildReport(1, 'OPEN'), buildReport(2, 'OPEN'), buildReport(3, 'RESOLVED')];
  return { items, page: 0, size: 15, totalElements: 3, totalPages: 1 };
};

const dossier = (username: string): MemberContext => ({
  username,
  role: 'MEMBER',
  staff: false,
  joinedAt: '2026-01-01T10:00:00Z',
  warningPoints: 3,
  warningCount: 1,
  noteCount: 2,
  contentReports: 4,
  openContentReports: 1,
  reportsFiled: 0,
  banned: false,
  bannedUntil: null,
  muted: false,
  mutedUntil: null,
  isolationCount: 0,
});

describe('ModerationComponent — cola de denuncias', () => {
  let bulkCalls: Array<{ ids: number[]; action: string; note?: string }>;
  let contextCalls: string[];
  let toasts: string[];
  let confirmed: boolean;
  let fixture: ComponentFixture<ModerationComponent>;

  const setup = (confirmAnswer = true, page: Page<Report> = queue()) => {
    bulkCalls = [];
    contextCalls = [];
    toasts = [];
    confirmed = confirmAnswer;
    TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            moderationOverview: () => of(null),
            reports: () => of(page),
            bulkReports: (ids: number[], action: string, note?: string) => {
              bulkCalls.push({ ids, action, note });
              return of({ requested: ids.length, processed: ids.length, skipped: 0 });
            },
            memberContext: (username: string) => {
              contextCalls.push(username);
              return of(dossier(username));
            },
          },
        },
        {
          provide: FeedbackService,
          useValue: {
            success: (message: string) => toasts.push(message),
            info: (message: string) => toasts.push(message),
            error: (message: string) => toasts.push('error: ' + message),
          },
        },
        { provide: ConfirmService, useValue: { confirm: async () => confirmed } },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    const component = fixture.componentInstance;
    component.loadReports();
    return component;
  };

  it('solo permite seleccionar las denuncias abiertas de la página', () => {
    const component = setup();
    expect(component.selectableReports().map((report) => report.id)).toEqual([1, 2]);
    expect(component.allSelected()).toBe(false);

    component.toggleSelectAll(true);
    expect([...component.selected()].sort()).toEqual([1, 2]);
    expect(component.allSelected()).toBe(true);

    component.toggleSelect(1, false);
    expect(component.allSelected()).toBe(false);
    expect(component.isSelected(2)).toBe(true);

    component.clearSelection();
    expect(component.selected().size).toBe(0);
  });

  it('cierra el lote seleccionado con una nota común y limpia la selección', () => {
    const component = setup();
    component.toggleSelectAll(true);
    component.bulkNote.set('cerradas por duplicadas');

    return component.bulkClose('RESOLVE').then(() => {
      expect(bulkCalls).toEqual([{ ids: [1, 2], action: 'RESOLVE', note: 'cerradas por duplicadas' }]);
      expect(component.selected().size).toBe(0);
      expect(component.bulkNote()).toBe('');
      expect(toasts.join(' ')).toContain('2 denuncias cerradas');
    });
  });

  it('no llama a la API sin selección ni cuando se cancela la confirmación', () => {
    const component = setup(false);
    return component.bulkClose('DISMISS').then(() => {
      expect(bulkCalls).toEqual([]);
      expect(toasts.join(' ')).toContain('Selecciona al menos una denuncia.');

      component.toggleSelect(1, true);
      return component.bulkClose('DISMISS');
    }).then(() => {
      expect(bulkCalls).toEqual([]);
      expect(component.selected().size).toBe(1);
    });
  });

  it('carga la ficha del autor una sola vez y la guarda en caché', () => {
    const component = setup();
    component.toggleContext('autor1');
    expect(component.openContext()).toBe('autor1');
    expect(component.contexts()['autor1'].warningPoints).toBe(3);

    component.toggleContext('autor1');
    expect(component.openContext()).toBeNull();

    component.toggleContext('autor1');
    component.toggleContext('autor1');
    expect(contextCalls).toEqual(['autor1']);
  });

  it('muestra sin enlace la denuncia cuyo contenido fue eliminado', () => {
    const gone: Report = {
      ...buildReport(9, 'OPEN'),
      postId: 0,
      threadId: null,
      threadTitle: null,
      contextType: 'ELIMINADO',
      contextLabel: 'contenido eliminado',
      content: null,
    };
    const component = setup(true, { items: [gone], page: 0, size: 15, totalElements: 1, totalPages: 1 });
    component.selectTab('reports');
    fixture.detectChanges();

    const rendered = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(rendered).toContain('contenido eliminado');
    expect(rendered).not.toContain('Ver mensaje');
  });

  it('vacia la selección al recargar la cola', () => {
    const component = setup();
    component.toggleSelectAll(true);
    expect(component.selected().size).toBe(2);
    component.loadReports();
    expect(component.selected().size).toBe(0);
  });
});
