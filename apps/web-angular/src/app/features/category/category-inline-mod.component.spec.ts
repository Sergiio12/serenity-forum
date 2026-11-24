import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { MemberCard, ThreadListItem } from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { InlineSelection } from '../../shared/inline-mod/inline-selection';
import { CategoryInlineModComponent } from './category-inline-mod.component';
import { CategoryModerationView } from './category-moderation-state';

const AUTHOR: MemberCard = {
  username: 'nube_tinta', role: 'MEMBER', title: 'Voz amable', trophyPoints: 1, postCount: 3, likesReceived: 0,
  staff: false, online: false, createdAt: '2026-01-01T00:00:00Z', banned: false,
};

const item = (id: number, sticky: boolean, locked: boolean): ThreadListItem => ({
  id, title: 'Hilo ' + id, sticky, locked, replyCount: 0, viewCount: 0, createdAt: '2026-09-01T09:00:00Z',
  lastPostAt: '2026-09-01T09:00:00Z', solved: false, author: AUTHOR, categorySlug: 'apoyo', categoryName: 'Apoyo',
  prefix: null, tags: [],
});

describe('CategoryInlineModComponent', () => {
  let fixture: ComponentFixture<CategoryInlineModComponent>;
  let selection: InlineSelection<number>;
  const api = { moderate: jest.fn(), deleteThread: jest.fn() };
  const toast = { info: jest.fn(), error: jest.fn() };
  const confirm = { confirm: jest.fn() };
  let changed: number;

  const flush = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
  };

  const button = (label: string): HTMLButtonElement =>
    Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.inline-mod-actions button'))
      .find((candidate) => candidate.textContent?.trim() === label) as HTMLButtonElement;

  beforeEach(() => {
    jest.clearAllMocks();
    confirm.confirm.mockResolvedValue(true);
    api.moderate.mockReturnValue(of({}));
    api.deleteThread.mockReturnValue(of({}));
    const controller = new AbortController();
    const items = [item(1, false, true), item(2, true, false), item(3, false, false)];
    const token = { slug: 'apoyo', page: 0, session: 'test', signal: controller.signal };
    TestBed.configureTestingModule({
      imports: [CategoryInlineModComponent],
      providers: [
        { provide: ForumApi, useValue: api },
        { provide: FeedbackService, useValue: toast },
        { provide: ConfirmService, useValue: confirm },
        { provide: CategoryModerationView, useValue: { contextSignal: () => controller.signal,
          capture: () => token, current: () => true, items: () => items } },
      ],
    });
    selection = new InlineSelection<number>();
    changed = 0;
    fixture = TestBed.createComponent(CategoryInlineModComponent);
    fixture.componentRef.setInput('threads', items);
    fixture.componentRef.setInput('selection', selection);
    fixture.componentRef.setInput('context', controller.signal);
    fixture.componentInstance.changed.subscribe(() => changed++);
    selection.set(1, true);
    selection.set(2, true);
    fixture.detectChanges();
  });

  it('shows the five actions with the count', () => {
    expect(fixture.nativeElement.textContent).toContain('hilos seleccionados');
    expect(['Fijar', 'Quitar fijado', 'Cerrar', 'Abrir', 'Eliminar'].map(button).every(Boolean)).toBe(true);
  });

  it('closing keeps each thread\'s own sticky flag and only flips the lock', async () => {
    button('Cerrar').click();
    await flush();
    expect(confirm.confirm.mock.calls[0][0].title).toBe('Cerrar 2 hilos');
    expect(api.moderate.mock.calls).toEqual([[1, false, true], [2, true, true]]);
    expect(toast.info).toHaveBeenCalledWith('Hecho en 2 hilos.');
    expect(selection.size()).toBe(0);
    expect(changed).toBe(1);
  });

  it('pinning keeps the lock of each thread', async () => {
    button('Fijar').click();
    await flush();
    expect(api.moderate.mock.calls).toEqual([[1, true, true], [2, true, false]]);
  });

  it('deleting is a dangerous confirmation and one audited call per thread', async () => {
    button('Eliminar').click();
    await flush();
    expect(confirm.confirm.mock.calls[0][0].danger).toBe(true);
    expect(api.deleteThread).toHaveBeenCalledTimes(2);
    expect(api.deleteThread.mock.calls[0][0]).toBe(1);
  });

  it('a refused confirmation leaves the selection untouched', async () => {
    confirm.confirm.mockResolvedValue(false);
    button('Abrir').click();
    await flush();
    expect(api.moderate).not.toHaveBeenCalled();
    expect(selection.size()).toBe(2);
  });
});
