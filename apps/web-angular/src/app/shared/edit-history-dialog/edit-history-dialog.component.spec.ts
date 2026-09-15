import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { EditHistoryDialogComponent } from './edit-history-dialog.component';
import { EditHistoryService } from '../../core/edit-history.service';
import { FeedbackService } from '../../core/feedback.service';
import { AuthStore } from '../../core/auth-store';
import { EditRevision, MemberCard, Post } from '../../core/models/api.models';

const buildCard = (over: Partial<MemberCard> = {}): MemberCard => ({
  username: 'Eva',
  role: 'STAFF',
  title: 'Equipo',
  trophyPoints: 60,
  postCount: 30,
  likesReceived: 20,
  staff: true,
  online: false,
  createdAt: '2024-01-01T10:00:00Z',
  banned: false,
  ...over,
});

const buildRevision = (id: number): EditRevision => ({
  id,
  editor: buildCard(),
  editedAt: '2026-09-14T12:00:00Z',
  previousContent: 'contenido anterior ' + id,
  editReason: null,
});

const restoredPost = (): Post => ({ id: 55, editCount: 3 } as Post);

describe('EditHistoryDialogComponent — historial de ediciones', () => {
  let fixture: ComponentFixture<EditHistoryDialogComponent>;
  let revisionsResponse: EditRevision[] | { fail: true };
  let revisionCalls: number[];
  let restoreCalls: Array<{ postId: number; revisionId: number }>;
  let restoreFails: boolean;
  let toasts: string[];

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [EditHistoryDialogComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { user: () => buildCard() } },
        {
          provide: EditHistoryService,
          useValue: {
            revisions: (postId: number) => {
              revisionCalls.push(postId);
              return 'fail' in revisionsResponse
                ? throwError(() => new Error('500'))
                : of(revisionsResponse);
            },
            restore: (postId: number, revisionId: number) => {
              restoreCalls.push({ postId, revisionId });
              return restoreFails ? throwError(() => new Error('500')) : of(restoredPost());
            },
          },
        },
        { provide: FeedbackService, useValue: { error: (message: string) => toasts.push('error: ' + message) } },
      ],
    });
    fixture = TestBed.createComponent(EditHistoryDialogComponent);
    fixture.componentRef.setInput('postId', 55);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    revisionsResponse = [buildRevision(1), buildRevision(2)];
    revisionCalls = [];
    restoreCalls = [];
    restoreFails = false;
    toasts = [];
  });

  it('carga las revisiones del mensaje al abrir y refleja si hay datos', () => {
    const component = setup();

    expect(revisionCalls).toEqual([55]);
    expect(component.revisions()).toHaveLength(2);
    expect(component.hasRevisions()).toBe(true);

    TestBed.resetTestingModule();
    revisionsResponse = [];
    const empty = setup();
    expect(empty.hasRevisions()).toBe(false);
  });

  it('un fallo de carga avisa y no deja la vista colgada', () => {
    revisionsResponse = { fail: true };
    const component = setup();

    expect(component.loading()).toBe(false);
    expect(toasts).toEqual(['error: No se pudo cargar el historial de ediciones.']);
  });

  it('restaurar emite el mensaje restaurado y cierra el diálogo', () => {
    const component = setup();
    const restoredEmit = jest.spyOn(component.restored, 'emit');
    const closedEmit = jest.spyOn(component.closed, 'emit');

    component.restore(buildRevision(2));

    expect(restoreCalls).toEqual([{ postId: 55, revisionId: 2 }]);
    expect(component.restoringId()).toBeNull();
    expect(restoredEmit).toHaveBeenCalledTimes(1);
    expect(restoredEmit.mock.calls[0][0].editCount).toBe(3);
    expect(closedEmit).toHaveBeenCalledTimes(1);
  });

  it('bloquea restauraciones concurrentes y recupera el estado tras un error', () => {
    const component = setup();
    component.restoringId.set(77);
    component.restore(buildRevision(9));
    expect(restoreCalls).toEqual([]);

    component.restoringId.set(null);
    restoreFails = true;
    component.restore(buildRevision(4));
    expect(restoreCalls).toEqual([{ postId: 55, revisionId: 4 }]);
    expect(component.restoringId()).toBeNull();
    expect(toasts).toEqual(['error: No se pudo restaurar la revisión.']);
  });
});
