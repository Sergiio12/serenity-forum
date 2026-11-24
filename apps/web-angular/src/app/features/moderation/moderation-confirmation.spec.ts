import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { Page, Report } from '../../core/models/api.models';
import { NotificationStore } from '../../core/notification-store';
import { moderationNotificationMock } from './moderation-notification.mock';
import { SafetyApi } from '../../core/safety-api.service';
import { ModerationComponent } from './moderation.component';

const reports = [
  { id: 1, postId: 101, status: 'OPEN', threadTitle: 'Primero' } as Report,
  { id: 2, postId: 102, status: 'OPEN', threadTitle: 'Segundo' } as Report,
];
const page: Page<Report> = { items: reports, page: 0, size: 15, totalElements: 2, totalPages: 1 };
const queueChanged = 'La cola cambió mientras confirmabas. Revisa la denuncia y vuelve a intentarlo.';

describe('ModerationComponent — confirmaciones con una cola cambiante', () => {
  let fixture: ComponentFixture<ModerationComponent>;
  let component: ModerationComponent;
  let permissions: ReturnType<typeof signal<string[]>>;
  let messages: string[];
  let answer: (value: boolean) => void;
  let confirm: jest.Mock;
  let api: {
    reports: jest.Mock;
    appeals: jest.Mock;
    bulkReports: jest.Mock;
    deletePost: jest.Mock;
  };

  beforeEach(() => {
    permissions = signal(['moderation.reports', 'moderation.posts', 'moderation.bans']);
    messages = [];
    confirm = jest.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    api = {
      reports: jest.fn(() => of(page)),
      appeals: jest.fn(() => of({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 })),
      bulkReports: jest.fn(() => of({ requested: 1, processed: 1, skipped: 0 })),
      deletePost: jest.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        { provide: ForumApi, useValue: api },
        { provide: ModerationApi, useExisting: ForumApi },
        { provide: SafetyApi, useValue: {} },
        { provide: ConfirmService, useValue: { confirm } },
        { provide: FeedbackService, useValue: {
          info: (message: string) => messages.push(message),
          success: (message: string) => messages.push(message),
          error: (message: string) => messages.push(message),
        } },
        { provide: AuthStore, useValue: {
          isAdmin: () => false,
          isStaff: () => true,
          sessionEpoch: () => 0,
          can: (key: string) => permissions().includes(key),
          canModerateContent: () => permissions().includes('moderation.posts'),
        } },
        { provide: NotificationStore, useValue: moderationNotificationMock() },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance;
    component.selectTab('reports');
  });

  it('no envía un lote si la selección cambia durante la confirmación', async () => {
    component.toggleSelectAll(true);
    const pending = component.bulkClose('RESOLVE');
    component.toggleSelect(2, false);
    answer(true);
    await pending;
    expect(api.bulkReports).not.toHaveBeenCalled();
    expect(component.selected().has(1)).toBe(true);
    expect(messages).toEqual([queueChanged]);
  });

  it('no envía un lote al cambiar de sección durante la confirmación', async () => {
    component.toggleSelectAll(true);
    const pending = component.bulkClose('DISMISS');
    component.selectTab('appeals');
    answer(true);
    await pending;
    expect(api.bulkReports).not.toHaveBeenCalled();
    expect(messages).toEqual([]);
  });

  it('no elimina un mensaje si cambia el filtro durante la confirmación', async () => {
    const pending = component.deleteReported(reports[0]);
    component.setFilter('ALL');
    answer(true);
    await pending;
    expect(api.deletePost).not.toHaveBeenCalled();
    expect(messages).toEqual([queueChanged]);
  });

  it('cancela sin enviar ni atribuir una confirmación que perdió el permiso de contenido', async () => {
    const pending = component.deleteReported(reports[0]);
    permissions.set(['moderation.reports', 'moderation.bans']);
    answer(true);
    await pending;
    expect(api.deletePost).not.toHaveBeenCalled();
    expect(messages).toEqual([]);
  });

  it('no abre dos confirmaciones ni solapa un borrado con un lote', async () => {
    component.toggleSelect(reports[0].id, true);
    const pending = component.deleteReported(reports[0]);
    await component.deleteReported(reports[0]);
    await component.bulkClose('RESOLVE');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(api.bulkReports).not.toHaveBeenCalled();
    answer(true);
    await pending;
    expect(api.deletePost).toHaveBeenCalledTimes(1);
    expect(api.deletePost).toHaveBeenCalledWith(reports[0].postId);
  });
});
